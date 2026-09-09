/**
 * F5 — Tipos compartidos de partida.
 * OpponentInfo fue movido desde components/ui/OpponentStrip.tsx
 * para desacoplar el tipo del componente DOM.
 */

export interface OpponentInfo {
  axolotito_id?: number;
  axo_name?: string;
  /** 16 lotería numbers for the mini board */
  boardNums: number[];
  /** Marked cell indices */
  matchedIndices: number[];
  /** Threat level 0-4 (cells in best line) */
  threat?: number;
  /** Is a bot (CPU/Auto) or human (Manual) */
  kind?: "bot" | "human";
  /** Highlight if this opponent just won */
  isWinner?: boolean;
}
