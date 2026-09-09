/**
 * F4 — Reglas puras de pre-partida.
 * Extraídas de PlayMode.tsx / BoardSelectScreen.tsx.
 * Sin dependencias de React ni del backend.
 *
 * ponytail: sin runner de tests; verificado por tsc.
 */

import type { PlayDraft } from "@/state/worldState";

// ── Tablas permitidas por modo ────────────────────────────────────────────────

export function maxBoards(mode: PlayDraft["mode"]): number {
  if (mode === "cpu" || mode === "solo") return 1;
  if (mode === "multi" || mode === "hosted") return 3;
  return 1;
}

export function minBoards(): number {
  return 1;
}

// ── Multiplicadores CPU ───────────────────────────────────────────────────────

export const CPU_MULTIPLIERS = [1, 2, 5, 10] as const;
export type CpuMultiplier = (typeof CPU_MULTIPLIERS)[number];

// ── Costo de sala (FRJ por tabla) ─────────────────────────────────────────────

export const ROOM_COST: Record<"rookie" | "champion", number> = {
  rookie: 10,
  champion: 50,
};

// ── Energía mínima para jugar ─────────────────────────────────────────────────

export const MIN_ENERGY = 10;

// ── Validación de draft completo ──────────────────────────────────────────────

/**
 * Devuelve `null` si el draft es válido para iniciar la partida,
 * o una cadena describiendo el primer requisito que falta.
 */
export function draftReady(draft: PlayDraft): string | null {
  if (!draft.axoId) return "Elige un Axolotito primero";
  if (!draft.mode) return "Elige un modo de juego";
  if (draft.boardIds.length < minBoards()) return "Elige al menos una tablita";
  if (draft.boardIds.length > maxBoards(draft.mode)) return `Máximo ${maxBoards(draft.mode)} tablita(s) para este modo`;
  if (draft.mode === "multi" && !draft.room) return "Elige una sala (Charco o Fosa)";
  if (draft.mode === "solo" && !draft.room) return "Elige una sala";
  if (draft.mode === "hosted" && !draft.hostedRoomId) return "Elige una sala hosteada";
  if (draft.mode === "cpu" && !draft.room) return "Elige una sala (Charco o Fosa)";
  return null;
}
