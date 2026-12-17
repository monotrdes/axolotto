"use client";

import "./campaign-match.css";
import { playPregon, stopPregon } from "./pregones";
import { matchMusic, useDuelMusic } from "./useDuelMusic";
import { playGameSound, playRivalReaction } from "./gameSound";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AIDS,
  type Api,
  type Board,
  type Card,
  type LiveSession,
  type RivalDetail,
} from "./types";
import {
  BoardGrid,
  CardArt,
  Dialog,
  MarkerToken,
  Pattern,
  remainingForPattern,
  PATTERN_ROUTES,
} from "./CampaignPrimitives";
import AxolotitoSprite from "./AxolotitoSprite";
import { companionRecipe } from "./AxolotitoEditor";
import type { Axo } from "./types";
import { GuardianPortrait, RivalMiniBoard, StoryCard } from "./CampaignStory";
import { episodeForLevel } from "./story";

const LEADER_COPY = {
  player: "Tú llevas ventaja",
  enemy: "El rival amenaza",
  tie: "Van parejos",
} as const;

export default function CampaignMatch({
  initial,
  companion,
  api,
  controller,
  cards,
  onExit,
  onRematch,
  onNextLevel,
  onDiscover,
  newlyUnlockedMarker: pendingMarker,
  onEquipMarker,
  voice,
  effects,
  initialAudioContext,
  marker,
}: {
  initial: LiveSession;
  companion?: Axo;
  api: Api;
  controller: string;
  cards: Card[];
  onExit: () => void;
  onDiscover?: (reward: NonNullable<LiveSession["rewards"]>[number]) => void;
  newlyUnlockedMarker?: (typeof import("./CampaignPrimitives").BOARD_MARKERS)[number];
  onEquipMarker?: (marker: import("./CampaignPrimitives").BoardMarker) => void;
  onNextLevel?: () => void;
  onRematch?: (requestId: string) => Promise<void>;
  voice: boolean;
  effects: boolean;
  initialAudioContext?: AudioContext | null;
  marker?: import("./CampaignPrimitives").BoardMarker;
}) {
  const [game, setGame] = useState(initial);
  const [newlyUnlockedMarker] = useState(pendingMarker);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [panel, setPanel] = useState("");
  const [index, setIndex] = useState(0);
  const boardCarousel = useRef<HTMLDivElement>(null);
  const [rivalBoards, setRivalBoards] = useState<Board[] | null>(null);
  const [rivalLoading, setRivalLoading] = useState(false);
  const [rivalError, setRivalError] = useState("");
  const [reaction, setReaction] = useState("");
  const [rewardIndex, setRewardIndex] = useState(0);
  useEffect(() => setRewardIndex(0), [game.id]);
  const rewardCount = game.rewards?.length ?? 0;
  useEffect(() => {
    if (game.result !== "victory" || rewardIndex + 1 >= rewardCount) return;
    const timer = window.setTimeout(() => setRewardIndex(index => index + 1), 3200);
    return () => window.clearTimeout(timer);
  }, [game.id, game.result, rewardCount, rewardIndex]);
  const lock = useRef(false);
  const rematchId = useRef<string | null>(null);
  const sequence = useRef(0);
  const alive = useRef(true);
  const previousLeader = useRef(initial.duel?.leader);
  const reactionCount = useRef(0);
  const audioContext = useRef<AudioContext | null>(initialAudioContext ?? null);
  const previousCard = useRef<number | null>(initial.current_card_id);
  const previousCritical = useRef("");
  const enemyBuenasAnnounced = useRef(false);
  const episode = useMemo(() => episodeForLevel(game.level), [game.level]);
  const nearest = game.result === "defeat"
    ? game.player_boards.flatMap(board => {
        const phase = Math.min(board.phase ?? 0, game.level.phases.length - 1);
        return (PATTERN_ROUTES[game.level.phases[phase]] ?? []).map(route =>
          route.filter(cell => !board.marked_indices?.includes(cell)).map(cell => board.card_ids[cell]));
      }).sort((a, b) => a.length - b.length)[0]
    : undefined;
  const opponent = game.level.id > 0 ? episode.guardian : game.opponent ?? episode.guardian;
  const bestEnemy = game.enemy_boards[0];
  const leader = game.duel?.leader ?? "tie";
  const enemyThreat = game.duel?.enemy;
  const enemyNeededCards = useMemo(() => {
    if (!bestEnemy || !enemyThreat) return [];
    const marked = new Set(bestEnemy.marked_indices ?? []);
    return enemyThreat.target_cells
      .filter((cell) => !marked.has(cell))
      .map(
        (cell) =>
          cards.find((card) => card.id === bestEnemy.card_ids[cell])?.name,
      )
      .filter((name): name is string => Boolean(name));
  }, [bestEnemy, cards, enemyThreat]);
  const playerClose = Boolean(
    game.duel &&
    (game.duel.player.future_calls_needed <= 1 ||
      (game.duel.player.ready_to_mark ?? 0) > 0),
  );
  const enemyClose = Boolean(
    enemyThreat && enemyThreat.future_calls_needed <= 1,
  );
  useDuelMusic(effects && game.status === "active" ? matchMusic(playerClose, enemyClose) : null);
  useEffect(() => {
    if (effects && enemyClose && game.status === "active") playRivalReaction(opponent.id, true);
  }, [effects, enemyClose, game.status, opponent.id]);
  const enemyMood =
    playerClose && leader !== "enemy"
      ? "trailing"
      : enemyClose || leader === "enemy"
        ? "leading"
        : "friendly";
  const opening = game.status === "active" && game.current_card_id === null;
  const daily = game.level.id === 0;
  const canClaim = game.can_control && game.claim_ready &&
    (game.status === "active" || game.status === "enemy_buenas");

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const speak = useCallback(
    (id: number | null, availableSeconds?: number) => {
      if (id === null) return;
      const card = cards.find((card) => card.id === id);
      if (card) playPregon(card.number, availableSeconds);
    },
    [cards],
  );

  useEffect(() => () => stopPregon(), []);
  useEffect(() => {
    if (!voice || game.status === "paused") stopPregon();
  }, [voice, game.status]);

  const unlockAudio = useCallback(() => {
    if (!effects) return;
    audioContext.current ??= new AudioContext();
    if (audioContext.current.state === "suspended")
      void audioContext.current.resume();
  }, [effects]);

  const playCue = useCallback(
    (kind: "call" | "lead" | "danger" | "victory" | "defeat") => {
      if (!effects) return;
      if (kind === "call" || kind === "victory" || kind === "defeat") {
        const sounds = { call: "turn", victory: "win", defeat: "loss" } as const;
        playGameSound(sounds[kind]);
        return;
      }
      try {
        audioContext.current ??= new AudioContext();
        const context = audioContext.current;
        const notes = {
          lead: [523, 659],
          danger: [196, 165],
        }[kind];
        notes.forEach((frequency, index) => {
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          const start = context.currentTime + index * 0.1;
          oscillator.type = kind === "danger" ? "sawtooth" : "sine";
          oscillator.frequency.setValueAtTime(frequency, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(
            kind === "danger" ? 0.055 : 0.075,
            start + 0.015,
          );
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
          oscillator.connect(gain).connect(context.destination);
          oscillator.start(start);
          oscillator.stop(start + 0.18);
        });
      } catch {
        /* Audio is decorative; a browser may require another interaction. */
      }
    },
    [effects],
  );

  useEffect(() => {
    if (
      game.current_card_id !== null &&
      game.current_card_id !== previousCard.current
    ) {
      playCue("call");
      if (effects && !enemyClose && game.turns % 3 === 0) playRivalReaction(opponent.id);
      if (voice) speak(game.current_card_id, game.deadline ? game.deadline - game.server_time : undefined);
      previousCard.current = game.current_card_id;
    }
  }, [effects, enemyClose, game.current_card_id, game.deadline, game.server_time, game.turns, opponent.id, playCue, speak, voice]);

  useEffect(() => {
    const nextLeader = game.duel?.leader;
    if (
      !nextLeader ||
      nextLeader === previousLeader.current ||
      reactionCount.current >= 3
    )
      return;
    previousLeader.current = nextLeader;
    reactionCount.current += 1;
    playCue(nextLeader === "enemy" ? "danger" : "lead");
    if (game.duel?.enemy.future_calls_needed === 0)
      setReaction(`${opponent.name} está listo para cerrar su figura.`);
    else if (game.duel?.player.ready_to_mark)
      setReaction("Tienes una carta cantada lista para marcar.");
    else setReaction(LEADER_COPY[nextLeader]);
  }, [game.duel, opponent.name, playCue]);

  useEffect(() => {
    if (!reaction) return;
    const timer = window.setTimeout(() => setReaction(""), 3500);
    return () => window.clearTimeout(timer);
  }, [reaction]);

  useEffect(() => {
    if (
      reaction === "Tienes una carta cantada lista para marcar." &&
      !(game.duel?.player.ready_to_mark ?? 0)
    ) setReaction("");
  }, [game.duel?.player.ready_to_mark, reaction]);

  useEffect(() => {
    const critical = playerClose ? "player" : enemyClose ? "enemy" : "";
    if (!critical || critical === previousCritical.current) return;
    previousCritical.current = critical;
    playCue(critical === "player" ? "lead" : "danger");
    if (effects && "vibrate" in navigator)
      navigator.vibrate(critical === "enemy" ? [80, 50, 80] : 70);
  }, [effects, enemyClose, playCue, playerClose]);

  useEffect(() => {
    if (game.status !== "finished") return;
    playCue(game.result === "victory" ? "victory" : "defeat");
  }, [game.result, game.status, playCue]);

  useEffect(() => {
    if (game.status !== "enemy_buenas" || enemyBuenasAnnounced.current) return;
    enemyBuenasAnnounced.current = true;
    playCue("danger");
    if (effects && "vibrate" in navigator) navigator.vibrate([100, 45, 140]);
    // Repeat the resolving card so the result never cuts off the decisive call.
    if (voice) speak(game.current_card_id, 2.2);
    const shout = window.setTimeout(() => {
      if (voice) playPregon(56);
    }, 2200);
    return () => window.clearTimeout(shout);
  }, [effects, game.current_card_id, game.status, playCue, speak, voice]);

  useEffect(() => {
    if (game.status === "finished") return;
    let reading = false;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      if (reading || lock.current) return;
      reading = true;
      const ticket = ++sequence.current;
      try {
        const next = await api<LiveSession>(
          `/campaign/sessions/${game.id}?controller_id=${encodeURIComponent(controller)}`,
        );
        if (!cancelled && alive.current && ticket === sequence.current) {
          setGame(next);
          setError("");
        }
      } catch (cause) {
        if (!cancelled && alive.current && ticket === sequence.current)
          setError(
            cause instanceof Error ? cause.message : "Recuperando conexión…",
          );
      } finally {
        reading = false;
      }
    }, game.status === "paused" ? 5000 : 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [api, controller, game.id, game.status]);

  useEffect(() => {
    if (daily || game.status !== "finished" || game.result !== "victory") return;
    void api(
      `/campaign-journey/story-scenes/${episode.id}-victory/seen`,
      "POST",
    ).catch(() => undefined);
  }, [api, daily, episode.id, game.result, game.status]);

  async function rematch() {
    if (!onRematch || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      // Keep the same intent if a request succeeded but its response was lost.
      rematchId.current ??= crypto.randomUUID();
      await onRematch(rematchId.current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo preparar la revancha.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function action(
    actionName: string,
    extra: Record<string, unknown> = {},
  ) {
    if (lock.current) return;
    lock.current = true;
    ++sequence.current;
    setBusy(true);
    setError("");
    try {
      const next = await api<LiveSession>(
        `/campaign/sessions/${game.id}/actions`,
        "POST",
        {
          request_id: crypto.randomUUID(),
          controller_id: controller,
          action: actionName,
          ...extra,
        },
      );
      if (alive.current) {
        if (effects && actionName === "mark" && next.player_boards.some(board =>
          board.id === extra.board_id && board.marked_indices?.includes(Number(extra.cell))
        )) playGameSound("mark");
        setGame(next);
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo confirmar tu acción. Intenta otra vez.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function choose(next: number) {
    const safe = Math.max(0, Math.min(game.player_boards.length - 1, next));
    setIndex(safe);
    const carousel = boardCarousel.current;
    const board = carousel?.children[safe];
    if (!carousel || !board) return;
    const left = board.getBoundingClientRect().left - carousel.getBoundingClientRect().left + carousel.scrollLeft;
    carousel.scrollTo({
      left: safe === game.player_boards.length - 1 ? carousel.scrollWidth - carousel.clientWidth : left,
      behavior: "instant",
    });
  }

  async function inspectRival() {
    setPanel("rival");
    if (rivalBoards) return;
    setRivalLoading(true);
    setRivalError("");
    try {
      const detail = await api<RivalDetail>(
        `/campaign/sessions/${game.id}/rival?controller_id=${encodeURIComponent(controller)}`,
      );
      setRivalBoards(Array.isArray(detail) ? detail : detail.boards);
    } catch (cause) {
      setRivalBoards(game.enemy_boards);
      setRivalError(
        cause instanceof Error
          ? cause.message
          : "Mostramos la última vista disponible.",
      );
    } finally {
      setRivalLoading(false);
    }
  }

  const stopped =
    game.status !== "active" || opening || !game.can_control || busy || !!error;
  const currentCard = cards.find(card => card.id === game.current_card_id);
  const family = game.level.color_rule?.family;
  const color = family && ({red:"roja",green:"verde",blue:"azul",yellow:"amarilla",pink:"rosa",purple:"morada",orange:"naranja"} as Record<string,string>)[family] || family;
  const threatCopy = !enemyThreat?.equally_close_routes
    ? "Sin ruta posible para esta figura"
    : enemyThreat.future_calls_needed === 0
      ? "Su ruta ya está completa"
      : enemyThreat?.future_calls_needed === 1 && enemyNeededCards[0]
        ? `Le falta ${enemyNeededCards[0]}`
        : `${enemyThreat?.future_calls_needed ?? "—"} cartas por cantar`;

  const rewards = game.rewards ?? [];
  const wonPack = rewards.find(item => item.type === "pack");
  const reward = rewards[rewardIndex];
  const activeHint = game.board_power_hint && game.board_power_hint.until > game.server_time
    && game.board_power_hint.phase === game.phase ? game.board_power_hint : null;
  const winningPattern = game.level.phases[game.phase];
  const winningBoard = game.result === "victory" ? game.player_boards.find(board =>
    (PATTERN_ROUTES[winningPattern] ?? []).some(route => route.every(cell => board.marked_indices?.includes(cell))),
  ) : undefined;
  const winningCells = winningBoard && (PATTERN_ROUTES[winningPattern] ?? []).find(route =>
    route.every(cell => winningBoard.marked_indices?.includes(cell)),
  );

  return (
    <section
      className={`journey-match match-table region-theme-${((game.level.kit ?? Math.ceil(game.level.id / 3) * 3) / 3)} leader-${leader} ${playerClose ? "player-close" : ""} ${enemyClose ? "enemy-close" : ""}`}
      onPointerDown={unlockAudio}
    >
      <div className="match-ambient" aria-hidden="true">
        <i /><i /><i /><i />
      </div>
      <header className="journey-match-header">
        {companion && <div className="match-player-avatar">
          <AxolotitoSprite recipe={companionRecipe(companion)} className="match-companion"
            mood={game.claim_ready ? "winning" : enemyClose ? "surprised" : playerClose ? "focused" : "idle"} />
          <small>{companion.name}</small>
        </div>}
        <div>
          <p className="eyebrow">
            {daily ? "Hoy" : `Nivel ${game.level.number ?? game.level.id}`} · canto {game.turns}
          </p>
          <h1>{game.level.title}</h1>
        </div>
        <button
          onClick={() => void action("pause")}
          disabled={stopped}
          aria-label="Pausar partida"
        >
          Ⅱ Pausa
        </button>
      </header>
      {opening && (
        <div className="match-opening" role="status" aria-live="assertive">
          <GuardianPortrait opponent={opponent} mood="focused" size="large" />
          <p>El gritón levanta la primera carta…</p>
          <strong>¡Corre y se va corriendo con…!</strong>
          <span aria-label="Segundos para empezar">
            {Math.max(
              1,
              Math.ceil(
                (game.opening_until ?? game.deadline ?? 0) - game.server_time,
              ),
            )}
          </span>
        </div>
      )}
      {!game.can_control && (
        <section className="journey-panel">
          <h2>Partida abierta en otra pestaña o dispositivo</h2>
          <p>Puedes retomar aquí con tu tabla y las marcas guardadas.</p>
          <button
            className="primary"
            onClick={() => void action("takeover")}
            disabled={busy}
          >
            Continuar aquí
          </button>
          <button onClick={onExit}>Volver al mapa</button>
        </section>
      )}

      <button
        className={`duel-strip leader-${leader}`}
        onClick={() => void inspectRival()}
        aria-label={`${LEADER_COPY[leader]}. Ver las tablas de ${opponent.name}`}
      >
        <GuardianPortrait opponent={opponent} mood={enemyMood} size="small" />
        <span className="duel-identity">
          <strong>{opponent.name}</strong>
          <small>
            {opponent.species} · {opponent.total_boards} tablas
          </small>
        </span>
        <RivalMiniBoard board={bestEnemy} tactical={enemyThreat} />
        <span className="duel-status">
          <strong>{LEADER_COPY[leader]}</strong>
          <small>{threatCopy}</small>
        </span>
        <span aria-hidden="true">›</span>
      </button>
      {game.level.color_rule && (
        <div className={`match-color-rule family-${game.level.color_rule.family} ${game.color_rule_activated ? "activated" : "inactive"}`} role="status">
          <span aria-hidden="true">{game.color_rule_activated ? "✦" : "○"}</span>
          {game.color_rule_activated ? `Familia ${color}: Radar extra activo` : `Familia ${color}: reúne ${game.level.color_rule.threshold} cartas para Radar extra`}
        </div>
      )}
      <div className="journey-stage">
        <div
          key={game.current_card_id ?? "opening"}
          className="journey-current"
        >
          {game.current_card_id ? (
            <CardArt card={currentCard} />
          ) : (
            <strong>Preparando el primer canto…</strong>
          )}
        </div>
        <div>
          <div className="match-called-name" aria-live="polite" aria-atomic="true">
            <span>Carta cantada</span>
            <strong>{currentCard?.name ?? "Por comenzar"}</strong>
          </div>
          <Pattern
            name={
              game.level.phases[
                Math.min(game.phase, game.level.phases.length - 1)
              ]
            }
          />
          <p className="match-next-call" role="timer" aria-label="Segundos hasta el próximo canto">
            {game.status === "active" && game.deadline
              ? `${Math.max(0, Math.ceil(game.deadline - game.server_time))} s`
              : "Cantos detenidos"}
          </p>
          <button disabled={!game.current_card_id} onClick={() => speak(game.current_card_id)}>Oír carta</button>
          <button onClick={() => setPanel("history")}>
            Cartas cantadas
          </button>
        </div>
      </div>
      <div className="match-feedback">
        {canClaim ? (
          <button className="primary match-claim" data-silent-button disabled={busy} onClick={() => {
            if (voice) playPregon(56);
            void action("claim");
          }}>¡Buenas!</button>
        ) : error && game.status !== "finished" ? (
          <p role="alert">{error}</p>
        ) : (
          <p role="status">{game.status === "enemy_buenas" ? `¡Buenas! ${opponent.name} completó su figura.` : game.notice || reaction || "Toca en tu tabla las cartas que ya salieron."}</p>
        )}
      </div>
      <div className="match-table-space">
        <div className={game.player_boards.length > 1 ? "match-board-carousel with-preview" : "match-board-carousel"}
        ref={boardCarousel} tabIndex={0} aria-label="Tablas de la partida"
        onKeyDown={event => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
            event.preventDefault();
            choose(index + (event.key === "ArrowRight" ? 1 : -1));
          }
        }}
        onScroll={event => {
          const carousel = event.currentTarget;
          const viewport = carousel.getBoundingClientRect();
          let visibleMost = 0;
          let active = 0;
          Array.from(carousel.children).forEach((board, position) => {
            const rect = board.getBoundingClientRect();
            const visible = Math.min(rect.right, viewport.right) - Math.max(rect.left, viewport.left);
            if (visible > visibleMost) { active = position; visibleMost = visible; }
          });
          setIndex(active);
        }}>
        {game.player_boards.map((board, boardIndex) => (
          <article
            key={board.id}
            className={boardIndex === index ? "journey-live-board active" : "journey-live-board"}
          >
            <h2>{board.name} · Fase {Math.min((board.phase ?? 0) + 1, game.level.phases.length)}</h2>
            <BoardGrid
              marker={marker}
              board={board}
              cards={cards}
              called={game.drawn_card_ids}
              current={game.current_card_id}
              highlight={(game.highlight_until ?? 0) > game.server_time}
              specialCards={game.board_powers?.filter(power => power.board_id === board.id).map(power => power.card_id)}
              targetCells={
                board.id === activeHint?.board_id ? activeHint.cells : board.id === game.duel?.player.board_id &&
                (playerClose || (game.radar_until ?? 0) > game.server_time)
                  ? game.duel.player.target_cells
                  : []
              }
              disabled={stopped || boardIndex !== index}
              onMark={(cell) =>
                void action("mark", { board_id: board.id, cell })
              }
            />
          </article>
        ))}
      </div>
      </div>
      <div className="match-controls">
      <div className="journey-dots match-board-selector" aria-label="Elegir tabla">
        {game.player_boards.map((board, boardIndex) => (
          <button
            key={board.id}
            aria-pressed={boardIndex === index}
            onClick={() => choose(boardIndex)}
          >
            Tabla {boardIndex + 1} · {board.marked_indices?.length ?? 0} marcas
            {(game.radar_until ?? 0) > game.server_time
              ? ` · faltan ${remainingForPattern(board.marked_indices ?? [], game.level.phases[Math.min(board.phase ?? 0, game.level.phases.length - 1)])}`
              : ""}
          </button>
        ))}
      </div>
      {!!game.board_powers?.length && (
        <details className="journey-aids-drawer">
          <summary>Ayuda de la tabla · {game.board_power_hint ? "Usada" : "1 uso por partida"}</summary>
          <div className="journey-aids" aria-label="Poderes de tus cartas fusionadas">
            {game.board_powers.map(power => {
              const cardName = cards.find(card => card.id === power.card_id)?.name;
              const table = game.player_boards.findIndex(board => board.id === power.board_id);
              const title = power.kind === "figure" ? "Resaltar mi figura" : "Buscar carta cantada";
              const description = power.kind === "figure"
                ? "Ilumina las casillas que faltan para completar tu figura."
                : "Ilumina una carta cantada que todavía puedes marcar.";
              const status = game.board_power_hint ? "Ya usaste la ayuda"
                : !game.drawn_card_ids.includes(power.card_id) ? `Espera el canto de ${cardName ?? "tu carta"}`
                : power.ready ? "Lista para usar" : "Espera una casilla por marcar";
              return <button key={`${power.board_id}:${power.card_id}`}
                disabled={stopped || !power.ready}
                onClick={() => { choose(table); void action("board_power", { board_id: power.board_id, powerup: String(power.card_id) }); }}>
                <strong>{title}</strong>
                <small>{cardName} · Tabla {table + 1} · {description}</small>
                <span>{status}</span>
              </button>;
            })}
          </div>
        </details>
      )}
      {game.available_powerups.length > 0 && (
        <details className="journey-aids-drawer">
          <summary>{companion ? `Ayudas de ${companion.name}` : "Ayudas para jugar"}</summary>
          <div className="journey-aids" aria-label="Ayudas disponibles">
            {game.available_powerups.map((aid) => (
              <button
                key={aid}
                disabled={stopped || !(game.charges[aid] > 0)}
                onClick={() => void action("powerup", { powerup: aid })}
              >
                <strong>{AIDS[aid]?.name ?? aid}</strong>
                <small>{AIDS[aid]?.description}</small>
                <span>{game.charges[aid] ?? 0} disponibles</span>
              </button>
            ))}
          </div>
        </details>
      )}
      </div>

      {game.status === "paused" && game.can_control && (
        <Dialog
          title="Un respiro para los dos"
          onClose={() => void action("resume")}
        >
          <p>El rival también está en pausa. Tu colección está protegida.</p>
          <button
            className="primary"
            disabled={busy}
            onClick={() => void action("resume")}
          >
            Reanudar
          </button>
          <button onClick={() => setPanel("abandon")}>Abandonar intento</button>
        </Dialog>
      )}
      {game.status === "phase" && game.can_control && (
        <Dialog
          title="¡Figura completada!"
          onClose={() => void action("continue")}
        >
          <p>La siguiente meta usa las marcas que ya reuniste.</p>
          <Pattern
            name={
              game.level.phases[
                Math.min(game.phase, game.level.phases.length - 1)
              ]
            }
          />
          <button
            className="primary"
            disabled={busy}
            onClick={() => void action("continue")}
          >
            Continuar
          </button>
        </Dialog>
      )}
      {game.status === "finished" && game.result === "victory" && (
        <section
          className="victory-celebration"
          role="dialog"
          aria-modal="true"
          aria-labelledby="victory-title"
        >
          <div className="victory-confetti" aria-hidden="true">
            {Array.from({ length: 18 }, (_, index) => (
              <i key={index} style={{ backgroundColor: ["#e00066", "#ffbd23", "#22a781", "#367ed4", "#8b54cc", "#f27238"][index % 6] }} />
            ))}
          </div>
          <p className="eyebrow">{daily ? "Reto diario superado" : `Nivel ${game.level.number ?? game.level.id} superado`}</p>
          <h2 id="victory-title">¡Lotería!</h2>
          {winningBoard && winningCells && <div className="victory-proof">
            <div aria-hidden="true">{Array.from({ length: 16 }, (_, cell) => (
              <i key={cell} className={winningCells.includes(cell) ? "matched" : ""} />
            ))}</div>
            <strong>{winningBoard.name}</strong>
            <small>{winningPattern === "cuadrito" ? "Cuadrito · cuatro cartas juntas" : "Figura ganadora"}</small>
          </div>}
          <div className="victory-hero">
            {companion && <AxolotitoSprite recipe={companionRecipe(companion)} className="result-companion" label={companion.name} celebrate={game.result === "victory"} />}
            <GuardianPortrait
              opponent={opponent}
              mood="lost"
              size="large"
            />
            <div>
              <p className="journey-stars victory-stars" aria-label={`${game.stars} de 3 estrellas`}>
                {[0, 1, 2].map(index => (
                  <span key={index} aria-hidden="true" className={index < game.stars ? "earned" : undefined}>
                    {index < game.stars ? "★" : "☆"}
                  </span>
                ))}
              </p>
              <p>{daily ? "¡Completaste la figura de hoy! Mañana habrá otro reto." : episode.victory}</p>
              <small>
                {game.turns} cantos · {game.errors} errores
              </small>
            </div>
          </div>
          {reward ? (
            <div className="victory-rewards" aria-label="Recompensas obtenidas">
              <h3>Recompensa {rewardIndex + 1} de {rewards.length}</h3>
                <article key={rewardIndex} className="reward-reveal" aria-live="polite">
                  <span aria-hidden="true">{{ coins: "🪙", pack: "🎴", cosmetic: "🎀", axo_growth: "✨", board: "▦", board_slot: "⊞", companion: "🐾" }[reward.type] ?? reward.icon}</span>
                  <div>
                    <strong>{reward.title}</strong>
                    <small>{reward.description}</small>
                    {onDiscover && reward.type !== "pack" && <button onClick={() => onDiscover(reward)}>
                      {reward.type === "cosmetic" ? "Probárselo" : "Descubrir"}
                    </button>}
                  </div>
                </article>
              {rewards.length > 1 && rewardIndex === rewards.length - 1 && (
                <details className="victory-reward-summary">
                  <summary>Ver todo lo que ganaste</summary>
                  <ul>{rewards.map((item, index) => <li key={index}>{item.icon} {item.title}</li>)}</ul>
                </details>
              )}
            </div>
          ) : (
            <p className="victory-mastered">
              Tu avance y mejor puntuación quedaron guardados.
            </p>
          )}
          {newlyUnlockedMarker && <div className="victory-new-marker">
            <MarkerToken marker={newlyUnlockedMarker.id} />
            <span>Ficha nueva · {newlyUnlockedMarker.name}</span>
            <button type="button" disabled={marker === newlyUnlockedMarker.id} onClick={() => onEquipMarker?.(newlyUnlockedMarker.id)}>
              {marker === newlyUnlockedMarker.id ? "En uso" : "Equipar"}
            </button>
          </div>}
          {wonPack && onDiscover && <button type="button" className="primary victory-pack-action" onClick={() => onDiscover(wonPack)}>
            Abrir con mi Axolotito
          </button>}
          <button className="primary victory-continue" onClick={onNextLevel ?? onExit}>
            {rewardIndex + 1 < rewards.length ? "Omitir presentación" : daily ? "Volver a Hoy" : onNextLevel ? "Siguiente nivel →" : "Volver al mapa"}
          </button>
          {onNextLevel && <button onClick={onExit}>Volver al mapa</button>}
        </section>
      )}
      {game.status === "finished" && game.result !== "victory" && (
        <Dialog
          title={
            game.result === "abandoned"
              ? "Hasta el próximo intento"
              : "Probemos otra estrategia"
          }
          onClose={() => { if (!busy) onExit(); }}
        >
          <div className="defeat-dramatic">
            <p className="defeat-stamp">EL CANTO SE APAGÓ</p>
          <div className="result-story">
            {companion && <AxolotitoSprite recipe={companionRecipe(companion)} className="result-companion" label={companion.name} mood="sad" />}
            <GuardianPortrait opponent={opponent} mood={game.result === "defeat" ? "won" : "friendly"} />
            <div>
              <p className="journey-stars">
                {"★".repeat(game.stars)}
                {"☆".repeat(3 - game.stars)}
              </p>
              <p>{daily ? "El reto de hoy conserva la misma tabla y el mismo mazo." : episode.defeat}</p>
            </div>
          </div>
          <p>
            {game.turns} cantos · {game.errors} errores
            {game.auto_mark_used ? " · automarcado: máximo 2 estrellas" : ""}
          </p>
          {nearest && (
            <div className="journey-panel">
              <strong>{nearest.length ? "Cartas que faltaron en tu figura más cercana" : "La figura estaba marcada"}</strong>
              {nearest.length ? <ul>{nearest.map(id => <li key={id}>
                {cards.find(card => card.id === id)?.name ?? "Carta"} · {game.drawn_card_ids.includes(id) ? "salió y quedó sin marcar" : "no salió"}
              </li>)}</ul> : <p>Al completar la figura, pulsa ¡Buenas! para confirmar.</p>}
            </div>
          )}
          {error && <p role="alert" className="journey-error">{error}</p>}
          {game.result === "defeat" && onRematch && (
            <button className="primary" disabled={busy} onClick={() => void rematch()}>
              {busy ? "Preparando revancha…" : "Revancha con el mismo equipo"}
            </button>
          )}
          <button disabled={busy} onClick={onExit}>
            {daily ? "Volver a Hoy" : "Volver al mapa"}
          </button>
          </div>
        </Dialog>
      )}
      {panel && !canClaim && game.status !== "finished" && (
        <Dialog
          title={
            panel === "history"
              ? "Cartas cantadas"
              : panel === "rival"
                ? `Las tablas de ${opponent.name}`
                : "¿Salir del intento?"
          }
          onClose={() => setPanel("")}
        >
          {panel === "history" ? (
            <div className="journey-album">
              {game.drawn_card_ids.map((id) => (
                <div key={id}>
                  <CardArt card={cards.find((card) => card.id === id)} />
                </div>
              ))}
            </div>
          ) : panel === "rival" ? (
            <>
              {!daily && <StoryCard episode={episode} />}
              <p className="journey-fine">
                Se muestra lo que el rival ya marcó y la ruta que amenaza; nunca
                el futuro del mazo.
              </p>
              {rivalLoading && <p role="status">Abriendo sus tablas…</p>}
              {rivalError && (
                <p className="journey-notice" role="status">
                  {rivalError}
                </p>
              )}
              <div className="journey-enemies">
                {(rivalBoards ?? game.enemy_boards).map((board, boardIndex) => (
                  <article key={board.id ?? boardIndex}>
                    <h3>
                      Tabla {boardIndex + 1} ·{" "}
                      {board.marked_indices?.length ?? 0} marcas
                    </h3>
                    <p className="rival-needed">
                      Ruta más cercana:{" "}
                      {board.threat?.target_cells
                        .filter(
                          (cell) =>
                            !(board.marked_indices ?? []).includes(cell),
                        )
                        .map(
                          (cell) =>
                            cards.find(
                              (card) => card.id === board.card_ids[cell],
                            )?.name,
                        )
                        .filter(Boolean)
                        .join(", ") || "figura completa"}
                    </p>
                    <BoardGrid
                      board={board}
                      cards={cards}
                      targetCells={
                        board.threat?.target_cells ??
                        (board.id === enemyThreat?.board_id
                          ? enemyThreat.target_cells
                          : [])
                      }
                    />
                  </article>
                ))}
              </div>
            </>
          ) : (
            <>
              <p>
                Este intento terminará. Conservarás tu colección y progreso
                anterior.
              </p>
              <button
                className="primary"
                disabled={busy}
                onClick={() => {
                  setPanel("");
                  void action("abandon");
                }}
              >
                Salir del intento
              </button>
            </>
          )}
        </Dialog>
      )}
    </section>
  );
}
