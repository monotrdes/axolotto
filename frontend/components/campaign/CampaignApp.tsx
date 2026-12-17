"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE } from "@/lib/api";
import { useCampaignAuth } from "./CampaignAuthProvider";
import CampaignLogin from "./CampaignLogin";
import AxolotitoSprite from "./AxolotitoSprite";
import AxolotitoEditor, { companionRecipe } from "./AxolotitoEditor";
import CampaignMatch from "./CampaignMatch";
import { MapHorizon, MapScenery, mapNodeX } from "./MapScenery";
import type { CampaignReward } from "./types";
import CampaignCollection from "./CampaignCollection";
import CampaignLeaderboard from "./CampaignLeaderboard";
import { playPregon } from "./pregones";
import CardVoiceSelect from "./CardVoiceSelect";
import { playButtonSound } from "./gameSound";
import { useDuelMusic } from "./useDuelMusic";
import CampaignTeam from "./CampaignTeam";
import CampaignToday from "./CampaignToday";
import CampaignAccount from "./CampaignAccount";
import FamilyTable from "./FamilyTable";
import { BOARD_MARKERS, BoardGrid, CardArt, Dialog, Pattern, type BoardMarker } from "./CampaignPrimitives";
import { GuardianPortrait, JourneyBook, StoryCard } from "./CampaignStory";
import { episodeForLevel } from "./story";
import {
  AIDS,
  type Api,
  type Bootstrap,
  type Level,
  type LiveSession,
  type PaceMode,
} from "./types";

type CampaignSettings = {
  voice: boolean;
  effects: boolean;
  contrast: boolean;
  large: boolean;
  reduced: boolean;
  pace: PaceMode;
};
type FavoriteSetup = {
  axolotitoId: number;
  boardIds: number[];
  aids: string[];
  pace: PaceMode;
};

export default function CampaignApp() {
  const auth = useCampaignAuth();
  return <CampaignSession key={auth.userId} />;
}

