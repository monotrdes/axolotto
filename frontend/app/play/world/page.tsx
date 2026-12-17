"use client";
import { API_BASE } from "@/lib/api";
import axios from "axios";

import { usePrivy } from "@privy-io/react-auth";
import React, { useEffect, useState, useCallback, useRef, useMemo, type Dispatch, type MutableRefObject } from "react";
import { useTabVisibility } from "@/hooks/useTabVisibility";
import { isLiteTier } from "@/components/world3d/qualityTier";
import { useBlockchainEvents } from "@/hooks/useBlockchainEvents";
import { useActiveGame } from "@/hooks/useActiveGame";
import { useToast } from "@/context/ToastContext";
import { SessionProvider } from "@/context/SessionContext";
import { WorldStateProvider, useWorld } from "@/state/WorldStateContext";
import type { AreaId, GameLock, WorldAction, WorldState } from "@/state/worldState";

import { GameCanvas } from "@/components/world/GameCanvas";
import type { GameCanvasHandle } from "@/components/world/GameCanvas";
import type { AxolotitoData } from "@/types/axolotito";
import { useMochila } from "@/hooks/useMochila";
import { useLobby } from "@/hooks/useLobby";

import WebitoIntroAnimation from "@/components/onboarding/WebitoIntroAnimation";
import PostTutorialBranch from "@/components/onboarding/PostTutorialBranch";
import { TutorialFlow } from "@/components/tutorial/TutorialFlow";
import TutorialResetButton from "@/components/dev/TutorialResetButton";
import WorldOrbs from "@/components/play/WorldOrbs";
import Dock from "@/components/play/Dock";
import HudTop, { type Floater } from "@/components/play/HudTop";
import SheetHost from "@/components/play/SheetHost";
import GameTable from "@/components/play/GameTable";
import { routeHotspot } from "@/components/play/hotspotRouter";
import { WorldCardsProvider, useWorldCards } from "@/components/world/WorldCards";
import { UnboxingScene3D } from "@/components/world3d/UnboxingScene3D";
import { CapsuleReveal3D } from "@/components/world3d/CapsuleReveal3D";
import * as storeService from "@/services/storeService";
import { fetchAxolotitos, fetchIncubaciones, fetchCaveStatus } from "@/services/santuarioService";
import {
  mapBackendAxolotito,
  mapIncubationToEgg,
  mapFriendInfo,
  type AmigoData,
  type BackendAxolotito,
  type BackendIncubation,
  type BackendFriendInfo,
} from "@/services/mapBackendAxolotito";
import type { OnboardingPhase, SyncData } from "@/types/play";
import type { StoreItem } from "@/types/store";
import { useProductPolicy } from "@/hooks/useProductPolicy";
import { useAccountCapabilities } from "@/context/AccountCapabilitiesContext";
import type { AccountCapabilities } from "@/lib/accountCapabilities";

function visible3dStoreItems(
  items: StoreItem[],
  fixedItemShopEnabled: boolean,
  randomRewardsEnabled: boolean,
  accountCapabilities: AccountCapabilities,
): StoreItem[] {
  if (!fixedItemShopEnabled || !randomRewardsEnabled) return [];
  return items
    .filter((item) => {
      const type = item.item_type?.toLowerCase();
      return type === "booster" || type === "egg";
    })
    .map((item) => (accountCapabilities.can_purchase ? item : { ...item, price_axg: undefined }))
    .filter((item) => Boolean(item.price_axg) || Boolean(item.price_gal));
}

export default function Home() {
  return (
    <WorldStateProvider>
      <PlayShell />
    </WorldStateProvider>
  );
}

