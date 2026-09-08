"use client";
import { API_BASE } from "@/lib/api";
import { RealtimeProvider, useRealtime } from '@/context/RealtimeContext';
import axios from "axios";

import { usePrivy } from "@privy-io/react-auth";
import { useEffect, useState, useCallback, useRef } from "react";
import { useTabVisibility } from "@/hooks/useTabVisibility";
import { isLiteTier } from "@/components/world3d/qualityTier";
import { Settings } from "lucide-react";
import { useBlockchainEvents } from "@/hooks/useBlockchainEvents";
import { useToast } from "@/context/ToastContext";

import AxolottoStore from "@/components/Store";
import EarnHub from "@/components/EarnHub";
import Inventory from "@/components/Inventory";
import Santuario from "@/components/Santuario";
import PlayMode from "@/components/PlayMode";
import Rankings from "@/components/Rankings";
import Gashapon from "@/components/Gashapon";
import AmigosPage from "@/components/social/AmigosPage";
import VipModal, { type VipNotification } from "@/components/VipModal";
import SettingsModal from "@/components/SettingsModal";
import HostingSetupModal from "@/components/HostingSetupModal";
import HubStatusDot from "@/components/ui/HubStatusDot";
import { GameCanvas } from "@/components/world/GameCanvas";
import type { GameCanvasHandle } from "@/components/world/GameCanvas";
import type { AxolotitoData } from "@/types/axolotito";
import { DecorSlotPanel } from "@/components/world/hud/DecorSlotPanel";
import { MochilaFloating } from "@/components/world/hud/MochilaFloating";
import LunarFloating from "@/components/world/hud/LunarFloating";
import WebitoIntroAnimation from "@/components/onboarding/WebitoIntroAnimation";
import PostTutorialBranch from "@/components/onboarding/PostTutorialBranch";
import { TutorialFlow } from "@/components/tutorial/TutorialFlow";
import TutorialResetButton from "@/components/dev/TutorialResetButton";
import VipChip from "@/components/play/VipChip";
import WorldOrbs from "@/components/play/WorldOrbs";
import ZoneDockMacro from "@/components/play/ZoneDockMacro";
import SobrecitosStallPanel from "@/components/store/SobrecitosStallPanel";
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
import type { TabId, OnboardingPhase, SyncData } from '@/types/play';
import type { MochilaTab } from '@/types/inventory';
import type { StoreItem } from '@/types/store';
import { useProductPolicy } from '@/hooks/useProductPolicy';
import { useAccountCapabilities } from '@/context/AccountCapabilitiesContext';
import {
  canSpendStoreCurrency,
  type AccountCapabilities,
} from '@/lib/accountCapabilities';

// Legacy tab IDs 'criadero'/'axolotitos' kept for backwards compat — redirect to santuario

// Mundo 3D always-on: se usa el dock de 3 macrozonas.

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
      return type === 'booster' || type === 'egg';
    })
    .map((item) => (
      accountCapabilities.can_purchase ? item : { ...item, price_axg: undefined }
    ))
    .filter((item) => Boolean(item.price_axg) || Boolean(item.price_gal));
}