function CampaignSession() {
  const auth = useCampaignAuth();
  const { getAccessToken, localAccess, userId } = auth;
  const [preferredMarker, setPreferredMarker] = useState<BoardMarker>("cap");
  useEffect(() => {
    const saved = localStorage.getItem(`axolotto-board-marker:${userId ?? "local"}`);
    setPreferredMarker(BOARD_MARKERS.find(item => item.id === saved)?.id ?? "cap");
  }, [userId]);
  const [data, setData] = useState<Bootstrap | null>(null);
  const [packFocus, setPackFocus] = useState<string>();
  const [collectionTab, setCollectionTab] = useState("Cartas");
  const [tab, setTab] = useState("Mapa");
  const [error, setError] = useState("");
  const [onlineEnabled, setOnlineEnabled] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    fetch(`${API_BASE}/online/capability`, { signal: request.signal, cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(policy => { if (!request.signal.aborted) setOnlineEnabled(policy?.enabled === true); })
      .catch(() => { if (!request.signal.aborted) setOnlineEnabled(false); });
    return () => request.abort();
  }, []);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState("");
  const [selected, setSelected] = useState<Level | null>(null);
  const [storyIntro, setStoryIntro] = useState(false);
  const [editingAxo, setEditingAxo] = useState<number | null>(null);
  const [previewAccessory, setPreviewAccessory] = useState<number>();
  const [axo, setAxo] = useState(0);
  const [boards, setBoards] = useState<number[]>([]);
  const [aids, setAids] = useState<string[]>([]);
  const [assist, setAssist] = useState(false);
  const [advancedSetup, setAdvancedSetup] = useState(false);
  const [favoriteSetup, setFavoriteSetup] = useState<FavoriteSetup | null>(null);
  const [game, setGame] = useState<LiveSession | null>(null);
  const [controller, setController] = useState("");
  const [voice, setVoice] = useState(true);
  const [effects, setEffects] = useState(true);
  const [contrast, setContrast] = useState(false);
  const [large, setLarge] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [pace, setPace] = useState<PaceMode>("normal");
  const [practice, setPractice] = useState<number[]>([]);
  const [hatching, setHatching] = useState(false);
  const [practiceMessage, setPracticeMessage] = useState("");
  const currentNode = useRef<HTMLButtonElement>(null);
  const campaignAudio = useRef<AudioContext | null>(null);
  useDuelMusic(effects && data?.profile.profile_complete && tab === "Mapa" && !game ? "map" : null);
  useEffect(() => {
    setController(crypto.randomUUID());
    const settings = localStorage.getItem("axolotto-campaign-settings");
    if (settings) {
      try {
        const saved = JSON.parse(settings);
        setVoice(saved.voice !== false);
        setEffects(saved.effects !== false);
        setContrast(saved.contrast === true);
        setLarge(saved.large === true);
        setReduced(saved.reduced === true);
        setPace(saved.pace === "comfortable" || saved.pace === "dynamic" ? saved.pace : "normal");
      } catch {
        /* Ignore obsolete browser preferences. */
      }
    }
    try {
      const favorite = localStorage.getItem("axolotto-campaign-favorite");
      if (favorite) setFavoriteSetup(JSON.parse(favorite));
    } catch {
      localStorage.removeItem("axolotto-campaign-favorite");
    }
  }, []);
  const api: Api = useCallback(
    async <T,>(path: string, method = "GET", body?: unknown): Promise<T> => {
      const token = await getAccessToken();
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      else if (localAccess && userId === "local:campaign-player")
        headers["X-Dev-User"] = userId;
      else
        throw new Error(
          "Tu sesión venció. Vuelve a entrar; tu partida sigue guardada.",
        );
      const response = await fetch(`${API_BASE}${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        const detail = payload?.detail;
        throw new Error(
          typeof detail === "string"
            ? detail
            : typeof detail?.message === "string"
              ? detail.message
              : `No se pudo completar la acción (${response.status}).`,
        );
      }
      return payload as T;
    },
    [getAccessToken, localAccess, userId],
  );
  const refresh = useCallback(async () => {
    const next = await api<Bootstrap>("/campaign-journey/bootstrap", "POST");
    setData(next);
    setAxo((previous) =>
      next.axolotitos.some((item) => item.id === previous)
        ? previous
        : next.starter.axo_id,
    );
    setBoards((previous) => {
      const valid = previous
        .filter((id) => next.boards.some((board) => board.id === id))
        .slice(0, next.campaign.player_board_slots);
      return valid.length ? valid : [next.starter.board_id];
    });
    return next;
  }, [api]);
  useEffect(() => {
    let active = true;
    setData(null);
    setGame(null);
    if (!auth.ready || !auth.authenticated) return;
    setBusy(true);
    void refresh()
      .catch((cause) => {
        if (active) setError(cause.message);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [auth.ready, auth.authenticated, auth.userId, refresh]);
  useEffect(() => {
    if (tab !== "Mapa" || data?.profile.onboarding_step !== "complete") return;
    const frame = window.requestAnimationFrame(() =>
      currentNode.current?.scrollIntoView({
        block: "center",
        inline: "center",
        behavior: reduced ? "auto" : "smooth",
      }),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [
    tab,
    data?.profile.onboarding_step,
    data?.campaign.current_level,
    reduced,
  ]);
  async function run(task: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Algo no salió bien. Intenta otra vez.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function onboarding(step: string, axoName?: string) {
    await api("/campaign-journey/onboarding", "POST", {
      step,
      ...(axoName ? { axo_name: axoName } : {}),
    });
    await refresh();
  }
  function hatchEgg(name: string) {
    void run(async () => {
      setHatching(true);
      try {
        if (!reduced && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          await new Promise(resolve => window.setTimeout(resolve, 680));
        }
        await onboarding("axo", name);
      } finally {
        setHatching(false);
      }
    });
  }
  async function startAttempt(levelId: number, requestId: string, setup?: LiveSession["rematch_setup"]) {
    unlockCampaignEffects();
    if (voice) playPregon(55);
    const next = await api<LiveSession>("/campaign/sessions", "POST", {
      request_id: requestId,
      controller_id: controller,
      level_id: levelId,
      axolotito_id: setup?.axolotito_id ?? axo,
      board_ids: setup?.board_ids ?? boards,
      powerups: setup?.powerups ?? aids,
      assist: setup?.assist ?? assist,
      pace_mode: setup?.pace_mode ?? pace,
    });
    setGame(next);
    setSelected(null);
  }
  function unlockCampaignEffects() {
    if (!effects || typeof AudioContext === "undefined") return;
    if (!campaignAudio.current || campaignAudio.current.state === "closed")
      campaignAudio.current = new AudioContext();
    if (campaignAudio.current.state === "suspended")
      void campaignAudio.current.resume();
  }
  function persistSettings(next: CampaignSettings) {
    setVoice(next.voice);
    setEffects(next.effects);
    setContrast(next.contrast);
    setLarge(next.large);
    setReduced(next.reduced);
    setPace(next.pace);
    localStorage.setItem("axolotto-campaign-settings", JSON.stringify(next));
  }
  function playLevelSound(level: Level) {
    if (!effects) return;
    unlockCampaignEffects();
    const audio = campaignAudio.current;
    if (!audio) return;
    const region = Math.max(0, Math.min(3, (level.kit ?? 3) / 3 - 1));
    const notes = [523.25, 392, 659.25, 329.63];
    const root = notes[region] * 2 ** (((level.number - 1) % 3) / 12);
    const intervals = level.boss ? [1, 1.25, 1.5, 2] : [1, region === 2 ? 1.5 : 1.25, 2];
    const start = audio.currentTime + 0.025;
    intervals.forEach((interval, index) => {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      const time = start + index * 0.065;
      oscillator.type = region === 1 || region === 3 ? "triangle" : "sine";
      oscillator.frequency.value = root * interval;
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.exponentialRampToValueAtTime(0.043, time + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.23);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(time);
      oscillator.stop(time + 0.24);
    });
  }
  function selectLevel(level: Level | null) {
    if (level && !level.locked) playLevelSound(level);
    setSelected(level);
    const introId = level ? `${episodeForLevel(level).id}-intro` : "";
    setStoryIntro(
      Boolean(
        level &&
        !level.locked &&
        !level.completed &&
        !data?.seen_story_scenes?.includes(introId),
      ),
    );
    const validFavoriteBoards = favoriteSetup?.boardIds.filter((id) =>
      data?.boards.some((board) => board.id === id),
    ).slice(0, data?.campaign.player_board_slots ?? 1) ?? [];
    if (favoriteSetup && data?.axolotitos.some((item) => item.id === favoriteSetup.axolotitoId))
      setAxo(favoriteSetup.axolotitoId);
    if (validFavoriteBoards.length) setBoards(validFavoriteBoards);
    const availableAids = new Set(level?.available_powerups ?? data?.campaign.unlocked_powerups ?? []);
    const favoriteAids = favoriteSetup?.aids.filter((aid) => availableAids.has(aid)) ?? [];
    setAids(favoriteSetup && (!favoriteSetup.aids.length || favoriteAids.length)
      ? favoriteAids
      : level && level.enemy_tables >= 3 && availableAids.has("radar") ? ["radar"]
      : availableAids.has("flash") ? ["flash"] : []);
    if (favoriteSetup) setPace(favoriteSetup.pace);
    setAssist(false);
    setAdvancedSetup(false);
  }
  function saveFavorite() {
    const favorite: FavoriteSetup = { axolotitoId: axo, boardIds: boards, aids, pace };
    localStorage.setItem("axolotto-campaign-favorite", JSON.stringify(favorite));
    setFavoriteSetup(favorite);
    setAdvancedSetup(false);
  }
  function markIntroSeen(level: Level) {
    const sceneId = `${episodeForLevel(level).id}-intro`;
    setStoryIntro(false);
    setData((current) =>
      current
        ? {
            ...current,
            seen_story_scenes: [
              ...new Set([...(current.seen_story_scenes ?? []), sceneId]),
            ],
          }
        : current,
    );
    void api(`/campaign-journey/story-scenes/${sceneId}/seen`, "POST").catch(
      () => undefined,
    );
  }
  if (!auth.ready)
    return (
      <main className="journey">
        <section className="journey-welcome" role="status">
          <h1>Axolotto</h1>
          <p>Preparando tu aventura…</p>
        </section>
      </main>
    );
  if (!auth.authenticated)
    return (
      <main className="journey journey-access">
        <CampaignLogin />
      </main>
    );
  if (!data)
    return (
      <main className="journey">
        <section className="journey-welcome">
          <h1>Preparando tu equipo</h1>
          <p>Comprobamos tu Axolotito, tu tabla y tu progreso.</p>
          {error ? (
            <>
              <p role="alert" className="journey-error">
                {error}
              </p>
              <button
                className="primary"
                onClick={() => void run(refresh)}
                disabled={busy}
              >
                Reintentar
              </button>
              <button onClick={() => void auth.logout()}>
                Volver al acceso
              </button>
            </>
          ) : (
            <p role="status">Un momento…</p>
          )}
        </section>
      </main>
    );
  const starterBoard =
    data.boards.find((board) => board.id === data.starter.board_id) ??
    data.boards[0];
  const starterAxo = data.axolotitos.find(
    (item) => item.id === data.starter.axo_id,
  );
  const suggestedName = starterAxo?.name && starterAxo.name !== "Mi Axolotito"
    ? starterAxo.name
    : ["Chispi", "Moti", "Nopalín", "Lunita", "Tepoz", "Pompón", "Mielito", "Ajoli", "Tuli", "Burbujas", "Piquín", "Nubi"][Math.abs(starterAxo?.id ?? 0) % 12];
  const companion = data.axolotitos.find(item => item.id === axo) ?? starterAxo;
  const activeCompanion = data.axolotitos.find(item => item.id === game?.axolotito_id) ?? companion;
  const editingCompanion = data.axolotitos.find(item => item.id === editingAxo);
  const step = data.profile.onboarding_step;
  function discover(reward: CampaignReward) {
    if (reward.type === "cosmetic" && (activeCompanion || companion)) {
      const target = (activeCompanion ?? companion)!;
      const accessories: Record<string, number> = {
        flor_manantial: 1, panuelo_canales: 2, corona_lunar: 3, collar_jade: 4, broche_jardin: 5,
      };
      void run(async () => {
        if (reward.discovery_key) await api(`/campaign-journey/discoveries/${reward.discovery_key}/seen`, "POST");
        await refresh();
        setPreviewAccessory(accessories[String(reward.id)]);
        setEditingAxo(target.id);
      });
      return;
    }
    setGame(null);
    if (reward.type === "pack" || reward.type === "coins" || reward.type === "board_slot" || reward.type === "board") {
      setCollectionTab(reward.type.startsWith("board") ? "Tablas" : "Sobrecitos");
      setPackFocus(reward.type === "pack" ? String(reward.id) : undefined);
      setTab("Colección");
    } else {
      setTab("Equipo");
      if (reward.type === "cosmetic" && companion) setEditingAxo(companion.id);
    }
    void run(async () => {
      if (reward.discovery_key) await api(`/campaign-journey/discoveries/${reward.discovery_key}/seen`, "POST");
      await refresh();
    });
  }
  const highest = data.campaign.highest_completed_level;
  function equipMarker(item: BoardMarker) {
    setPreferredMarker(item);
    localStorage.setItem(`axolotto-board-marker:${userId ?? "local"}`, item);
  }
  const marker = BOARD_MARKERS.some(item => item.id === preferredMarker && item.wins <= highest) ? preferredMarker : "cap";
  const lastWon = data.campaign.last_won_level ?? highest;
  const campaignRegions = Array.from(
    new Set(data.campaign.levels.map((level) => level.region)),
  );
  return (
    <main
      className={`journey ${tab === "Mapa" && step === "complete" && !game ? "map-mode" : ""} ${contrast ? "high-contrast" : ""} ${large ? "large-text" : ""} ${reduced ? "reduce-motion" : ""}`}
      onClickCapture={event => { if (effects) playButtonSound(event.target); }}
    >
      {editingCompanion && <AxolotitoEditor key={editingCompanion.id} axo={editingCompanion} api={api} previewAccessory={previewAccessory}
        onClose={() => { setEditingAxo(null); setPreviewAccessory(undefined); }} onSaved={sprite => {
          setData(current => current && ({ ...current, axolotitos: current.axolotitos.map(item =>
            item.id === editingCompanion.id ? { ...item, sprite } : item) }));
          setEditingAxo(null);
          setPreviewAccessory(undefined);
        }} />}
      <a className="journey-skip" href="#journey-content">
        Saltar al contenido
      </a>
      <header className="journey-header">
        <a href="/play/campaign" aria-label="Axolotto, inicio">
          Axolotto
          <small>una aventura de lotería</small>
        </a>
        <span aria-label={`${data.campaign.total_stars} estrellas`}>
          ★ {data.campaign.total_stars}
        </span>
        <span aria-label={`${data.campaign_coins} monedas de campaña`}>
          ● {data.campaign_coins}
        </span>
        <button
          onClick={() => setModal("profile")}
          aria-label="Perfil y ajustes"
        >
          {data.profile.nickname || "Mi perfil"} ◉
        </button>
      </header>
      {error && (
        <div className="journey-error" role="alert">
          {error}
          <button onClick={() => setError("")} aria-label="Cerrar error">
            ✕
          </button>
        </div>
      )}
      <div id="journey-content">
        {!data.profile.profile_complete ? (
          <section className="journey-welcome onboarding-welcome">
            <p className="eyebrow">Festival Lunar</p>
            <h1>Un huevo te espera en el Manantial</h1>
            <p>Adopta a tu Axolotito, aprende a cantar ¡Buenas! y recupera con él los cantos del Festival Lunar.</p>
            <div className="onboarding-route" aria-label="Primeros pasos">
              <span>🥚 Adopta</span><span>▦ Juega</span><span>✦ Explora</span>
            </div>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void run(async () => {
                  await api("/campaign-journey/profile", "PATCH", {
                    nickname: form.get("nickname"),
                    age_band: form.get("age_band"),
                    terms_accepted: true,
                    privacy_accepted: true,
                  });
                  await refresh();
                });
              }}
            >
              <label>
                Alias
                <input
                  name="nickname"
                  defaultValue={data.profile.nickname || "Explorador"}
                  minLength={2}
                  maxLength={30}
                  required
                />
              </label>
              <label>
                Grupo de edad
                <select name="age_band" required defaultValue="">
                  <option value="" disabled>
                    Selecciona tu grupo
                  </option>
                  <option value="teen_13_17">13 a 17 años</option>
                  <option value="adult_18_plus">18 años o más</option>
                </select>
              </label>
              <label className="check">
                <input type="checkbox" required />
                He leído y acepto los{" "}
                <a href="/terms" target="_blank" rel="noreferrer">
                  términos
                </a>{" "}
                y el{" "}
                <a href="/privacy" target="_blank" rel="noreferrer">
                  aviso de privacidad
                </a>
                .
              </label>
              <button className="primary" disabled={busy}>
                Ir al Manantial
              </button>
            </form>
          </section>
        ) : step !== "complete" ? (
          <section className={step === "practice" ? "journey-welcome journey-practice onboarding-welcome" : "journey-welcome onboarding-welcome"}>
            <p className="eyebrow">{step === "practice" || step === "board" ? "Paso 3 de 3 · Tu primer canto" : step === "axo" ? "Paso 2 de 3 · Tu compañero" : "Paso 1 de 3 · El Manantial"}</p>
            {step === "egg" || !["axo", "board", "practice"].includes(step) ? (
              <>
                <button type="button" className={`onboarding-egg${hatching ? " is-hatching" : ""}`} disabled={busy}
                  aria-label="Abrir el huevo" onClick={() => hatchEgg(suggestedName)}>
                  <svg className="egg-membrane" aria-hidden="true" viewBox="0 0 150 150">
                    <path className="egg-shell" d="M39 27C57 11 81 12 103 22C124 31 134 54 133 79C133 103 119 125 95 134C73 142 48 137 30 124C12 111 11 84 15 64C19 48 26 37 39 27Z"/>
                    <path className="egg-glint" d="M32 59Q42 34 67 29M33 70l-2 5"/>
                    <path className="egg-hint" d="M54 91Q55 75 68 71Q65 67 63 63Q72 64 76 68Q80 63 87 62L84 70Q97 73 96 85Q95 97 80 101Q68 103 61 98Q54 100 46 104Q50 98 54 91Z"/>
                    <path className="egg-fleck" d="M108 46l2 7 7 2-7 2-2 7-2-7-7-2 7-2zM43 99l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/>
                    <circle className="egg-fleck" cx="111" cy="89" r="3"/><circle className="egg-fleck" cx="54" cy="52" r="3"/>
                  </svg>
                  <span className="egg-sparkle" aria-hidden="true"><i /><i /><i /><i /></span>
                </button>
                <h1>¡Se está moviendo!</h1>
                <p>Algo chapotea dentro del huevo. Tócalo para conocer al Axolotito que te acompañará por el festival.</p>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => hatchEgg(suggestedName)}
                >
                  {hatching ? "¡Está saliendo!" : "Abrir el huevo"}
                </button>
              </>
            ) : step === "axo" ? (
              <>
                {starterAxo && <AxolotitoSprite recipe={companionRecipe(starterAxo)} className="companion-preview onboarding-hatch" hatchling mood="winning" celebrate />}
                <h1>¡Tu nuevo compañero!</h1>
                <p>Ya tienes una tabla de 16 cartas. Ponle nombre a tu compañero y practiquen juntos el primer canto.</p>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    const firstCard = data.catalog.find(card => card.id === starterBoard.card_ids[0]);
                    if (!busy && voice && firstCard) playPregon(firstCard.number);
                    void run(() =>
                      onboarding("practice", String(form.get("name"))),
                    );
                  }}
                >
                  <label>
                    Su nombre · puedes cambiarlo
                    <input
                      name="name"
                      defaultValue={suggestedName}
                      required
                      maxLength={30}
                    />
                  </label>
                  <button className="primary" disabled={busy}>
                    Practicar el primer canto
                  </button>
                </form>
              </>
            ) : step === "board" ? (
              <>
                <h1>Tu primera tabla</h1>
                <p>
                  Es tuya y siempre podrás usarla. Las 16 cartas son tu punto de
                  partida.
                </p>
                <BoardGrid board={starterBoard} cards={data.catalog} />
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => void run(() => onboarding("practice"))}
                >
                  Aprender a marcar
                </button>
              </>
            ) : (
              <>
                <h1>
                  {practice.length === 4
                    ? "¡Línea completa!"
                    : "Completa la fila"}
                </h1>
                <p aria-live="polite">
                  {practice.length === 4
                    ? "Para ganar, pulsa ¡Buenas! antes de que el rival cierre su figura."
                    : `Busca en la fila la misma carta que ves arriba. Llevas ${practice.length} de 4 marcas.`}
                </p>
                <progress className="onboarding-marks" aria-label="Cartas marcadas" max={4} value={practice.length} />
                <div className="practice-cue">
                  {practice.length < 4 ? (
                  <div className="journey-training-card" role="status">
                    <CardArt
                      card={data.catalog.find(
                        (card) =>
                          card.id === starterBoard.card_ids[practice.length],
                      )}
                    />
                  </div>
                  ) : (
                    <button
                      className="primary practice-claim"
                      disabled={busy}
                      onClick={() => void run(() => onboarding("complete"))}
                    >
                      ¡Buenas!
                    </button>
                  )}
                </div>
                <BoardGrid
                  marker={marker}
                  board={{ ...starterBoard, card_ids: starterBoard.card_ids.slice(0, 4), marked_indices: practice }}
                  cards={data.catalog}
                  called={starterBoard.card_ids.slice(0, practice.length + 1)}
                  current={practice.length < 4 ? starterBoard.card_ids[practice.length] : null}
                  highlight
                  onMark={(cell) => {
                    if (cell === practice.length && cell < 4) {
                      setPractice([...practice, cell]);
                      setPracticeMessage("");
                      const next = data.catalog.find(card => card.id === starterBoard.card_ids[cell + 1]);
                      if (voice && cell < 3 && next) playPregon(next.number);
                    } else
                      setPracticeMessage(
                        "Busca la carta que acabamos de cantar. No pasa nada, inténtalo otra vez.",
                      );
                  }}
                />
                {practice.length < 4 && <button type="button" className="quiet" onClick={() => {
                  const card = data.catalog.find(item => item.id === starterBoard.card_ids[practice.length]);
                  if (card) playPregon(card.number);
                }}>♪ Escuchar carta</button>}
                <p role="status">{practiceMessage}</p>
              </>
            )}
            {(step === "board" || step === "practice") && practice.length < 4 && (
              <button
                className="quiet"
                disabled={busy}
                onClick={() => void run(() => onboarding("complete"))}
              >
                Omitir práctica e ir al mapa
              </button>
            )}
          </section>
        ) : game ? (
          <CampaignMatch
            marker={marker}
            key={game.id}
            initial={game}
            companion={activeCompanion}
            api={api}
            controller={controller}
            cards={data.catalog}
            voice={voice}
            effects={effects}
            initialAudioContext={campaignAudio.current}
            onRematch={game.level.id > 0 && game.rematch_setup?.board_ids?.length
              ? requestId => startAttempt(game.level.id, requestId, game.rematch_setup)
              : undefined}
            onDiscover={discover}
            newlyUnlockedMarker={game.level.id > 0 && !data.campaign.levels.some(level => level.id === game.level.id && level.completed)
              ? BOARD_MARKERS.find(item => item.wins === highest + 1) : undefined}
            onEquipMarker={item => void run(async () => { await refresh(); equipMarker(item); })}
            onNextLevel={game.level.id > 0 && game.level.id !== data.campaign.levels.at(-1)?.id ? () => {
              void run(async () => {
                const fresh = await refresh();
                const next = fresh.campaign.levels.find(level => level.id === fresh.campaign.current_level && !level.locked);
                setGame(null);
                if (next) selectLevel(next);
              });
            } : undefined}
            onExit={() => {
              setGame(null);
              void run(refresh);
            }}
          />
        ) : (
          <>
            {data.active_session_id && (
              <div className="journey-resume">
                <span>Tienes una partida guardada.</span>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    unlockCampaignEffects();
                    void run(async () =>
                      setGame(
                        await api<LiveSession>(
                          `/campaign/sessions/${data.active_session_id}?controller_id=${controller}`,
                        ),
                      ),
                    );
                  }}
                >
                  Retomar partida
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm("¿Cerrar la partida atascada? Conservarás todo tu progreso anterior.")) return;
                    void run(async () => {
                      await api(`/campaign/sessions/${data.active_session_id}/discard`, "POST");
                      setGame(null);
                      await refresh();
                    });
                  }}
                >
                  Cerrar partida atascada
                </button>
              </div>
            )}
            {tab === "Mapa" && (
              <section className="journey-map-screen">
                <div className="map-hud" aria-label="Progreso de campaña">
                  <div className="map-hud-progress">
                    <small>{data.campaign.levels.find(level => level.id === data.campaign.current_level)?.region}</small>
                    <strong>{highest === 0 ? "Tu primer duelo" : highest >= data.campaign.levels.length ? "Festival restaurado" : `Nivel ${data.campaign.levels.find(level => level.id === data.campaign.current_level)?.number} de ${data.campaign.levels.length}`}</strong>
                    <span>{highest === 0 ? "Nube te espera en el nivel 1" : `${highest} ${highest === 1 ? "nivel ganado" : "niveles ganados"}`}</span>
                    <button type="button" className="map-level-list-button" onClick={() => setModal("levels")}>Elegir nivel</button>
                  </div>
                  <div className="map-hud-actions">
                    {companion && <button className="map-companion" aria-label="Abrir guardarropa del Axolotito" onClick={() => setEditingAxo(companion.id)}><AxolotitoSprite recipe={companionRecipe(companion)} /><span>Guardarropa</span></button>}
                    <button className="map-book" onClick={() => setModal("book")} aria-label="Abrir Libro de viaje"><span aria-hidden="true">☰</span><span>Libro</span></button>
                  </div>
                </div>
                {!!data.discoveries?.length && <details className="map-discoveries"><summary>Premios por descubrir · {data.discoveries.length}</summary>
                  {data.discoveries.map(reward => <button key={reward.discovery_key} onClick={() => discover(reward)}>{reward.icon} {reward.title}</button>)}
                </details>}
                <section className="journey-map" aria-label="Mapa de campaña, desliza verticalmente">
                  <MapHorizon />
                  {[...campaignRegions].reverse().map((region) => {
                    const regionIndex = campaignRegions.indexOf(region);
                    const regionLevels = data.campaign.levels.filter(
                      (level) => level.region === region,
                    );
                    return (
                      <section
                        className={`journey-region modular-region region-${regionIndex} ${regionLevels.every(level => level.completed) ? "restored" : ""}`}
                        key={region}
                      >
                        <header><small>REGIÓN {regionIndex + 1}</small><h2>{region}</h2></header>
                        <div className="journey-path" style={{ height: regionLevels.length * 140 + 120 }}>
                          <MapScenery region={regionIndex} count={regionLevels.length} restored={regionLevels.every(level => level.completed)} />
                          {[...regionLevels].reverse().map((level, index) => (
                            <div
                              className="journey-stop"
                              style={{ top: 123 + index * 140, left: `${mapNodeX(index)}%` }}
                              key={level.id}
                            >
                              <button
                                ref={
                                  level.id === data.campaign.current_level
                                    ? currentNode
                                    : undefined
                                }
                                className={`journey-node ${level.locked ? "locked" : level.completed ? "done" : "open"} ${level.id === data.campaign.current_level ? "current" : ""} ${level.id === lastWon && lastWon > 0 ? "last-won" : ""} ${level.boss ? "boss" : ""}`}
                                aria-current={
                                  level.id === data.campaign.current_level
                                    ? "step"
                                    : undefined
                                }
                                disabled={level.locked}
                                aria-label={`Nivel ${level.number}: ${level.title}, ${level.locked ? "no disponible" : level.id === lastWon && lastWon > 0 ? "último nivel ganado" : level.completed ? "ganado" : "disponible para jugar"}`}
                                onClick={() => {
                                  if (!level.locked) selectLevel(level);
                                }}
                              >
                                {level.locked
                                  ? "🔒"
                                  : level.boss
                                    ? "♛"
                                    : level.number}
                                {level.completed && <small aria-hidden="true">{level.best_stars ? "★".repeat(level.best_stars) : "✓"}</small>}
                              </button>
                              <strong className="map-level-title">{level.title}</strong>
                              {level.id === data.campaign.current_level && <>
                                <div className="map-stop-guardian">
                                  <GuardianPortrait opponent={episodeForLevel(level).guardian} />
                                  <small>{episodeForLevel(level).guardian.name}</small>
                                </div>
                                {companion && <div className="map-stop-companion">
                                  <AxolotitoSprite recipe={companionRecipe(companion)} label={companion.name} />
                                  <small>{companion.name}</small>
                                </div>}
                              </>}
                            </div>
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </section>
                <button className="map-continue" onClick={() => selectLevel(data.campaign.levels.find(level => level.id === data.campaign.current_level) ?? null)}>
                  <span aria-hidden="true">▶</span><strong>{highest >= data.campaign.levels.length ? "Repetir el Gran Gritón" : `Jugar nivel ${data.campaign.levels.find(level => level.id === data.campaign.current_level)?.number}`}</strong>
                </button>
              </section>
            )}
            {tab === "Equipo" && (
              <CampaignTeam data={data} companion={companion}
                onSelect={id => {
                  setAxo(id);
                  if (favoriteSetup) {
                    const updated = { ...favoriteSetup, axolotitoId: id };
                    setFavoriteSetup(updated);
                    localStorage.setItem("axolotto-campaign-favorite", JSON.stringify(updated));
                  }
                }}
                onWardrobe={setEditingAxo}
                onWorkshop={() => {
                  setCollectionTab("Tablas");
                  setPackFocus(undefined);
                  setTab("Colección");
                }} />
            )}
            {tab === "Colección" && (
              <CampaignCollection key={packFocus ?? collectionTab} initialTab={collectionTab} focusPack={packFocus} data={data} api={api} refresh={refresh} companion={companion} effects={effects} marker={marker} onMarker={equipMarker}
                onReturnToMap={() => { setPackFocus(undefined); setTab("Mapa"); }} />
            )}
            {onlineEnabled && tab === "Online" && <FamilyTable embedded />}
            {tab === "Hoy" && (<>
              {data.leaderboard_enabled && <div className="journey-section campaign-ranking-entry">
                <button type="button" onClick={() => setModal("leaderboard")}>Ver ranking de campaña</button>
              </div>}
              <CampaignToday
                api={api}
                onPlay={() => {
                  setTab("Mapa");
                }}
                onDaily={() => {
                  unlockCampaignEffects();
                  void run(async () =>
                    setGame(
                      await api<LiveSession>("/campaign/sessions", "POST", {
                        request_id: crypto.randomUUID(),
                        controller_id: controller,
                        mode: "daily",
                        pace_mode: pace,
                      }),
                    ),
                  );
                }}
              />
            </>)}
          </>
        )}
      </div>
      {!game && data.profile.profile_complete && step === "complete" && (
        <nav className="journey-nav" aria-label="Navegación principal">
          {[
            { label: "Mapa", icon: "⌘" },
            ...(onlineEnabled ? [{ label: "Online", icon: "◎" }] : []),
            { label: "Equipo", icon: "✿" },
            { label: "Colección", icon: "▦" },
            { label: "Hoy", icon: "☀" },
          ].map(({ label, icon }) => (
            <button
              key={label}
              aria-current={tab === label ? "page" : undefined}
              onClick={() => setTab(label)}
            >
              <span aria-hidden="true">{icon}</span>
              {label}
            </button>
          ))}
        </nav>
      )}
      {selected && (
        <Dialog
          title={`Nivel ${selected.number} · ${selected.title}`}
          onClose={() => setSelected(null)}
        >
          {selected.locked ? (
            <>
              <p>Completa el nivel {selected.number - 1} para abrir este camino.</p>
              <button
                className="primary"
                onClick={() =>
                  selectLevel(
                    data.campaign.levels.find(
                      (level) => level.id === data.campaign.current_level,
                    ) ?? null,
                  )
                }
              >
                Ir al nivel pendiente
              </button>
            </>
          ) : (
            <>
              {!advancedSetup && <div className="duel-plan">
                <div className="duel-goal">
                  <strong>{selected.phases.length > 1 ? "Completa las figuras en orden" : "Completa esta figura"}</strong>
                  <div>{selected.phases.map((pattern, i) => (
                    <Pattern key={i} name={pattern} />
                  ))}</div>
                  <p>Marca en tu tabla las cartas que se cantan. Cuando completes la última figura, toca ¡Buenas!</p>
                </div>
                <details className="duel-story">
                  <summary>Historia del nivel</summary>
                  <StoryCard episode={episodeForLevel(selected)} levelId={selected.id} />
                </details>
                <details className="duel-stars">
                  <summary>
                    <b aria-hidden="true">{"★".repeat(selected.best_stars ?? 0)}{"☆".repeat(3 - (selected.best_stars ?? 0))}</b>
                    {selected.best_stars ?? 0}/3 · Cómo ganar estrellas
                  </summary>
                  <div>★ Gana la partida.</div>
                  <div>+1 si pulsas ¡Buenas! al completar la figura o en el siguiente canto.</div>
                  <div>+1 si ganas sin errores ni automarcado.</div>
                </details>
                <details className="duel-loot">
                  <summary>{selected.completed ? "Premio recibido" : "Premio de primera victoria"}</summary>
                  <div>{[
                    "+100 de experiencia",
                    selected.pack_positions?.length ? `${selected.pack_positions.length} ${selected.pack_positions.length === 1 ? "sobre" : "sobres"}` : null,
                    [3, 6, 9].includes(selected.id) ? "+1 espacio de tabla" : null,
                    new Map([
                      [3, "Flor del Manantial"], [6, "Pañuelo de Los Canales y Luna"],
                      [9, "Broche del Jardín Nocturno"], [30, "Collar de jade"],
                      [12, "Corona lunar"],
                    ]).get(selected.id),
                  ].filter(Boolean).join(" · ")}</div>
                </details>
              </div>}
              <button type="button" className="duel-config" aria-expanded={advancedSetup} onClick={() => setAdvancedSetup(!advancedSetup)}>
                {advancedSetup ? "Volver al nivel" : <>
                  <span><strong>Tu equipo</strong>
                    <small>Ajolotito · {data.axolotitos.find(item => item.id === axo)?.name ?? "Elige uno"}</small>
                    <small>{boards.length === 1 ? "Tabla" : "Tablas"} · {data.boards.filter(board => boards.includes(board.id)).map(board => board.name).join(", ") || "Elige una"}</small>
                    <small>Ayuda · {aids.length ? aids.map(aid => AIDS[aid]?.name ?? aid).join(", ") : "Sin ayuda"}</small>
                  </span>
                  <b>Cambiar equipo</b>
                </>}
              </button>
              {advancedSetup && <div className="advanced-loadout">
                {selected.color_rule && <div className={`level-color-rule family-${selected.color_rule.family}`}><span aria-hidden="true">{selected.color_rule.family === "red" ? "☀" : selected.color_rule.family === "yellow" ? "★" : selected.color_rule.family === "green" ? "❧" : selected.color_rule.family === "blue" ? "●" : "☾"}</span><p><strong>Oportunidad de familia</strong><br />{selected.color_rule.description}</p></div>}
                <label>Ajolotito<select value={axo} onChange={(event) => setAxo(Number(event.target.value))}>{data.axolotitos.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
                <fieldset>
                  <legend>{data.campaign.player_board_slots === 1 ? "Elige una tabla" : `Elige hasta ${data.campaign.player_board_slots} tablas`}</legend>
                  {data.boards.map(board => (
                    <label className="check loadout-choice" key={board.id}>
                      <input type={data.campaign.player_board_slots === 1 ? "radio" : "checkbox"} name="level-board"
                        checked={boards.includes(board.id)}
                        disabled={data.campaign.player_board_slots > 1 && !boards.includes(board.id) && boards.length >= data.campaign.player_board_slots}
                        onChange={event => setBoards(data.campaign.player_board_slots === 1
                          ? [board.id]
                          : event.target.checked ? [...boards, board.id] : boards.filter(id => id !== board.id))} />
                      <strong>{board.name}</strong>
                    </label>
                  ))}
                  {boards.length === 0 && <p role="status">Elige al menos una tabla para jugar.</p>}
                </fieldset>
                <fieldset>
                  <legend>Elige una ayuda</legend>
                  <label className="check loadout-choice">
                    <input type="radio" name="level-aid" checked={!aids.length} onChange={() => setAids([])} />
                    Sin ayuda
                  </label>
                  {(selected.available_powerups ?? data.campaign.unlocked_powerups ?? []).map(aid => (
                    <label className="check loadout-choice" key={aid}>
                      <input type="radio" name="level-aid" checked={aids.includes(aid)} onChange={() => setAids([aid])} />
                      <span>
                        <strong>{AIDS[aid]?.name ?? aid}{aid === "radar" && selected.enemy_tables >= 3 ? " · Recomendada" : ""}</strong>
                        <small>{AIDS[aid]?.description}</small>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <div className="pace-picker"><label>Ritmo de los cantos <select value={pace} onChange={event => persistSettings({voice,effects,contrast,large,reduced,pace:event.target.value as PaceMode})}><option value="normal">Normal</option><option value="comfortable">Cómodo (más tiempo para marcar)</option><option value="dynamic">Dinámico (menos turnos sin coincidencias)</option></select></label></div>
                {selected.adaptive_message && <label className="check comeback-assist"><input type="checkbox" checked={assist} onChange={(event) => setAssist(event.target.checked)}/><span><strong>Apoyo de revancha</strong><small>{selected.adaptive_message}</small></span></label>}
                <button onClick={saveFavorite} disabled={!boards.length || !axo}>Guardar como equipo favorito</button>
              </div>}
              <button
                className="primary quick-play"
                disabled={busy || !boards.length || !axo}
                onClick={() => {
                  if (storyIntro) markIntroSeen(selected);
                  void run(() => startAttempt(selected.id, crypto.randomUUID()));
                }}
              >
                {busy
                  ? "Preparando partida…"
                  : selected.completed
                    ? "Volver a jugar"
                    : "Jugar ahora"}
              </button>

            </>
          )}
        </Dialog>
      )}
      {modal && (
        <Dialog
          title={
            modal === "levels" ? "Elige un nivel" : modal === "leaderboard" ? "Ranking de campaña" : modal === "settings"
              ? "A tu manera"
              : modal === "book"
                ? "El Gran Libro de los Cantos"
                : modal === "help"
                  ? "Cómo jugar"
                  : modal === "support"
                    ? "Cuéntanos qué pasó"
                    : modal === "reset-progress" ? "Reiniciar mi campaña" : "Tu perfil"
          }
          onClose={() => { if (!busy || modal !== "reset-progress") setModal(""); }}
        >
          {modal === "levels" ? (
            <div className="campaign-level-list">
              {data.campaign.levels.filter(level => !level.locked).map(level => (
                <button type="button" key={level.id} onClick={() => {
                  setModal("");
                  selectLevel(level);
                }}>
                  <strong>Nivel {level.number} · {level.title}</strong>
                  {level.id === data.campaign.current_level && <span>Nivel actual</span>}
                </button>
              ))}
              <p>Gana el nivel actual para abrir el siguiente.</p>
            </div>
          ) : modal === "leaderboard" && data.leaderboard_enabled ? (
            <CampaignLeaderboard api={api} />
          ) : modal === "book" ? (
            <JourneyBook levels={data.campaign.levels} />
          ) : modal === "reset-progress" ? (
            <form onSubmit={event => {
              event.preventDefault();
              const confirmation = new FormData(event.currentTarget).get("confirmation");
              void run(async () => {
                await api("/campaign-journey/reset-progress", "POST", { confirmation });
                window.location.assign("/play/campaign");
              });
            }}>
              <p>Volverás al huevo con 0 monedas. Se borrarán tu Axolotito, niveles, tablas, sobres, cartas y accesorios de campaña. Conservarás tu cuenta.</p>
              <label>Escribe REINICIAR para confirmar
                <input name="confirmation" autoComplete="off" required pattern="REINICIAR" disabled={busy} />
              </label>
              {error && <p role="alert" className="journey-error">{error}</p>}
              <button type="submit" className="campaign-reset-button" disabled={busy}>{busy ? "Reiniciando…" : "Borrar progreso y empezar de nuevo"}</button>
              <button type="button" disabled={busy} onClick={() => { setError(""); setModal("settings"); }}>Cancelar</button>
            </form>
          ) : modal === "settings" ? (
            <>
              <CardVoiceSelect disabled={!voice} />
              {(
                [
                  ["voice", "Voz de las cartas", voice],
                  ["effects", "Efectos de duelo", effects],
                  ["contrast", "Alto contraste", contrast],
                  ["large", "Texto grande", large],
                  ["reduced", "Movimiento reducido", reduced],
                ] as const
              ).map(([key, label, value]) => (
                <label className="check" key={key}>
                  <input
                    type="checkbox"
                    checked={value}
                    onChange={(event) =>
                      persistSettings({
                        voice,
                        effects,
                        contrast,
                        large,
                        reduced,
                        pace,
                        [key]: event.target.checked,
                      })
                    }
                  />
                  {label}
                </label>
              ))}
              <label className="check">
                <input
                  type="checkbox"
                  checked={pace === "comfortable"}
                  onChange={(event) =>
                    persistSettings({
                      voice,
                      effects,
                      contrast,
                      large,
                      reduced,
                      pace: event.target.checked ? "comfortable" : "normal",
                    })
                  }
                />
                <span>
                  <strong>Ritmo cómodo</strong>
                  <small>Añade 1.25 segundos sin limitar tus estrellas.</small>
                </span>
              </label>
              <div className="campaign-reset-panel">
                <button type="button" className="campaign-reset-button" onClick={() => { setError(""); setModal("reset-progress"); }}>
                  Reiniciar mi campaña
                </button>
              </div>
            </>
          ) : modal === "help" ? (
            <>
              <p>
                Marca cualquier carta que ya haya sido cantada. No necesitas
                marcar solo la última. Completa la figura en una sola tabla.
                En la última fase, pulsa ¡Buenas! para confirmar tu victoria.
              </p>
              <p>
                Flechas y gestos cambian de tabla. Pausar detiene también al
                rival. El automarcado limita a dos estrellas, pero nunca borra
                un récord anterior.
              </p>
              <div className="journey-patterns">
                {[
                  "line",
                  "cuadrito",
                  "esquinas",
                  "pocito",
                  "cruz",
                  "l_shape",
                  "z_shape",
                  "cruz_diagonal",
                  "full_board",
                ].map((name) => (
                  <Pattern key={name} name={name} />
                ))}
              </div>
            </>
          ) : modal === "support" ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void run(async () => {
                  await api("/campaign-journey/support", "POST", {
                    category: form.get("category"),
                    message: form.get("message"),
                    session_id: game?.id,
                  });
                  setModal("");
                });
              }}
            >
              <label>
                Problema
                <select name="category">
                  <option value="partida">Partida</option>
                  <option value="cuenta">Cuenta</option>
                  <option value="accesibilidad">Accesibilidad</option>
                  <option value="otro">Otro</option>
                </select>
              </label>
              <label>
                Descripción
                <textarea
                  name="message"
                  required
                  minLength={10}
                  maxLength={2000}
                />
              </label>
              <button className="primary" disabled={busy}>
                Enviar reporte
              </button>
            </form>
          ) : (
            <>
              <p>
                {data.profile.nickname} · {highest} niveles completados
              </p>
              <CampaignAccount />
              <button type="button" className="campaign-reset-button" onClick={() => { setError(""); setModal("reset-progress"); }}>
                Reiniciar progreso
              </button>
              <button onClick={() => setModal("settings")}>
                Ajustes de accesibilidad y sonido
              </button>
              <button onClick={() => setModal("help")}>
                Patrones y reglas
              </button>
              <button onClick={() => setModal("support")}>
                Reportar un problema
              </button>
              <p>
                <a href="/terms">Términos</a> ·{" "}
                <a href="/privacy">Privacidad</a>
              </p>
              <button onClick={() => void auth.logout()}>Cerrar sesión</button>
            </>
          )}
        </Dialog>
      )}
    </main>
  );
}