function PlayShell() {
  const { ready, authenticated, user, login, logout, getAccessToken } = usePrivy();
  const { capabilities } = useProductPolicy();
  const {
    capabilities: accountCapabilities,
    hydrate: hydrateAccountCapabilities,
    restrictToPlay: restrictAccountCapabilitiesToPlay,
  } = useAccountCapabilities();
  const { state, dispatch } = useWorld();
  const { toast } = useToast();
  const activeAccountSubjectRef = useRef<string | null>(user?.id ?? null);
  const accountSyncSequenceRef = useRef(0);
  const accountSyncRetryDelayRef = useRef(5_000);
  const accountSyncRetryTimerRef = useRef<number | null>(null);
  const paidEntriesEnabled = capabilities.gameplay.paid_entries;
  const passiveRewardsEnabled = capabilities.gameplay.passive_token_rewards;
  const vipSalesEnabled = capabilities.commerce.vip_sales;
  const fixedItemShopEnabled = capabilities.commerce.fixed_item_shop;
  const randomRewardsEnabled = capabilities.commerce.purchased_random_rewards;
  const promotionalRewardsEnabled = capabilities.safety.promotional_token_rewards;
  const legacySimulationEnabled = capabilities.product_mode === "legacy_simulation";
  const [datosBanco, setDatosBanco] = useState<any>(null);
  const [mensajeBackend, setMensajeBackend] = useState("Sincronizando con la red de Axolotto...");
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [amigosData, setAmigosData] = useState<AmigoData[]>([]);
  const caveSeatsRef = useRef<number | null>(null); // cache: asientos de la mesa de la cueva

  // ── Lock de partida: poll único de active-check ──
  const activeGame = useActiveGame(accessToken, authenticated && paidEntriesEnabled);
  useEffect(() => {
    const game: GameLock = activeGame?.active
      ? {
          kind: "multi",
          axoId: activeGame.axolotito_id ?? 0,
          roomId: activeGame.room_id ?? 0,
          playMode: activeGame.play_mode ?? "auto",
        }
      : null;
    dispatch({ type: "SET_GAME", game });
  }, [activeGame?.active, activeGame?.axolotito_id, activeGame?.room_id, activeGame?.play_mode, dispatch]);
  const isGameLocked = state.game !== null;

  useEffect(() => {
    if (state.blocked) toast.info("🔒 Termina tu partida actual antes de cambiar de zona");
  }, [state.blocked, toast]);

  const [onboardingPhase, setOnboardingPhase] = useState<OnboardingPhase>("loading");
  const isInTutorial = onboardingPhase === "tutorial" || onboardingPhase === "intro" || onboardingPhase === "branch";
  const [, setSyncData] = useState<SyncData | null>(null);
  const [tutorialKarma, setTutorialKarma] = useState<"lucky" | "salty">("lucky");
  const [tutorialAxoName, setTutorialAxoName] = useState("Axolotito Bebé");
  const [hasPendingReward, setHasPendingReward] = useState(false);
  const [dailyClaimAvailable, setDailyClaimAvailable] = useState(false);
  const [syncTrigger, setSyncTrigger] = useState(0);

  const handleDevReset = () => {
    setOnboardingPhase("loading");
    setSyncData(null);
    setSyncTrigger((prev) => prev + 1);
  };

  const [earningsQueue, setEarningsQueue] = useState<number[]>([]);
  const gameCanvasRef = useRef<GameCanvasHandle | null>(null);
  // F2: referencia de items de tienda para routeHotspot
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const storeItemsRef = useRef<any[]>([]);
  // GameCanvas solo se monta con datosBanco + onboarding terminado: los fetch
  // del mundo deben esperar a que exista o sus set* caen al vacío.
  const [canvasReady, setCanvasReady] = useState(false);

  // Lite tier: detect on client only (avoids SSR hydration mismatch)
  const [isLite, setIsLite] = useState(false);
  useEffect(() => { setIsLite(isLiteTier()); }, []);



  const [axolotitosData, setAxolotitosData] = useState<AxolotitoData[]>([]);

  // F3: Mochila diegética — datos del petate
  // F4: también alimenta playerBoards/allCards para GameTable (useState → re-render al cargar)
  const [mochilaData, setMochilaData] = useState<{ boards: unknown[]; allCards: unknown[] }>({ boards: [], allCards: [] });
  const { refetch: refetchMochila } = useMochila(user?.id ?? "", accessToken);
  const refreshInventory = useCallback(async () => {
    const inv = await refetchMochila();
    if (inv) {
      gameCanvasRef.current?.setInventory?.(inv);
      // Empuja tablas al cenote
      gameCanvasRef.current?.setCenoteBoards?.(
        inv.boards.map((b) => ({ id: b.id, name: b.name, card_ids: b.card_ids }))
      );
      setMochilaData({
        boards: inv.boards,
        // allCards con la forma que consume useCpuGame: { id, name, item_metadata: { numero_loteria } }
        allCards: inv.cards.map((c) => ({
          id: c.num,
          name: String(c.num),
          item_metadata: { numero_loteria: c.num },
        })),
      });
    }
  }, [refetchMochila]);

  // Cargar inventario al enfocar el Santuario
  useEffect(() => {
    if (!canvasReady || !accessToken || !user?.id) return;
    if (state.focus.area !== "santuario") return;
    void refreshInventory();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasReady, state.focus.area, accessToken, user?.id]);

  // F4: Cargar inventario (boards) al enfocar el Cenote
  useEffect(() => {
    if (!canvasReady || !accessToken || !user?.id) return;
    if (state.focus.kind !== "spot" || state.focus.id !== "cenote") return;
    void refreshInventory();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasReady, state.focus.kind, (state.focus as { id?: string }).id, accessToken, user?.id]);

  // F4: Push draft → canvas cuando cambia
  useEffect(() => {
    if (!canvasReady) return;
    gameCanvasRef.current?.setDraft?.(state.draft);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasReady, state.draft]);

  // F4: Push axolotitosData al cenote cuando entra en draft mode
  useEffect(() => {
    if (!canvasReady) return;
    gameCanvasRef.current?.setCenoteAxolotitos?.(axolotitosData.filter((a) => !a.isEgg));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasReady, axolotitosData]);

  // Punto rojo del dock + fase lunar del cielo. Se refresca al cerrar un sheet
  // (cubre reclamar dentro del Gashapon → salir).
  const sheetOpen = state.sheet !== null;

  // F5: en tier ligera pausar el canvas cuando hay un sheet abierto (ahorro batería).
  // La pausa durante partida la maneja GameTable.
  useEffect(() => {
    if (!isLite || !canvasReady) return;
    const engine = gameCanvasRef.current?.engine?.();
    if (!engine) return;
    if (sheetOpen && !isGameLocked) {
      engine.setUiPaused(true);
    } else if (!isGameLocked) {
      engine.setUiPaused(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLite, sheetOpen, isGameLocked, canvasReady]);

  useEffect(() => {
    if (!passiveRewardsEnabled || !accessToken || !authenticated) {
      setDailyClaimAvailable(false);
      return;
    }
    axios.get(`${API_BASE}/rewards/lunar/status`, { headers: { Authorization: `Bearer ${accessToken}` } })
      .then((res) => {
        setDailyClaimAvailable(res.data?.can_claim === true);
        if (res.data?.lunar_week) gameCanvasRef.current?.setLunarPhase?.(res.data.lunar_week);
      })
      .catch(() => {});
  }, [passiveRewardsEnabled, accessToken, authenticated, sheetOpen]);

  // Floating rewards states & tracking
  const [floatingGal, setFloatingGal] = useState<Floater[]>([]);
  const [floatingAxg, setFloatingAxg] = useState<Floater[]>([]);
  const prevBalancesRef = useRef<{ frijolitos: number; axofichas: number } | null>(null);

  // Axolotitos reales (+ huevos) para el canvas.
  useEffect(() => {
    if (!canvasReady || !accessToken || !user?.id) return;
    let cancelled = false;
    Promise.all([
      fetchAxolotitos(user.id, accessToken),
      fetchIncubaciones(user.id, accessToken).catch(() => []),
    ])
      .then(([axos, incubaciones]: [BackendAxolotito[], BackendIncubation[]]) => {
        if (cancelled || !Array.isArray(axos)) return;
        const incubacionesData = Array.isArray(incubaciones)
          ? incubaciones.map((inc, i) => mapIncubationToEgg(inc, i))
          : [];
        const nEggs = incubacionesData.length;
        const axosData = axos.map((axo, i) => ({ ...mapBackendAxolotito(axo, i), caveIndex: nEggs + i }));
        const data = [...incubacionesData, ...axosData];
        setAxolotitosData(data);
        gameCanvasRef.current?.setAxolotitos(data);
      })
      .catch((e) => console.error("PaperWorld: error cargando axolotitos", e));
    return () => { cancelled = true; };
  }, [accessToken, user?.id, canvasReady]);

  // Amigos para el embarcadero del Santuario.
  useEffect(() => {
    if (!canvasReady || !accessToken) return;
    let cancelled = false;
    axios
      .get(`${API_BASE}/social/friends`, { headers: { Authorization: `Bearer ${accessToken}` } })
      .then((res) => {
        if (cancelled || !Array.isArray(res.data)) return;
        const amigos = (res.data as BackendFriendInfo[]).map(mapFriendInfo);
        setAmigosData(amigos);
        gameCanvasRef.current?.setAmigos?.(amigos);
      })
      .catch((e) => console.error("PaperWorld: error cargando amigos", e));
    return () => { cancelled = true; };
  }, [accessToken, canvasReady]);

  // Sobrecitos y huevos de la tienda para el diorama.
  useEffect(() => {
    if (!canvasReady || !accessToken || !user?.id) return;
    if (!fixedItemShopEnabled || !randomRewardsEnabled) {
      storeItemsRef.current = [];
      gameCanvasRef.current?.setStoreItems?.([]);
      return;
    }
    let cancelled = false;
    storeService.fetchShopItems(user.id)
      .then((data: StoreItem[]) => {
        if (cancelled) return;
        const visibleItems = visible3dStoreItems(data, fixedItemShopEnabled, randomRewardsEnabled, accountCapabilities);
        storeItemsRef.current = visibleItems;
        gameCanvasRef.current?.setStoreItems?.(visibleItems);
      })
      .catch((e) => console.error("PaperWorld: error cargando tienda 3D", e));
    return () => { cancelled = true; };
  }, [accountCapabilities, fixedItemShopEnabled, randomRewardsEnabled, accessToken, user?.id, canvasReady]);

  // Cámara ↔ estado: el foco mueve la cámara; cerrar el sheet resetea zoom y tienda 3D.
  const focusArea = state.focus.area;
  useEffect(() => {
    if (!canvasReady) return;
    gameCanvasRef.current?.focus("area:" + focusArea);
  }, [focusArea, canvasReady]);
  useEffect(() => {
    if (!canvasReady) return;
    if (state.focus.kind === "spot") gameCanvasRef.current?.focus(state.focus.id);
  }, [state.focus, canvasReady]);
  useEffect(() => {
    if (!canvasReady || sheetOpen) return;
    gameCanvasRef.current?.resetFocus();
    gameCanvasRef.current?.setShopActive?.("booster", false);
    gameCanvasRef.current?.setShopActive?.("adopcion", false);
  }, [sheetOpen, canvasReady]);

  // Estado de la cueva → nidos del diorama; cachea asientos para hostear.
  useEffect(() => {
    if (!canvasReady || !accessToken || !user?.id) return;
    let cancelled = false;
    fetchCaveStatus(user.id, accessToken)
      .then((d) => {
        if (cancelled || !d?.current) return;
        caveSeatsRef.current = d.current.has_table ? (d.current.table_seats ?? 0) : 0;
        gameCanvasRef.current?.setCaveStatus?.({
          level: d.current.level ?? 1,
          spots: d.current.spots ?? 1,
          hasTable: !!d.current.has_table,
          tableSeats: d.current.table_seats ?? 0,
        });
      })
      .catch((e) => console.error("PaperWorld: error cargando estado de cueva", e));
    return () => { cancelled = true; };
  }, [accessToken, user?.id, canvasReady]);

  // Decoraciones equipadas → sala del diorama.
  useEffect(() => {
    if (!canvasReady || !accessToken) return;
    let cancelled = false;
    axios
      .get(`${API_BASE}/cave/decorations`, { headers: { Authorization: `Bearer ${accessToken}` } })
      .then((res) => {
        if (cancelled || !Array.isArray(res.data?.slots)) return;
        gameCanvasRef.current?.setDecoraciones?.(res.data);
      })
      .catch((e) => console.error("PaperWorld: error cargando decoraciones", e));
    return () => { cancelled = true; };
  }, [accessToken, canvasReady]);

  // Top-3 del ranking para el podio (endpoint público).
  useEffect(() => {
    if (!canvasReady) return;
    let cancelled = false;
    axios
      .get(`${API_BASE}/ranking/axolotitos?sort_by=level&limit=3`)
      .then((res) => {
        if (cancelled || !Array.isArray(res.data)) return;
        gameCanvasRef.current?.setPodio?.(res.data.map(mapBackendAxolotito));
      })
      .catch((e) => console.error("PaperWorld: error cargando podio", e));
    return () => { cancelled = true; };
  }, [canvasReady]);

  // F6b: empuja el tier VIP al Altar de Jade cuando cambia el banco.
  useEffect(() => {
    if (!canvasReady || !datosBanco) return;
    gameCanvasRef.current?.setVipTier?.(datosBanco.vip_tier ?? null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasReady, datosBanco?.vip_tier]);

  // Sync axolitito data (payload de /auth/sync) al mundo.
  useEffect(() => {
    if (!datosBanco?.axolotitos || !gameCanvasRef.current) return;
    const axolotitos: AxolotitoData[] = (datosBanco.axolotitos as any[]).map((axo: any, idx: number) => ({
      id: axo.id ?? `axo-${idx}`,
      name: axo.name ?? axo.nombre ?? `Axolotito ${idx + 1}`,
      level: axo.level ?? axo.nivel ?? 1,
      energy: axo.energy ?? axo.energia ?? 100,
      stats: {
        suerte: axo.stats?.suerte ?? axo.suerte ?? 50,
        ojo: axo.stats?.ojo ?? axo.ojo ?? 50,
        pila: axo.stats?.pila ?? axo.pila ?? 50,
        sal: axo.stats?.sal ?? axo.sal ?? 50,
      },
      state: axo.state ?? (axo.energia === 0 ? "sleeping" : "idle"),
      caveIndex: axo.cave_index ?? axo.slot ?? idx,
      isEgg: axo.is_egg ?? axo.es_huevo ?? false,
      eggProgress: axo.egg_progress ?? axo.progreso_huevo ?? undefined,
      skinColor: axo.skin_color ?? axo.color_piel ?? undefined,
      gillType: axo.gill_type ?? undefined,
      eyeType: axo.eye_type ?? undefined,
      mouthType: axo.mouth_type ?? undefined,
      tailType: axo.tail_type ?? undefined,
      foreheadType: axo.forehead_type ?? undefined,
      limbType: axo.limb_type ?? undefined,
    }));
    setAxolotitosData(axolotitos);
    gameCanvasRef.current.setAxolotitos(axolotitos);
  }, [datosBanco]);

  // Floaters de saldo en el HUD.
  useEffect(() => {
    if (!datosBanco) return;
    const currentGal = Number(datosBanco.frijolitos || 0);
    const currentAxg = Number(datosBanco.axofichas || 0);
    if (prevBalancesRef.current) {
      const { frijolitos: prevGal, axofichas: prevAxg } = prevBalancesRef.current;
      if (currentGal > prevGal) {
        const diff = currentGal - prevGal;
        setFloatingGal((prev) => [
          ...prev,
          ...Array.from({ length: 4 }).map((_, i) => ({
            id: `gal-${Date.now()}-${i}-${Math.random()}`,
            amount: `+${(diff / 4).toFixed(2)} 🪙`,
            x: (Math.random() - 0.5) * 50,
          })),
        ]);
      }
      if (currentAxg > prevAxg) {
        const diff = currentAxg - prevAxg;
        setFloatingAxg((prev) => [
          ...prev,
          ...Array.from({ length: 3 }).map((_, i) => ({
            id: `axg-${Date.now()}-${i}-${Math.random()}`,
            amount: `+${Math.round(diff / 3)} 💎`,
            x: (Math.random() - 0.5) * 50,
          })),
        ]);
      }
    }
    prevBalancesRef.current = { frijolitos: currentGal, axofichas: currentAxg };
  }, [datosBanco]);

  // Mesa de amigos / burbuja 🎲: hostear sala desde el mundo (requiere mesa en la cueva).
  const abrirHostingMundo = async (inviteNickname: string | null) => {
    if (!paidEntriesEnabled) {
      toast.info("Las salas económicas están deshabilitadas.");
      return;
    }
    if (caveSeatsRef.current === null && user?.id) {
      try {
        const d = await fetchCaveStatus(user.id, accessToken);
        caveSeatsRef.current = d?.current?.has_table ? (d.current.table_seats ?? 0) : 0;
      } catch (e) {
        console.error("PaperWorld: error consultando la mesa de la cueva", e);
      }
    }
    const seats = caveSeatsRef.current ?? 0;
    if (seats < 2) {
      toast.info("Tu cueva aún no tiene mesa de juego — expándela en el Santuario 🪨");
      dispatch({ type: "FOCUS", focus: { kind: "area", area: "santuario" } });
      return;
    }
    dispatch({ type: "OPEN_SHEET", sheet: { kind: "hosting", seats, inviteNickname } });
  };

  const actualizarSaldosSilencioso = useCallback(async () => {
    if (!user || !accessToken) return;
    const expectedSubject = user.id;
    const requestSequence = ++accountSyncSequenceRef.current;
    try {
      const respuesta = await fetch(`${API_BASE}/auth/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          privy_did: user.id,
          ...(capabilities.product_mode === "legacy_simulation" && user.wallet?.address
            ? { wallet_address: user.wallet.address }
            : {}),
        }),
      });
      if (!respuesta.ok) throw new Error(`No se pudo sincronizar la cuenta (${respuesta.status}).`);
      const datos = await respuesta.json();
      if (activeAccountSubjectRef.current !== expectedSubject || accountSyncSequenceRef.current !== requestSequence) return;
      hydrateAccountCapabilities(expectedSubject, datos.account_capabilities);
      setDatosBanco(datos.wallet);
    } catch (e) {
      if (activeAccountSubjectRef.current !== expectedSubject || accountSyncSequenceRef.current !== requestSequence) return;
      restrictAccountCapabilitiesToPlay(expectedSubject);
      setSyncTrigger((previous) => previous + 1);
      console.error("Error actualizando saldo:", e);
    }
  }, [user, accessToken, capabilities.product_mode, hydrateAccountCapabilities, restrictAccountCapabilitiesToPlay]);

  // ── Mercado Pago return handling ───────────────────────────────────────────
  const mpHandledRef = useRef(false);
  useEffect(() => {
    if (mpHandledRef.current || !accessToken || !authenticated) return;
    const params = new URLSearchParams(window.location.search);
    const mpStatus = params.get("mp_status");
    const orderRef = params.get("order_ref");
    if (!mpStatus || !orderRef) return;
    mpHandledRef.current = true;
    history.replaceState({}, "", window.location.pathname);

    if (mpStatus === "failure") {
      toast.error("Pago cancelado");
      return;
    }
    toast.info("Procesando tu pago...");
    let packAxf: number | null = null;
    try { const d = localStorage.getItem(`mp_order_${orderRef}`); if (d) packAxf = JSON.parse(d).pack_axf; } catch {}

    let tries = 0;
    const iv = setInterval(async () => {
      tries++;
      if (tries > 40) { // 40 x 3s = 2 min
        clearInterval(iv);
        toast.info("Tu pago OXXO/SPEI puede tardar horas — se acreditará automáticamente al confirmarse");
        return;
      }
      try {
        const res = await fetch(`${API_BASE}/payments/order/${orderRef}/status`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const data: { status: string } = await res.json();
        if (data.status === "approved") {
          clearInterval(iv);
          toast.ok(packAxf ? `Pago aprobado +${packAxf} AXF acreditadas` : "Pago aprobado — tus AXF fueron acreditadas");
          actualizarSaldosSilencioso();
          try { localStorage.removeItem(`mp_order_${orderRef}`); } catch {}
        } else if (data.status === "failed") {
          clearInterval(iv);
          toast.error("Tu pago no pudo procesarse");
        }
      } catch { /* network error, keep polling */ }
    }, 3000);
    return () => clearInterval(iv);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, authenticated]);

  const walletAddress = (() => {
    if (!user) return undefined;
    if (user.wallet?.address) return user.wallet.address;
    const linked = user.linkedAccounts?.find((a: any) => a.type === "wallet");
    return (linked as any)?.address as string | undefined;
  })();
  const eventWalletAddress = capabilities.product_mode === "legacy_simulation" ? walletAddress : undefined;

  useBlockchainEvents(eventWalletAddress, {
    onBalanceChange: useCallback((diff: number) => {
      actualizarSaldosSilencioso();
      setEarningsQueue((prev) => [...prev, diff]);
    }, [actualizarSaldosSilencioso]),
    onGameEvent: useCallback(() => {}, []),
    onShopEvent: useCallback(() => {}, []),
  });

  // Resultados de partidas multijugador: poll con backoff, pausado con la pestaña oculta.
  const isTabVisible = useTabVisibility();
  useEffect(() => {
    if ((!paidEntriesEnabled && !activeGame?.active) || !accessToken || !authenticated || !isTabVisible) return;
    let backoff = 4_000;
    let cancelled = false;
    const pollLogs = async () => {
      try {
        const res = await fetch(`${API_BASE}/multiplayer/unread-logs`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) return;
        const logs = await res.json();
        if (logs && logs.length > 0) {
          logs.forEach((log: any) => {
            toast.game(log);
            try {
              const key = `axolotto_match_logs_${user?.id ?? "anon"}`;
              const prev = JSON.parse(sessionStorage.getItem(key) || "[]");
              prev.push({
                outcome: log.outcome,
                room_name: log.room_name,
                gross_prize: log.gross_prize_gal ?? 0,
                entry_fee: log.entry_fee_paid ?? 0,
                net_gal: log.net_gal ?? 0,
                xp_gained: log.xp_gained ?? 0,
                prize_labels: (log.prize_breakdown || []).map((pb: any) => pb.label),
                won_jackpot: log.won_jackpot ?? false,
              });
              sessionStorage.setItem(key, JSON.stringify(prev.slice(-20)));
            } catch { /* ignore */ }
          });
          backoff = 4_000;
        } else {
          backoff = Math.min(backoff * 2, 30_000);
        }
      } catch (e) {
        console.error("Polling unread-logs failed", e);
      } finally {
        if (!cancelled) setTimeout(pollLogs, backoff);
      }
    };
    pollLogs();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paidEntriesEnabled, activeGame?.active, accessToken, authenticated, isTabVisible]);

  // ── Sync inicial con el backend (/auth/sync) ───────────────────────────────
  useEffect(() => {
    const controller = new AbortController();
    const expectedSubject = user?.id ?? null;
    const requestSequence = ++accountSyncSequenceRef.current;
    const requestIsCurrent = () =>
      !controller.signal.aborted
      && expectedSubject !== null
      && activeAccountSubjectRef.current === expectedSubject
      && accountSyncSequenceRef.current === requestSequence;

    const sincronizarConBackend = async () => {
      if (!(authenticated && user)) return;
      try {
        const token = await getAccessToken();
        if (!requestIsCurrent()) return;
        setAccessToken(token);

        let email = user.email?.address || user.google?.email || user.discord?.email || null;
        let walletAddr = user.wallet?.address || null;
        if (user.linkedAccounts) {
          if (!email) {
            const cuentaEmail = user.linkedAccounts.find(
              (acc) => acc.type === "email" || acc.type === "google_oauth" || acc.type === "discord_oauth",
            );
            // @ts-ignore
            email = cuentaEmail ? (cuentaEmail.address || cuentaEmail.email) : null;
          }
          if (!walletAddr) {
            const cuentaWallet = user.linkedAccounts.find((acc) => acc.type === "wallet");
            // @ts-ignore
            walletAddr = cuentaWallet ? cuentaWallet.address : null;
          }
        }

        const respuesta = await fetch(`${API_BASE}/auth/sync`, {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            privy_did: user.id,
            email,
            ...(capabilities.product_mode === "legacy_simulation" && walletAddr ? { wallet_address: walletAddr } : {}),
          }),
        });
        if (!respuesta.ok) throw new Error(`No se pudo sincronizar la cuenta (${respuesta.status}).`);
        const datos = await respuesta.json();
        if (expectedSubject === null || !requestIsCurrent()) return;
        accountSyncRetryDelayRef.current = 5_000;
        if (accountSyncRetryTimerRef.current !== null) {
          window.clearTimeout(accountSyncRetryTimerRef.current);
          accountSyncRetryTimerRef.current = null;
        }
        hydrateAccountCapabilities(expectedSubject, datos.account_capabilities);
        setMensajeBackend(datos.mensaje);
        setDatosBanco(datos.wallet);

        const newSyncData = {
          is_new_user: datos.is_new_user ?? false,
          tutorial_completed: datos.tutorial_completed ?? false,
          cave_level: datos.cave_level ?? 1,
          cave_name: datos.cave_name ?? null,
        };
        setSyncData(newSyncData);
        if (datos.has_pending_corcholata_reward) setHasPendingReward(true);

        if (newSyncData.is_new_user) setOnboardingPhase("intro");
        else if (!newSyncData.tutorial_completed) setOnboardingPhase("tutorial");
        else setOnboardingPhase("done");
      } catch (error) {
        if (expectedSubject === null || !requestIsCurrent()) return;
        restrictAccountCapabilitiesToPlay(expectedSubject);
        const retryDelay = accountSyncRetryDelayRef.current;
        accountSyncRetryTimerRef.current = window.setTimeout(() => {
          accountSyncRetryTimerRef.current = null;
          setSyncTrigger((previous) => previous + 1);
        }, retryDelay);
        accountSyncRetryDelayRef.current = Math.min(retryDelay * 2, 60_000);
        console.error(error);
        setMensajeBackend("El servidor está dormido 😴");
      }
    };
    void sincronizarConBackend();
    return () => {
      controller.abort();
      if (accountSyncRetryTimerRef.current !== null) {
        window.clearTimeout(accountSyncRetryTimerRef.current);
        accountSyncRetryTimerRef.current = null;
      }
    };
  }, [authenticated, user, getAccessToken, syncTrigger, capabilities.product_mode, hydrateAccountCapabilities, restrictAccountCapabilitiesToPlay]);

  // Al terminar el onboarding: cámara al área y JUGAR resaltado (nunca pantalla vacía).
  const finishOnboarding = (area: AreaId, highlight: boolean) => {
    setOnboardingPhase("done");
    dispatch({ type: "FOCUS", focus: { kind: "area", area } });
    dispatch({ type: "HIGHLIGHT_PLAY", value: highlight });
  };

  const session = useMemo(
    () => (user?.id && accessToken
      ? { userId: user.id, token: accessToken, balances: datosBanco, refreshBalances: actualizarSaldosSilencioso }
      : null),
    [user?.id, accessToken, datosBanco, actualizarSaldosSilencioso],
  );

  // ─── Privy not ready yet ───────────────────────────────────────────────────
  if (!ready) {
    return (
      <div className="world-bg flex h-screen items-center justify-center overflow-hidden">
        <WorldOrbs />
        <p className="relative z-10 text-[#FF8DA1] text-xl font-bold animate-pulse tracking-wide">Despertando Axolotto…</p>
      </div>
    );
  }

  // ─── Onboarding flow ─────────────────────────────────────────────────────────
  if (authenticated && onboardingPhase === "loading") {
    return (
      <div className="world-bg flex h-screen items-center justify-center overflow-hidden">
        <WorldOrbs />
        <p className="relative z-10 text-[#FF8DA1] text-xl font-bold animate-pulse tracking-wide">Sincronizando…</p>
        <TutorialResetButton onReset={handleDevReset} inTutorial={isInTutorial} />
      </div>
    );
  }

  if (authenticated && onboardingPhase === "intro") {
    return (
      <>
        <WebitoIntroAnimation onComplete={() => setOnboardingPhase("tutorial")} />
        <TutorialResetButton onReset={handleDevReset} inTutorial={isInTutorial} />
      </>
    );
  }

  if (authenticated && onboardingPhase === "tutorial") {
    return (
      <div className="world-bg min-h-screen text-white flex items-center justify-center">
        <WorldOrbs />
        <div className="relative z-10 w-full max-w-5xl px-3 sm:px-6">
          <TutorialFlow
            userId={user?.id ?? ""}
            token={accessToken}
            hasPendingReward={promotionalRewardsEnabled && hasPendingReward}
            onComplete={(resolvedKarma, axoName) => {
              if (resolvedKarma) setTutorialKarma(resolvedKarma);
              if (axoName) setTutorialAxoName(axoName);
              // La bifurcación económica sólo existe para el simulador legacy local.
              if (legacySimulationEnabled && !(promotionalRewardsEnabled && hasPendingReward)) {
                setOnboardingPhase("branch");
              } else {
                finishOnboarding("piramide", true);
              }
              actualizarSaldosSilencioso();
            }}
          />
          <TutorialResetButton onReset={handleDevReset} inTutorial={isInTutorial} />
        </div>
      </div>
    );
  }

  if (authenticated && onboardingPhase === "branch" && legacySimulationEnabled) {
    return (
      <>
        <PostTutorialBranch
          axoName={tutorialAxoName}
          karma={tutorialKarma}
          onOpenLegacyCatalog={() => finishOnboarding("tianguis", false)}
          onPlayFree={() => finishOnboarding("piramide", true)}
        />
        <TutorialResetButton onReset={handleDevReset} inTutorial={isInTutorial} />
      </>
    );
  }

  // ─── Main render ──────────────────────────────────────────────────────────
  return (
    <div className="world-bg min-h-screen text-white overflow-x-hidden">
      <WorldOrbs />

      {authenticated && datosBanco && session ? (
        <SessionProvider value={session}>
          <WorldCardsProvider>
          {/* ── Diorama 3D de fondo ─────────────────────────────────────── */}
          {/* F5: el canvas ya no se desmonta en tier ligera; GameTable maneja visibility/setUiPaused */}
          <GameCanvasWithCards
            gameCanvasRef={gameCanvasRef}
            onCanvasReady={() => setCanvasReady(true)}
            state={state}
            dispatch={dispatch}
            toast={toast}
            token={session.token}
            userId={session.userId}
            amigosData={amigosData}
            abrirHostingMundo={abrirHostingMundo}
            shopEnabled={fixedItemShopEnabled && randomRewardsEnabled}
            storeItemsRef={storeItemsRef}
            refreshBalances={session.refreshBalances}
            refreshInventory={refreshInventory}
            paidEntriesEnabled={paidEntriesEnabled}
            isGameLocked={isGameLocked}
            dailyClaimAvailable={dailyClaimAvailable}
            onResetTutorial={handleDevReset}
            logout={logout}
          />

          <HudTop
            axofichas={Number(datosBanco.axofichas || 0)}
            frijolitos={Number(datosBanco.frijolitos || 0)}
            floatingAxg={floatingAxg}
            floatingGal={floatingGal}
            onFloaterEnd={(kind, id) =>
              kind === "axg"
                ? setFloatingAxg((prev) => prev.filter((f) => f.id !== id))
                : setFloatingGal((prev) => prev.filter((f) => f.id !== id))
            }
            onBuyAxf={() => dispatch({ type: "OPEN_SHEET", sheet: { kind: "mp-checkout" } })}
            vip={{
              enabled: vipSalesEnabled,
              tier: datosBanco.vip_tier,
              daysRemaining: datosBanco.vip_days_remaining,
              pendingGal: datosBanco.vip_pending_gal,
              onOpen: () => dispatch({ type: "FOCUS", focus: { kind: "spot", area: "piramide", id: "vip-altar" } }),
            }}
            onSettings={() => dispatch({ type: "FOCUS", focus: { kind: "spot", area: "santuario", id: "settings-bench" } })}
          />

          <SheetHost
            extras={{
              earningsQueue,
              onEarningsSeen: () => setEarningsQueue([]),
              logout,
              onResetTutorial: handleDevReset,
              onHostingCreated: () => toast.ok("¡Tu mesa quedo abierta! Tus amigos ya pueden unirse."),
              onVipSuccess: toast.vip,
            }}
          />

          {/* F5: Partida activa — contenedor anclado al diorama */}
          <GameTable
            allCards={mochilaData.allCards}
            playerBoards={mochilaData.boards}
            axolotitos={axolotitosData}
            refreshBalances={session.refreshBalances}
            canvasRef={gameCanvasRef}
          />

          {/* F3: FAB de mochila reemplazado por petate diegético en el Santuario */}

          {/* F6a: LunarFloating reemplazado por la Luna diegética en SantuarioScene3D */}
          </WorldCardsProvider>
        </SessionProvider>
      ) : authenticated ? (
        <div className="relative z-10 flex h-screen items-center justify-center">
          <div className="text-center">
            <p className="text-[#FF8DA1] text-2xl font-black tracking-tight animate-pulse">🦎 AXOLOTTO</p>
            <p className="text-gray-600 text-sm mt-2">{mensajeBackend}</p>
          </div>
        </div>
      ) : (
        <div className="relative z-10 flex flex-col min-h-screen items-center justify-center gap-8 px-6">
          <div className="text-center">
            <h1 className="text-6xl sm:text-8xl font-black text-[#FF8DA1] drop-shadow-[0_0_24px_rgba(255,141,161,0.5)] tracking-tighter">
              AXOLOTTO
            </h1>
            <p className="text-gray-500 text-lg mt-3">🦎 Tu mascota digital en la vida real.</p>
          </div>
          <button
            onClick={login}
            className="px-12 py-4 bg-gradient-to-r from-[#E4007C] to-[#B30062] hover:from-[#FF1493] hover:to-[#E4007C] rounded-full font-black text-xl shadow-[0_0_30px_rgba(228,0,124,0.5)] transition-all transform hover:scale-105 active:scale-95 tracking-wide"
          >
            Entrar al Juego
          </button>
        </div>
      )}

      <TutorialResetButton onReset={handleDevReset} inTutorial={isInTutorial} />
    </div>
  );
}

// ── F2: GameCanvas con acceso a WorldCards (useWorldCards requiere WorldCardsProvider) ──

interface GameCanvasWithCardsProps {
  gameCanvasRef: React.RefObject<GameCanvasHandle | null>;
  onCanvasReady: () => void;
  state: WorldState;
  dispatch: Dispatch<WorldAction>;
  toast: { ok(m: string): void; error(m: string): void; info(m: string): void };
  token: string;
  userId: string;
  amigosData: AmigoData[];
  abrirHostingMundo: (n: string | null) => void;
  shopEnabled: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  storeItemsRef: MutableRefObject<any[]>;
  refreshBalances: () => Promise<void>;
  refreshInventory?: () => Promise<void>;
  paidEntriesEnabled?: boolean;
  // F4 fix: Dock necesita worldCards real → se renderiza aquí dentro del WorldCardsProvider
  isGameLocked: boolean;
  dailyClaimAvailable: boolean;
  // F6a: callbacks para el router diegético
  onResetTutorial: () => void;
  logout: () => void;
}

function GameCanvasWithCards({
  gameCanvasRef, onCanvasReady, state, dispatch, toast,
  token, userId, amigosData, abrirHostingMundo,
  shopEnabled, storeItemsRef, refreshBalances, refreshInventory, paidEntriesEnabled,
  isGameLocked, dailyClaimAvailable, onResetTutorial, logout,
}: GameCanvasWithCardsProps) {
  const worldCards = useWorldCards();

  /** Construye RouterCtx leyendo refs solo en el momento del evento */
  const buildCtx = (): Parameters<typeof routeHotspot>[1] => {
    const eng = gameCanvasRef.current?.engine?.();
    return {
      state,
      dispatch,
      toast,
      canvas: gameCanvasRef.current,
      token,
      userId,
      amigos: amigosData,
      abrirHosting: (n) => void abrirHostingMundo(n),
      shopEnabled,
      worldCards,
      storeItems: storeItemsRef.current,
      refreshBalances,
      refreshInventory,
      paidEntriesEnabled,
      // F6a
      applyQuality: (tier) => eng?.applyQuality(tier),
      onResetTutorial,
      logout,
      // F8: Revelados 3D (sobres y cápsulas)
      playUnboxing: eng
        ? (cards, pack, opts) => {
            const scene = new UnboxingScene3D(eng);
            scene.playUnboxing(cards, pack, opts ?? {}).then(() => {
              scene.dispose();
              void refreshBalances();
              void refreshInventory?.();
            });
          }
        : undefined,
      playCapsule: eng
        ? (results, machineObj, tier) => {
            const scene = new CapsuleReveal3D(eng);
            scene.playCapsule(results, machineObj, tier).then(() => {
              scene.dispose();
              void refreshBalances();
              void refreshInventory?.();
            });
          }
        : undefined,
    };
  };

  return (
    <>
      <GameCanvas
        ref={gameCanvasRef}
        onReady={onCanvasReady}
        onHotspot={(action) => routeHotspot(action, buildCtx())}
      />
      <a href="/play/campaign" className="campaign-entry-link" aria-label="Entrar a la nueva campaña gratuita de Lotería">
        <span aria-hidden="true">🃏</span><span><b>Nueva campaña</b><small>Niveles de Lotería · gratis</small></span><span aria-hidden="true">→</span>
      </a>
      {/* F4 fix: Dock aqui dentro del WorldCardsProvider → worldCards real */}
      <Dock
        area={state.focus.area}
        inGame={isGameLocked}
        highlightPlay={state.highlightPlay}
        dailyClaimAvailable={dailyClaimAvailable}
        onArea={(area) => dispatch({ type: "FOCUS", focus: { kind: "area", area } })}
        onPlay={() => {
          dispatch({ type: "HIGHLIGHT_PLAY", value: false });
          routeHotspot({ kind: "play" }, buildCtx());
        }}
      />
    </>
  );
}