export default function Home() {
  const { ready, authenticated, user, login, logout, getAccessToken } = usePrivy();
  const { capabilities } = useProductPolicy();
  const {
    capabilities: accountCapabilities,
    hydrate: hydrateAccountCapabilities,
    restrictToPlay: restrictAccountCapabilitiesToPlay,
  } = useAccountCapabilities();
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
  const [datosBanco, setDatosBanco]       = useState<any>(null);
  const [mensajeBackend, setMensajeBackend] = useState("Sincronizando con la red de Axolotto...");
  const [accessToken, setAccessToken]     = useState<string | null>(null);
  const [tabActiva, setTabActiva]         = useState<TabId>('tienda');
  // Mundo papel picado: los paneles HTML viven ocultos y se abren como overlay
  // (hotspots del diorama o botón 📜).
  const [panelVisible, setPanelVisible]   = useState(false);
  // Sección del Store a abrir según el puesto tocado en el Tianguis
  const [storeSection, setStoreSection]   = useState<'official' | 'reciclon' | 'market' | undefined>(undefined);
  const [storeSectionNonce, setStoreSectionNonce] = useState(0);
  // Drawer del Store a abrir desde hotspot 3D (buy-booster / buy-egg)
  const [storeDrawer, setStoreDrawer] = useState<'sobres' | 'webitos' | undefined>(undefined);
  const [storeDrawerNonce, setStoreDrawerNonce] = useState(0);
  // Panel in-game del puesto de sobrecitos (no abre el tab tienda)
  const [sobrecitosStallOpen, setSobrecitosStallOpen] = useState(false);
  const [mochilaInitialTab, setMochilaInitialTab] = useState<MochilaTab>('cartas');
  // Burbuja 👁 del embarcadero: amigo cuya cueva se abre al entrar a AmigosPage
  const [visitaAmigoId, setVisitaAmigoId] = useState<string | null>(null);
  // Hostear sala desde el mundo (mesa de amigos / burbuja 🎲 de la trajinerita)
  const [amigosData, setAmigosData] = useState<AmigoData[]>([]);
  const [hostingOpen, setHostingOpen] = useState(false);
  const [hostingInvite, setHostingInvite] = useState<string | null>(null);
  const [hostingSeats, setHostingSeats] = useState(0);
  const caveSeatsRef = useRef<number | null>(null); // cache: asientos de la mesa de la cueva
  const [activeGame, setActiveGame] = useState<any>(null);

  // ── Game session locking (from PlayMode — covers CPU games and backend status) ──
  const [gameSessionActive, setGameSessionActive] = useState(false);
  const [tabBlocked, setTabBlocked] = useState(false);

  // Combined lock: activeGame (multiplayer from /active-check) OR gameSessionActive (CPU/animation)
  const isGameLocked = !!activeGame?.active || gameSessionActive;

  // Force tab to 'jugar' when game becomes active
  useEffect(() => {
    if (isGameLocked && tabActiva !== 'jugar') {
      setTabActiva('jugar');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGameLocked]);

  // Clear tab blocked message after 3 seconds
  useEffect(() => {
    if (!tabBlocked) return;
    const t = setTimeout(() => setTabBlocked(false), 3000);
    return () => clearTimeout(t);
  }, [tabBlocked]);

  // Guarded tab switcher: blocks non-jugar tabs during active game session
  const safeSetTab = useCallback((tab: TabId) => {
    if (isGameLocked && tab !== 'jugar') {
      setTabBlocked(true);
      return;
    }
    setTabActiva(tab);
  }, [isGameLocked]);

  // Poll active game status to lock navigation and UI controls.
  // Paused when the tab is hidden (saves battery/data on mobile).
  const isTabVisible = useTabVisibility();
  useEffect(() => {
    if (!accessToken || !authenticated) {
      setActiveGame(null);
      return;
    }
    if (!isTabVisible) return; // pause when tab hidden
    const checkActiveGame = async () => {
      try {
        const headers = { Authorization: `Bearer ${accessToken}` };
        const res = await axios.get(`${API_BASE}/multiplayer/active-check`, { headers });
        setActiveGame(res.data);
        if (res.data?.active && tabActiva !== 'jugar') {
          setTabActiva('jugar'); // Force to jugar — direct set, not safeSetTab
        }
      } catch (err) {
        console.error("Error checking active game in Home:", err);
      }
    };
    checkActiveGame();
    const interval = setInterval(checkActiveGame, 15000);
    return () => clearInterval(interval);
  }, [accessToken, authenticated, tabActiva, isTabVisible]);

  const [onboardingPhase, setOnboardingPhase] = useState<OnboardingPhase>("loading");
  const isInTutorial = onboardingPhase === "tutorial" || onboardingPhase === "intro" || onboardingPhase === "branch";
  const [syncData, setSyncData] = useState<SyncData | null>(null);
  const [tutorialKarma, setTutorialKarma] = useState<"lucky" | "salty">("lucky");
  const [tutorialAxoName, setTutorialAxoName] = useState("Axolotito Bebé");
  const [hasPendingReward, setHasPendingReward] = useState(false);
  const [dailyClaimAvailable, setDailyClaimAvailable] = useState(false);
  const [syncTrigger, setSyncTrigger] = useState(0);

  // Dev: reset handler for TutorialResetButton (used in all phase returns)
  const handleDevReset = () => {
    setOnboardingPhase("loading");
    setSyncData(null);
    setSyncTrigger(prev => prev + 1);
  };

  const [lastGameEvent, setLastGameEvent] = useState(0);
  const [lastShopEvent, setLastShopEvent] = useState(0);
  const [earningsQueue, setEarningsQueue] = useState<number[]>([]);
  const [openBancoCount, setOpenBancoCount] = useState(0);
  const [vipModalOpen, setVipModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [tickerFeed, setTickerFeed]     = useState<any[]>([]);
  const gameCanvasRef = useRef<GameCanvasHandle | null>(null);
  // GameCanvas solo se monta con datosBanco + onboarding terminado: los fetch
  // del mundo deben esperar a que exista o sus set* caen al vacío.
  const [canvasReady, setCanvasReady] = useState(false);

  // Lite tier: detect on client only (avoids SSR hydration mismatch)
  const [isLite, setIsLite] = useState(false);
  useEffect(() => { setIsLite(isLiteTier()); }, []);

  // On lite tier + active game: unmount canvas and reset canvasReady so that
  // when the game ends and the canvas remounts, data effects re-sync.
  const shouldHideCanvas = isLite && isGameLocked;
  useEffect(() => {
    if (shouldHideCanvas) setCanvasReady(false);
  }, [shouldHideCanvas]);

  // Panel de decoración de la sala (slot tipado tocado en el diorama)
  const [decorSlotId, setDecorSlotId] = useState<string | null>(null);
  const [decorNonce, setDecorNonce] = useState(0);
  const [initialSelectedSlotId, setInitialSelectedSlotId] = useState<{ type: 'egg' | 'axo' | 'empty'; id?: number | string } | null>(null);
  const [axolotitosData, setAxolotitosData] = useState<AxolotitoData[]>([]);

  // Poll global capsule feed for ticker
  useEffect(() => {
    if (!randomRewardsEnabled || !accessToken || !authenticated) {
      setTickerFeed([]);
      return;
    }
    const fetchFeed = async () => {
      try {
        const res = await axios.get(`${API_BASE}/shop/capsule/feed`, {
          headers: { Authorization: `Bearer ${accessToken}` }
        });
        setTickerFeed(res.data);
      } catch (err) {
        console.error("Error cargando feed del ticker:", err);
      }
    };
    fetchFeed();
    const interval = setInterval(fetchFeed, 30000);
    return () => clearInterval(interval);
  }, [accessToken, authenticated, randomRewardsEnabled]);

  // Punto rojo en dock Cápsulas cuando hay recompensa lunar disponible.
  // Se refresca al cambiar de tab (cubre reclamar dentro de Gashapon → salir del tab).
  // También sincroniza la fase lunar al canvas del mundo papel picado (plan task-84 §4).
  useEffect(() => {
    if (!passiveRewardsEnabled || !accessToken || !authenticated) {
      setDailyClaimAvailable(false);
      return;
    }
    axios.get(`${API_BASE}/rewards/lunar/status`, {
      headers: { Authorization: `Bearer ${accessToken}` }
    })
      .then(res => {
        setDailyClaimAvailable(res.data?.can_claim === true);
        if (res.data?.lunar_week) {
          gameCanvasRef.current?.setLunarPhase?.(res.data.lunar_week);
        }
      })
      .catch(() => {});
  }, [passiveRewardsEnabled, accessToken, authenticated, tabActiva]);

  // Floating rewards states & tracking
  const [floatingGal, setFloatingGal] = useState<{ id: string; amount: string; x: number }[]>([]);
  const [floatingAxg, setFloatingAxg] = useState<{ id: string; amount: string; x: number }[]>([]);
  const prevBalancesRef = useRef<{ frijolitos: number; axofichas: number } | null>(null);

  // Mundo papel picado: los axolotitos reales viven en /auth/axolotitos/{userId},
  // no en el payload de /auth/sync — cargarlos directo para el canvas.
  useEffect(() => {
    if (!canvasReady || !accessToken || !user?.id) return;
    let cancelled = false;
    Promise.all([
      fetchAxolotitos(user.id, accessToken),
      fetchIncubaciones(user.id, accessToken).catch(() => []),
    ])
      .then(([axos, incubaciones]: [BackendAxolotito[], BackendIncubation[]]) => {
        if (cancelled || !Array.isArray(axos)) return;
        // Huevos primero (índices 0..n_huevos-1); axolotitos después.
        // Así cave_level=1 (1 slot) → el slot 0 corresponde al primer huevo, no a un axo.
        const incubacionesData = Array.isArray(incubaciones)
          ? incubaciones.map((inc, i) => mapIncubationToEgg(inc, i))
          : [];
        const nEggs = incubacionesData.length;
        const axosData = axos.map((axo, i) => ({
          ...mapBackendAxolotito(axo, i),
          caveIndex: nEggs + i,
        }));
        const data = [...incubacionesData, ...axosData];
        setAxolotitosData(data);
        gameCanvasRef.current?.setAxolotitos(data);
      })
      .catch((e) => console.error("PaperWorld: error cargando axolotitos", e));
    return () => {
      cancelled = true;
    };
  }, [accessToken, user?.id, canvasReady]);

  // Mundo papel picado: amigos para el embarcadero del Santuario.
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
    return () => {
      cancelled = true;
    };
  }, [accessToken, canvasReady]);

  // Mundo papel picado: cargar sobrecitos y huevos de la tienda para el diorama
  useEffect(() => {
    if (!canvasReady || !accessToken || !user?.id) return;
    if (!fixedItemShopEnabled || !randomRewardsEnabled) {
      gameCanvasRef.current?.setStoreItems?.([]);
      return;
    }
    let cancelled = false;
    storeService.fetchShopItems(user.id)
      .then((data: StoreItem[]) => {
        if (cancelled) return;
        const shopItems = visible3dStoreItems(
          data,
          fixedItemShopEnabled,
          randomRewardsEnabled,
          accountCapabilities,
        );
        gameCanvasRef.current?.setStoreItems?.(shopItems);
      })
      .catch((e) => console.error("PaperWorld: error cargando tienda 3D", e));
    return () => {
      cancelled = true;
    };
  }, [
    accountCapabilities,
    fixedItemShopEnabled,
    randomRewardsEnabled,
    accessToken,
    user?.id,
    canvasReady,
  ]);

  const [comprandoBooster, setComprandoBooster] = useState<number | null>(null);
  const [comprandoWebito, setComprandoWebito] = useState<number | null>(null);

  const comprarBoosterDirecto = async (itemId: number, moneda: string) => {
    if (!fixedItemShopEnabled || !randomRewardsEnabled) {
      toast.info('Las recompensas aleatorias compradas están deshabilitadas.');
      return;
    }
    if (!canSpendStoreCurrency(moneda, accountCapabilities)) {
      toast.info('Tu cuenta no tiene permiso para usar esa moneda.');
      return;
    }
    if (!user?.id || !accessToken) return;
    if (comprandoBooster !== null) return;
    setComprandoBooster(itemId);
    try {
      await storeService.buyItem(user.id, itemId, moneda, accessToken);
      toast.ok("¡Sobrecito comprado! Revisa tu mochila 📦");
      await actualizarSaldosSilencioso();
      const data = await storeService.fetchShopItems(user.id);
      const shopItems = visible3dStoreItems(
        data,
        fixedItemShopEnabled,
        randomRewardsEnabled,
        accountCapabilities,
      );
      gameCanvasRef.current?.setStoreItems?.(shopItems);
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || "Error al comprar");
    } finally {
      setComprandoBooster(null);
    }
  };

  const comprarWebitoDirecto = async (itemId: number, moneda: string) => {
    if (!fixedItemShopEnabled || !randomRewardsEnabled) {
      toast.info('La tienda de artículos de precio fijo está deshabilitada.');
      return;
    }
    if (!canSpendStoreCurrency(moneda, accountCapabilities)) {
      toast.info('Tu cuenta no tiene permiso para usar esa moneda.');
      return;
    }
    if (!user?.id || !accessToken) return;
    if (comprandoWebito !== null) return;
    setComprandoWebito(itemId);
    try {
      await storeService.buyItem(user.id, itemId, moneda, accessToken);
      toast.ok("¡Huevo adoptado! Revisa tus nidos en el Santuario 🥚");
      await actualizarSaldosSilencioso();
      const data = await storeService.fetchShopItems(user.id);
      const shopItems = visible3dStoreItems(
        data,
        fixedItemShopEnabled,
        randomRewardsEnabled,
        accountCapabilities,
      );
      gameCanvasRef.current?.setStoreItems?.(shopItems);
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || "Error al adoptar");
    } finally {
      setComprandoWebito(null);
    }
  };

  // Mundo papel picado: resetear zoom/enfoque de cámara al cerrar los paneles overlay (Fase 2).
  useEffect(() => {
    if (!canvasReady) return;
    if (!panelVisible) {
      gameCanvasRef.current?.resetFocus?.();
      gameCanvasRef.current?.setShopActive?.("booster", false);
      gameCanvasRef.current?.setShopActive?.("adopcion", false);
    }
  }, [panelVisible, canvasReady]);

  // Mundo papel picado: estado de la cueva (nivel/spots/mesa) → nidos
  // dinámicos del diorama; de paso cachea los asientos para hostear.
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
    return () => {
      cancelled = true;
    };
  }, [accessToken, user?.id, canvasReady]);

  // Mundo papel picado: decoraciones equipadas + layout de slots → sala del diorama.
  useEffect(() => {
    if (!canvasReady || !accessToken) return;
    let cancelled = false;
    axios
      .get(`${API_BASE}/cave/decorations`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
      .then((res) => {
        if (cancelled || !Array.isArray(res.data?.slots)) return;
        gameCanvasRef.current?.setDecoraciones?.(res.data);
      })
      .catch((e) => console.error("PaperWorld: error cargando decoraciones", e));
    return () => {
      cancelled = true;
    };
  }, [accessToken, canvasReady, decorNonce]);

  // Mundo papel picado: top-3 del ranking para el podio de la Pirámide (endpoint público).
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
    return () => {
      cancelled = true;
    };
  }, [canvasReady]);

  // Sync axolotito data to the paper world
  useEffect(() => {
    if (!datosBanco?.axolotitos || !gameCanvasRef.current) return;

    const axolotitos: AxolotitoData[] = (datosBanco.axolotitos as any[]).map(
      (axo: any, idx: number) => ({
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
      }),
    );

    setAxolotitosData(axolotitos);
    gameCanvasRef.current.setAxolotitos(axolotitos);
  }, [datosBanco]);

  useEffect(() => {
    if (!datosBanco) return;
    const currentGal = Number(datosBanco.frijolitos || 0);
    const currentAxg = Number(datosBanco.axofichas || 0);

    if (prevBalancesRef.current) {
      const prevGal = prevBalancesRef.current.frijolitos;
      const prevAxg = prevBalancesRef.current.axofichas;

      if (currentGal > prevGal) {
        const diff = currentGal - prevGal;
        const numFloaters = 4;
        const newFloaters = Array.from({ length: numFloaters }).map((_, i) => ({
          id: `gal-${Date.now()}-${i}-${Math.random()}`,
          amount: `+${(diff / numFloaters).toFixed(2)} 🪙`,
          x: (Math.random() - 0.5) * 50,
        }));
        setFloatingGal(prev => [...prev, ...newFloaters]);
      }

      if (currentAxg > prevAxg) {
        const diff = currentAxg - prevAxg;
        const numFloaters = 3;
        const newFloaters = Array.from({ length: numFloaters }).map((_, i) => ({
          id: `axg-${Date.now()}-${i}-${Math.random()}`,
          amount: `+${Math.round(diff / numFloaters)} 💎`,
          x: (Math.random() - 0.5) * 50,
        }));
        setFloatingAxg(prev => [...prev, ...newFloaters]);
      }
    }

    prevBalancesRef.current = { frijolitos: currentGal, axofichas: currentAxg };
  }, [datosBanco]);

  const { toast } = useToast();

  // Mesa de amigos / burbuja 🎲 del embarcadero: hostear sala desde el mundo.
  // Requiere mesa de juego en la cueva (cave status, cacheado por sesión).
  const abrirHostingMundo = async (inviteNickname: string | null) => {
    if (!paidEntriesEnabled) {
      toast.info('Las salas económicas están deshabilitadas.');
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
      setTabActiva("santuario");
      setPanelVisible(true);
      return;
    }
    setHostingSeats(seats);
    setHostingInvite(inviteNickname);
    setHostingOpen(true);
  };

  const actualizarSaldosSilencioso = async () => {
    if (!user || !accessToken) return;
    const expectedSubject = user.id;
    const requestSequence = ++accountSyncSequenceRef.current;
    try {
      const respuesta = await fetch(`${API_BASE}/auth/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${accessToken}` },
        body: JSON.stringify({
          privy_did: user.id,
          ...(capabilities.product_mode === "legacy_simulation" && user.wallet?.address
            ? { wallet_address: user.wallet.address }
            : {}),
        }),
      });
      if (!respuesta.ok) {
        throw new Error(`No se pudo sincronizar la cuenta (${respuesta.status}).`);
      }
      const datos = await respuesta.json();
      if (
        activeAccountSubjectRef.current !== expectedSubject
        || accountSyncSequenceRef.current !== requestSequence
      ) return;
      hydrateAccountCapabilities(expectedSubject, datos.account_capabilities);
      setDatosBanco(datos.wallet);
    } catch (e) {
      if (
        activeAccountSubjectRef.current !== expectedSubject
        || accountSyncSequenceRef.current !== requestSequence
      ) return;
      restrictAccountCapabilitiesToPlay(expectedSubject);
      setSyncTrigger((previous) => previous + 1);
      console.error("Error actualizando saldo:", e);
    }
  };

  // ── Mercado Pago return handling ───────────────────────────────────────────
  const mpHandledRef = useRef(false);
  useEffect(() => {
    if (mpHandledRef.current || !accessToken || !authenticated) return;
    const params = new URLSearchParams(window.location.search);
    const mpStatus = params.get('mp_status');
    const orderRef = params.get('order_ref');
    if (!mpStatus || !orderRef) return;
    mpHandledRef.current = true;
    history.replaceState({}, '', window.location.pathname);

    if (mpStatus === 'failure') {
      toast.error('Pago cancelado');
      return;
    }

    // success or pending — poll until approved/failed or timeout (~2 min)
    toast.info('Procesando tu pago...');
    let packAxf: number | null = null;
    try { const d = localStorage.getItem(`mp_order_${orderRef}`); if (d) packAxf = JSON.parse(d).pack_axf; } catch {}

    let tries = 0;
    const iv = setInterval(async () => {
      tries++;
      if (tries > 40) { // 40 x 3s = 2 min
        clearInterval(iv);
        toast.info('Tu pago OXXO/SPEI puede tardar horas — se acreditara automaticamente al confirmarse');
        return;
      }
      try {
        const res = await fetch(`${API_BASE}/payments/order/${orderRef}/status`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const data: { status: string } = await res.json();
        if (data.status === 'approved') {
          clearInterval(iv);
          toast.ok(packAxf ? `Pago aprobado +${packAxf} AXF acreditadas` : 'Pago aprobado — tus AXF fueron acreditadas');
          actualizarSaldosSilencioso();
          try { localStorage.removeItem(`mp_order_${orderRef}`); } catch {}
        } else if (data.status === 'failed') {
          clearInterval(iv);
          toast.error('Tu pago no pudo procesarse');
        }
      } catch { /* network error, keep polling */ }
    }, 3000);

    return () => clearInterval(iv);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, authenticated]);

  const walletAddress = (() => {
    if (!user) return undefined;
    if (user.wallet?.address) return user.wallet.address;
    const linked = user.linkedAccounts?.find((a: any) => a.type === 'wallet');
    return (linked as any)?.address as string | undefined;
  })();

  const eventWalletAddress = capabilities.product_mode === "legacy_simulation"
    ? walletAddress
    : undefined;

  useBlockchainEvents(eventWalletAddress, {
    onBalanceChange: useCallback((diff: number) => {
      actualizarSaldosSilencioso();
      setEarningsQueue(prev => [...prev, diff]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
    onGameEvent: useCallback(() => setLastGameEvent(Date.now()), []),
    onShopEvent: useCallback(() => setLastShopEvent(Date.now()), []),
  });

  // Hook must be called at component top level, not inside effects
  const { enablePolling } = useRealtime();

  // Poll for multiplayer game results with exponential backoff and visibility guard
  useEffect(() => {
    if ((!paidEntriesEnabled && !activeGame?.active) || !accessToken || !authenticated || !enablePolling) return;
    let backoff = 4_000; // start at 4 seconds
    let cancelled = false;
    const pollLogs = async () => {
      try {
        const res = await fetch(`${API_BASE}/multiplayer/unread-logs`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) {
          // keep current backoff, will retry later
          return;
        }
        const logs = await res.json();
        if (logs && logs.length > 0) {
          logs.forEach((log: any) => {
            toast.game(log);
            // Accumulate for SettlingScreen match history
            try {
              const key = `axolotto_match_logs_${user?.id ?? 'anon'}`;
              const prev = JSON.parse(sessionStorage.getItem(key) || '[]');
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
              sessionStorage.setItem(key, JSON.stringify(prev.slice(-20))); // keep last 20
            } catch { /* ignore */ }
          });
          backoff = 4_000; // reset on success
        } else {
          // no new logs, increase backoff up to 30s
          backoff = Math.min(backoff * 2, 30_000);
        }
      } catch (e) {
        console.error('Polling unread-logs failed', e);
      } finally {
        if (!cancelled) {
          setTimeout(pollLogs, backoff);
        }
      }
    };
    // start first poll immediately
    pollLogs();
    return () => {
      cancelled = true;
    };
  }, [paidEntriesEnabled, activeGame?.active, accessToken, authenticated, enablePolling]);

  useEffect(() => {
    const controller = new AbortController();
    const expectedSubject = user?.id ?? null;
    const requestSequence = ++accountSyncSequenceRef.current;

    const requestIsCurrent = () => (
      !controller.signal.aborted
      && expectedSubject !== null
      && activeAccountSubjectRef.current === expectedSubject
      && accountSyncSequenceRef.current === requestSequence
    );

    const sincronizarConBackend = async () => {
      if (authenticated && user) {
        try {
          const token = await getAccessToken();
          if (!requestIsCurrent()) return;
          setAccessToken(token);

          let email = user.email?.address || user.google?.email || user.discord?.email || null;
          let walletAddress = user.wallet?.address || null;

          if (user.linkedAccounts) {
            if (!email) {
              const cuentaEmail = user.linkedAccounts.find(
                acc => acc.type === 'email' || acc.type === 'google_oauth' || acc.type === 'discord_oauth'
              );
              // @ts-ignore
              email = cuentaEmail ? (cuentaEmail.address || cuentaEmail.email) : null;
            }
            if (!walletAddress) {
              const cuentaWallet = user.linkedAccounts.find(acc => acc.type === 'wallet');
              // @ts-ignore
              walletAddress = cuentaWallet ? cuentaWallet.address : null;
            }
          }

          const respuesta = await fetch(`${API_BASE}/auth/sync`, {
            method: "POST",
            signal: controller.signal,
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${token}`,
            },
            body: JSON.stringify({
              privy_did: user.id,
              email,
              ...(capabilities.product_mode === "legacy_simulation" && walletAddress
                ? { wallet_address: walletAddress }
                : {}),
            }),
          });
          if (!respuesta.ok) {
            throw new Error(`No se pudo sincronizar la cuenta (${respuesta.status}).`);
          }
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

          // Guardar datos de onboarding
          const newSyncData = {
            is_new_user: datos.is_new_user ?? false,
            tutorial_completed: datos.tutorial_completed ?? false,
            cave_level: datos.cave_level ?? 1,
            cave_name: datos.cave_name ?? null,
          };
          setSyncData(newSyncData);

          // Check for pending corcholata reward
          if (datos.has_pending_corcholata_reward) {
            setHasPendingReward(true);
          }

          // Decidir fase de onboarding
          if (newSyncData.is_new_user) {
            setOnboardingPhase("intro");
          } else if (!newSyncData.tutorial_completed) {
            setOnboardingPhase("tutorial");
          } else {
            setOnboardingPhase("done");
          }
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
  }, [
    authenticated,
    user,
    getAccessToken,
    syncTrigger,
    capabilities.product_mode,
    hydrateAccountCapabilities,
    restrictAccountCapabilitiesToPlay,
  ]);

  // ─── Privy not ready yet ───────────────────────────────────────────────────
  if (!ready) {
    return (
      <div className="world-bg flex h-screen items-center justify-center overflow-hidden">
        <WorldOrbs />
        <p className="relative z-10 text-[#FF8DA1] text-xl font-bold animate-pulse tracking-wide">
          Despertando Axolotto…
        </p>
      </div>
    );
  }

  // ─── Onboarding flow ─────────────────────────────────────────────────────────
  if (authenticated && onboardingPhase === "loading") {
    return (
      <div className="world-bg flex h-screen items-center justify-center overflow-hidden">
        <WorldOrbs />
        <p className="relative z-10 text-[#FF8DA1] text-xl font-bold animate-pulse tracking-wide">
          Sincronizando…
        </p>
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
              if (resolvedKarma) {
                setTutorialKarma(resolvedKarma);
              }
              if (axoName) {
                setTutorialAxoName(axoName);
              }
              // La bifurcación económica sólo existe para el simulador legacy local.
              if (legacySimulationEnabled && !(promotionalRewardsEnabled && hasPendingReward)) {
                setOnboardingPhase("branch");
              } else {
                setOnboardingPhase("done");
                setTabActiva("jugar");
              }
              // Refrescar el estado interno después de completar el tutorial.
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
          onOpenLegacyCatalog={() => {
            setOnboardingPhase("done");
            setTabActiva("tienda");
          }}
          onPlayFree={() => {
            setOnboardingPhase("done");
            setTabActiva("jugar");
          }}
        />
        <TutorialResetButton onReset={handleDevReset} inTutorial={isInTutorial} />
      </>
    );
  }
  // ─────────────────────────────────────────────────────────────────────────────

  // ─── Main render ──────────────────────────────────────────────────────────
  return (
    <RealtimeProvider>
      <div className="world-bg min-h-screen text-white overflow-x-hidden">
      <WorldOrbs />

      {/* ── Authenticated + data loaded ─────────────────────────────────── */}
      {authenticated && datosBanco ? (
        <>
          {/* ── 2.5D Paper World background ──────────────────────────── */}
          {shouldHideCanvas ? (
            /* Lite tier + active game: static cenote gradient replaces 3D canvas */
            <div
              className="fixed inset-0 z-0"
              style={{ background: 'linear-gradient(180deg, #0A2540 0%, #134E6F 55%, #1B7A8C 100%)' }}
              aria-hidden
            />
          ) : (
          <GameCanvas
            ref={gameCanvasRef}
            onReady={() => {
              setCanvasReady(true);
            }}
            onStallClick={(stallType) => {
              if (isGameLocked) {
                setTabBlocked(true);
                return;
              }
              // Hotspots del diorama → abrir el panel HTML correspondiente
              if (stallType.startsWith("decor:")) {
                setDecorSlotId(stallType.slice("decor:".length));
                return;
              }
              if (stallType.startsWith("nido-")) {
                const parts = stallType.split(":");
                const kind = parts[0];
                const id = parts[1];
                if (kind === "nido-bloqueado") {
                  toast.info("Tienes un webito esperando nido — expande tu cenote ⛏️");
                  setTabActiva("santuario");
                  setPanelVisible(true);
                  return;
                }
                setTabActiva("santuario");
                setPanelVisible(true);
                if (kind === "nido-vacio") {
                  setInitialSelectedSlotId({ type: "empty" });
                } else if (kind === "nido-huevo" && id) {
                  setInitialSelectedSlotId({ type: "egg", id: Number(id) });
                } else if (kind === "nido-axo" && id) {
                  setInitialSelectedSlotId({ type: "axo", id: Number(id) });
                }
                return;
              }
              // Close any active 3D shop unless we are selecting/clicking within it!
              if (stallType !== "booster" && !stallType.startsWith("buy-booster:")) {
                gameCanvasRef.current?.setShopActive?.("booster", false);
              }
              if (stallType !== "adopcion" && !stallType.startsWith("buy-egg:")) {
                gameCanvasRef.current?.setShopActive?.("adopcion", false);
              }

              if (stallType === "mesa-amigos") {
                void abrirHostingMundo(null);
                return;
              } else if (stallType.startsWith("amigo-")) {
                const [accion, amigoId] = stallType.split(":");
                if (!amigoId) return;
                if (accion === "amigo-like") {
                  axios
                    .post(`${API_BASE}/social/like/${amigoId}`, null, {
                      headers: { Authorization: `Bearer ${accessToken}` },
                    })
                    .then((res) => toast.ok(res.data?.message || "❤️ Like enviado"))
                    .catch((e) => toast.error(e.response?.data?.detail || "Error al dar like"));
                  return;
                }
                if (accion === "amigo-visita") {
                  setVisitaAmigoId(amigoId);
                  setTabActiva("amigos");
                } else {
                  const amigo = amigosData.find((a) => a.id === amigoId);
                  void abrirHostingMundo(amigo?.nickname ?? null);
                  return;
                }
              } else if (stallType === "canasta-amigos") {
                setTabActiva("amigos");
              } else if (stallType === "podio") {
                setTabActiva("rankings");
              } else if (stallType === "gashapon") {
                setTabActiva("gashapon");
              } else if (stallType === "salas") {
                setTabActiva("jugar");
              } else if (stallType === "fountain") {
                setTabActiva("tienda");
                setOpenBancoCount((c) => c + 1);
                gameCanvasRef.current?.focusStall?.("fountain");
              } else if (stallType === "booster") {
                if (!fixedItemShopEnabled || !randomRewardsEnabled) {
                  toast.info('Las recompensas aleatorias compradas están deshabilitadas.');
                  return;
                }
                gameCanvasRef.current?.focusStall?.("booster");
                gameCanvasRef.current?.setShopActive?.("booster", true);
                return;
              } else if (stallType === "adopcion") {
                if (!fixedItemShopEnabled || !randomRewardsEnabled) {
                  toast.info('La tienda de artículos de precio fijo está deshabilitada.');
                  return;
                }
                gameCanvasRef.current?.focusStall?.("adopcion");
                gameCanvasRef.current?.setShopActive?.("adopcion", true);
                return;
              } else if (stallType === "reset-focus") {
                return;
              } else if (stallType.startsWith("buy-booster:")) {
                // 1-tap desde 3D: abre el drawer de sobres en la tienda
                setStoreSection('official');
                setStoreSectionNonce((n) => n + 1);
                setStoreDrawer('sobres');
                setStoreDrawerNonce((n) => n + 1);
                setTabActiva("tienda");
                setPanelVisible(true);
                return;
              } else if (stallType.startsWith("buy-egg:")) {
                // 1-tap desde 3D: abre el drawer de webitos en la tienda
                setStoreSection('official');
                setStoreSectionNonce((n) => n + 1);
                setStoreDrawer('webitos');
                setStoreDrawerNonce((n) => n + 1);
                setTabActiva("tienda");
                setPanelVisible(true);
                return;
              } else {
                const seccion =
                  stallType === "forja" ? "reciclon" : stallType === "p2p" ? "market" : "official";
                setStoreSection(seccion);
                setStoreSectionNonce((n) => n + 1);
                setTabActiva("tienda");
                gameCanvasRef.current?.focusStall?.(stallType);
              }
              setPanelVisible(true);
            }}
            initialZone="tianguis"
          />
          )}

          {/* HUD TOP BAR — brand (desktop only) → tokens → VIP → settings */}
          <header className="fixed top-0 left-0 right-0 z-40 min-h-14 flex items-center justify-between px-4 sm:px-6 bg-[#060610]/80 backdrop-blur-xl border-b border-white/5 pt-[env(safe-area-inset-top)]">
            {/* Brand — solo visible en desktop */}
            <div className="hidden sm:flex items-center gap-2 select-none">
              <span className="text-xl">🦎</span>
              <span className="font-extrabold text-base sm:text-lg text-[#FF8DA1] tracking-tight drop-shadow-[0_0_8px_rgba(255,141,161,0.4)]">
                AXOLOTTO
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              {/* AXF pill */}
              <div className="relative flex items-center gap-1.5 bg-[#1C1C35]/80 px-2.5 sm:px-3 py-1.5 rounded-full border border-[#E4007C]/20">
                <span className="text-sm select-none">💎</span>
                <span className="text-[#E4007C] font-bold text-sm tabular-nums">{Math.floor(Number(datosBanco.axofichas || 0))}</span>
                <span className="text-gray-600 text-[10px] font-medium hidden sm:inline">AXF</span>
                {floatingAxg.map(f => (
                  <span
                    key={f.id}
                    style={{ '--x': `${f.x}px` } as React.CSSProperties}
                    className="absolute pointer-events-none text-xs font-black text-[#E4007C] animate-float-up z-50 whitespace-nowrap"
                    onAnimationEnd={() => {
                      setFloatingAxg(prev => prev.filter(item => item.id !== f.id));
                    }}
                  >
                    {f.amount}
                  </span>
                ))}
              </div>

              {/* FRJ pill — no decimals */}
              <button
                onClick={() => {
                  if (isGameLocked) {
                    setTabBlocked(true);
                    return;
                  }
                  setTabActiva('tienda');
                  setOpenBancoCount(c => c + 1);
                }}
                className="relative flex items-center gap-1.5 bg-[#1C1C35]/80 px-2.5 sm:px-3 py-1.5 rounded-full border border-amber-500/20 hover:border-amber-400/50 hover:bg-amber-900/20 transition-all active:scale-95"
                title="Mis Frijolitos"
              >
                <span className="text-sm select-none">🪙</span>
                <span className="text-amber-500 font-bold text-sm tabular-nums">
                  {Number(datosBanco.frijolitos || 0).toFixed(0)}
                </span>
                <span className="text-gray-600 text-[10px] font-medium hidden sm:inline">FRJ</span>
                {floatingGal.map(f => (
                  <span
                     key={f.id}
                     style={{ '--x': `${f.x}px` } as React.CSSProperties}
                     className="absolute pointer-events-none text-xs font-black text-amber-500 animate-float-up z-50 whitespace-nowrap"
                     onAnimationEnd={() => {
                       setFloatingGal(prev => prev.filter(item => item.id !== f.id));
                     }}
                  >
                    {f.amount}
                  </span>
                ))}
              </button>
 
              {/* VIP Chip */}
              {vipSalesEnabled && <VipChip
                vipTier={datosBanco.vip_tier}
                daysRemaining={datosBanco.vip_days_remaining}
                pendingGal={datosBanco.vip_pending_gal}
                onClick={() => {
                  if (isGameLocked) {
                    setTabBlocked(true);
                    return;
                  }
                  setVipModalOpen(true);
                }}
              />}
 
              {/* Settings */}
              <button
                onClick={() => {
                  if (isGameLocked) {
                    setTabBlocked(true);
                    return;
                  }
                  setSettingsModalOpen(true);
                }}
                className="p-2 rounded-full bg-[#1C1C35]/80 border border-white/5 text-gray-500 hover:text-[#FF8DA1] hover:bg-[#FF8DA1]/15 hover:border-[#FF8DA1]/30 transition-all"
                title="Ajustes"
              >
                <Settings size={13} />
              </button>

              {/* Tridyland Hub Status Dot */}
              <HubStatusDot className="ml-1" />
            </div>
          </header>

          {/* Panel de decoración de la sala (slot tipado del diorama) */}
          <DecorSlotPanel
            isOpen={decorSlotId !== null}
            onClose={() => setDecorSlotId(null)}
            slotId={decorSlotId}
            token={accessToken}
            userId={user?.id || ""}
            onChanged={() => {
              setDecorNonce((n) => n + 1); // re-fetch /cave/decorations → diorama
              actualizarSaldosSilencioso(); // la compra gasta FRJ
            }}
          />

          {/* Panel in-game: Venta de Sobrecitos */}
          {randomRewardsEnabled && <SobrecitosStallPanel
            open={sobrecitosStallOpen}
            onClose={() => {
              setSobrecitosStallOpen(false);
              gameCanvasRef.current?.resetFocus?.();
            }}
            userId={user?.id || ""}
            token={accessToken}
            recargarSaldos={actualizarSaldosSilencioso}
          />}

          {/* VIP Modal */}
          {vipSalesEnabled && <VipModal
            isOpen={vipModalOpen}
            onClose={() => setVipModalOpen(false)}
            token={accessToken}
            userId={user?.id || ""}
            balances={datosBanco}
            recargarSaldos={actualizarSaldosSilencioso}
            onVipSuccess={toast.vip}
          />}

          {/* Hostear sala desde el mundo (mesa de amigos / burbuja 🎲).
              Montaje condicional: cada apertura remonta el modal para que
              tome la visibilidad/invitado preconfigurados. */}
          {paidEntriesEnabled && hostingOpen && (
            <HostingSetupModal
              token={accessToken}
              isOpen
              onClose={() => setHostingOpen(false)}
              onCreated={() => {
                // Quedarse en el mundo: el wizard de PlayMode no lista salas
                // hosteadas (eso llega en Fase 3 con el Cenote de las Salas).
                toast.ok("🎴 ¡Tu mesa quedó abierta! Tus amigos ya pueden unirse.");
              }}
              tableSeats={hostingSeats}
              initialVisibility="friends"
              inviteNickname={hostingInvite}
            />
          )}

          {/* Settings Modal */}
          <SettingsModal
            isOpen={settingsModalOpen}
            onClose={() => setSettingsModalOpen(false)}
            onLogout={logout}
            onResetTutorial={handleDevReset}
            onQualityChange={() => {
              // La calidad se detecta al montar el motor; recargar para aplicar.
              window.location.reload();
            }}
          />

          {/* Ticker de Actividad Global */}
          {tickerFeed.length > 0 && (
            <div className="fixed top-14 left-0 right-0 z-30 h-6 bg-[#080816]/90 backdrop-blur-md border-b border-white/5 flex items-center overflow-hidden text-[10px] select-none">
              <div className="flex whitespace-nowrap ticker-track gap-8 py-1">
                {[...tickerFeed, ...tickerFeed].map((f, i) => {
                  const isBronze = f.tier === 'cobre';
                  const isSilver = f.tier === 'plata';
                  const tierBadge = isBronze ? '🍀 Cobre' : isSilver ? '🛡️ Plata' : '👑 Oro';
                  const badgeColor = isBronze ? 'text-orange-400' : isSilver ? 'text-cyan-400' : 'text-yellow-400';
                  return (
                    <span key={i} className="flex items-center gap-1.5 font-mono text-slate-300">
                      <span className={`font-black ${badgeColor}`}>{tierBadge}</span>
                      <span className="text-white font-extrabold">@{f.nickname}</span>
                      <span>{f.outcome_text}</span>
                      <span className="text-slate-600 text-[8px]">
                        ({new Date(f.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})})
                      </span>
                      <span className="text-slate-700 mx-2">·</span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* CONTENT AREA — padded away from HUD and dock.
              Con el mundo activo y panel cerrado, el main queda vacío y con
              pointer-events-none para que los taps lleguen al diorama. */}
          <main
            className={`relative z-10 ${tickerFeed.length > 0 ? 'pt-20' : 'pt-14'} pb-20 min-h-screen ${
              !panelVisible ? 'pointer-events-none' : ''
            }`}
          >
            {/* Tab-lock banner */}
            {tabBlocked && (
              <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 px-5 py-2 bg-amber-950/90 border border-amber-500/40 text-amber-300 text-xs font-bold rounded-full shadow-[0_0_20px_rgba(245,158,11,0.25)] animate-toast-in">
                🔒 Termina tu partida actual antes de cambiar de zona
              </div>
            )}
            {panelVisible && (
            <div key={tabActiva} className="max-w-5xl mx-auto px-3 sm:px-6 py-4 animate-tab-fade">
              {tabActiva === 'tienda' && (
                <AxolottoStore
                  userId={user?.id || ""}
                  balances={datosBanco}
                  token={accessToken}
                  cambiarTab={setTabActiva}
                  recargarSaldos={actualizarSaldosSilencioso}
                  lastShopEvent={lastShopEvent}
                  openBanco={openBancoCount}
                  initialSection={storeSection}
                  sectionNonce={storeSectionNonce}
                  initialDrawer={storeDrawer}
                  drawerNonce={storeDrawerNonce}
                />
              )}
              {tabActiva === 'jugar' && (
                <PlayMode
                  userId={user?.id || ""}
                  token={accessToken}
                  balances={datosBanco}
                  recargarSaldos={actualizarSaldosSilencioso}
                  lastGameEvent={lastGameEvent}
                  earningsQueue={earningsQueue}
                  onEarningsSeen={() => setEarningsQueue([])}
                  onGameSessionChange={setGameSessionActive}
                />
              )}
              {/* Mochila unificada: tabs cartas/tablas/items en un solo componente */}
              {(tabActiva === 'mochila' || tabActiva === 'cartas' || tabActiva === 'tablas') && (
                <Inventory
                  userId={user?.id || ""}
                  token={accessToken}
                  cambiarTab={(tab: string) => setTabActiva(tab as TabId)}
                  initialTab={tabActiva === 'tablas' ? 'tablas' : tabActiva === 'cartas' ? 'cartas' : mochilaInitialTab}
                  recargarSaldos={actualizarSaldosSilencioso}
                />
              )}
              {/* santuario = El Nido (merged webitos + axolotitos). Legacy criadero/axolotitos ids redirect here.
                  Con el mundo activo solo aparece como panel (gestión: alimentar/eclosionar/expandir). */}
              {(tabActiva === 'santuario' || tabActiva === 'criadero' || tabActiva === 'axolotitos') && (
                <Santuario
                  userId={user?.id || ""}
                  token={accessToken}
                  cambiarTab={(tab) => setTabActiva(tab as TabId)}
                  vipTier={datosBanco?.vip_tier}
                  initialSelectedSlotId={initialSelectedSlotId}
                  onClearSelectedSlot={() => setInitialSelectedSlotId(null)}
                />
              )}
              {tabActiva === 'rankings'   && <Rankings  userId={user?.id || ""} token={accessToken} cambiarTab={setTabActiva}                   />}
{tabActiva === 'amigos'    && <AmigosPage userId={user?.id || ""} token={accessToken} onNavigate={(tab) => setTabActiva(tab as TabId)} visitFriendId={visitaAmigoId} onVisitHandled={() => setVisitaAmigoId(null)} />}
              {tabActiva === 'gashapon'   && (
                <Gashapon
                  userId={user?.id || ""}
                  token={accessToken}
                  recargarSaldos={actualizarSaldosSilencioso}
                  balances={datosBanco || { frijolitos: 0 }}
                />
              )}
              {tabActiva === 'gana' && (
                <EarnHub
                  token={accessToken}
                  userId={user?.id || ""}
                  onNavigate={(tab) => {
                    safeSetTab(tab);
                    setPanelVisible(true);
                  }}
                />
              )}
            </div>
            )}
          </main>

          {/* Botón flotante para abrir/cerrar el panel de la zona */}
          <button
            onClick={() => setPanelVisible((v) => !v)}
            className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full text-sm font-bold border transition-all active:scale-95 ${
              panelVisible
                ? 'bg-[#1C1C35]/90 text-gray-300 border-white/15 hover:border-white/40'
                : 'bg-[var(--papel-cempasuchil)] text-black border-transparent shadow-[0_0_18px_rgba(245,158,11,0.45)]'
            }`}
          >
            {panelVisible ? '🌊 Ver mundo' : '📜 Abrir panel'}
          </button>

          {/* Mochila flotante — abre el dashboard unificado en la sección seleccionada */}
          <MochilaFloating
            isInventoryOpen={(tabActiva === 'mochila' || tabActiva === 'cartas' || tabActiva === 'tablas') && panelVisible}
            onCloseInventory={() => setPanelVisible(false)}
            onOpenSection={(section) => {
              if (isGameLocked) {
                setTabBlocked(true);
                return;
              }
              // Toggle: if inventory panel is already open, close it
              if ((tabActiva === 'mochila' || tabActiva === 'cartas' || tabActiva === 'tablas') && panelVisible) {
                setPanelVisible(false);
              } else {
                setMochilaInitialTab(section);
                setTabActiva("mochila");
                setPanelVisible(true);
              }
            }}
          />

          {/* Lunar claim floating button — only visible when reward available */}
          {passiveRewardsEnabled && !activeGame?.active && (
            <LunarFloating
              token={accessToken}
              onSuccess={actualizarSaldosSilencioso}
            />
          )}

          {/* BOTTOM DOCK — 3 macrozonas */}
          <ZoneDockMacro
            tabActiva={tabActiva}
            dailyClaimAvailable={dailyClaimAvailable}
            onNavigate={(tab, zone) => {
              if (isGameLocked && tab !== 'jugar') {
                setTabBlocked(true);
                return;
              }
              setTabActiva(tab);
              setPanelVisible(false);
              gameCanvasRef.current?.navigateToZone(zone);
            }}
          />
        </>
      ) : authenticated ? (
        /* ── Authenticated but wallet data still loading ────────────────── */
        <div className="relative z-10 flex h-screen items-center justify-center">
          <div className="text-center">
            <p className="text-[#FF8DA1] text-2xl font-black tracking-tight animate-pulse">🦎 AXOLOTTO</p>
            <p className="text-gray-600 text-sm mt-2">{mensajeBackend}</p>
          </div>
        </div>
      ) : (
        /* ── Login screen ───────────────────────────────────────────────── */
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
  </RealtimeProvider>
  );
}
