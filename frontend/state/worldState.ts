import type { MochilaTab } from "@/types/inventory";

/**
 * Estado de UI del mundo continuo (plan mundo-continuo §2.1).
 * Reemplaza tabActiva × panelVisible × los booleanos de modal de page.tsx.
 * Invariantes: a lo sumo UN sheet HTML abierto; con partida activa el foco
 * solo acepta la mesa.
 */

export type AreaId = "santuario" | "piramide" | "tianguis";

/** Qué mira la cámara. */
export type Focus =
  | { kind: "area"; area: AreaId }
  | { kind: "spot"; area: AreaId; id: string };

/** F0–F5: paneles HTML viejos que aún viven dentro de un sheet. Se borran fase a fase.
 * F2: "tienda" eliminado — la tienda es diegética en el Tianguis 3D. */
export type LegacyTab =
  | "jugar" | "mochila" | "santuario" | "rankings" | "amigos" | "gashapon" | "gana";

export interface LegacyPayload {
  storeSection?: "official" | "reciclon" | "market";
  storeDrawer?: "sobres" | "webitos";
  mochilaTab?: MochilaTab;
  slot?: { type: "egg" | "axo" | "empty"; id?: number | string } | null;
  visitFriendId?: string | null;
}

export interface Budget { budgetGal: number; lossLimitPct: number; profitLimitPct: number }

export type Sheet =
  | null
  | { kind: "mp-checkout" }
  | { kind: "burn-shipping"; claimId: number }
  | { kind: "board-editor"; boardId?: number }
  | { kind: "budget"; onSubmit: (b: Budget) => void }
  | { kind: "hosting"; seats: number; inviteNickname?: string | null }
  | { kind: "text"; title: string; placeholder?: string; initial?: string;
      inputMode?: "text" | "numeric"; onSubmit: (value: string) => void }
  // F0–F5: modales existentes, ahora excluyentes entre sí
  | { kind: "vip" }
  | { kind: "settings" }
  | { kind: "decor"; slotId: string }
  | { kind: "legacy"; tab: LegacyTab; payload?: LegacyPayload };

export type GameLock =
  | null
  | { kind: "cpu"; axoId: number; boardId: number; room: "rookie" | "champion"; replay: number }
  | { kind: "solo"; axoId: number; roomId: number }
  | { kind: "multi"; axoId: number; roomId: number; playMode: "auto" | "manual" }
  | { kind: "lobby"; axoId: number; roomId: number; isHost: boolean }
  | { kind: "settling"; axoId: number }
  // ponytail: F0–F4, lock que emite PlayMode.onGameSessionChange (CPU/animación)
  | { kind: "session" };

export interface PlayDraft {
  axoId?: number;
  boardIds: number[];
  mode?: "cpu" | "solo" | "multi" | "hosted";
  playMode?: "auto" | "manual";
  room?: "rookie" | "champion";
  hostedRoomId?: number;
  budget?: Budget;
}

export interface WorldState {
  focus: Focus;
  sheet: Sheet;
  game: GameLock;
  draft: PlayDraft;
  /** true tras intentar navegar con partida activa; se apaga solo a los 3 s */
  blocked: boolean;
  /** JUGAR resaltado al salir del tutorial */
  highlightPlay: boolean;
}

export type WorldAction =
  | { type: "FOCUS"; focus: Focus }
  | { type: "OPEN_SHEET"; sheet: NonNullable<Sheet> }
  | { type: "CLOSE_SHEET" }
  | { type: "SET_GAME"; game: GameLock }
  | { type: "DRAFT_SET"; patch: Partial<PlayDraft> }
  | { type: "DRAFT_RESET" }
  | { type: "BLOCKED"; value: boolean }
  | { type: "HIGHLIGHT_PLAY"; value: boolean };

export const initialWorldState: WorldState = {
  focus: { kind: "area", area: "piramide" },
  sheet: null,
  game: null,
  draft: { boardIds: [] },
  blocked: false,
  highlightPlay: false,
};

const isGameSheet = (s: Sheet) => s?.kind === "legacy" && s.tab === "jugar";

export function worldReducer(s: WorldState, a: WorldAction): WorldState {
  switch (a.type) {
    case "FOCUS":
      if (s.game && !(a.focus.kind === "spot" && a.focus.id === "mesa-partida")) {
        return { ...s, blocked: true };
      }
      // Enfocar cierra cualquier sheet (salvo la partida legacy en curso).
      return { ...s, focus: a.focus, sheet: s.game && isGameSheet(s.sheet) ? s.sheet : null };
    case "OPEN_SHEET":
      if (s.game && !isGameSheet(a.sheet) && a.sheet.kind !== "settings") {
        return { ...s, blocked: true };
      }
      return { ...s, sheet: a.sheet }; // reemplaza al abierto: máx. 1
    case "CLOSE_SHEET":
      if (s.game && isGameSheet(s.sheet)) return s;
      return { ...s, sheet: null };
    case "SET_GAME": {
      if (JSON.stringify(a.game) === JSON.stringify(s.game)) return s;
      if (a.game === null) return { ...s, game: null, draft: { boardIds: [] } };
      // ponytail: F0–F4 la partida vive en el panel legacy "jugar"; en F5 será la mesa 3D.
      const sheet: Sheet = isGameSheet(s.sheet) ? s.sheet : { kind: "legacy", tab: "jugar" };
      return { ...s, game: a.game, sheet, highlightPlay: false };
    }
    case "DRAFT_SET":
      return { ...s, draft: { ...s.draft, ...a.patch } };
    case "DRAFT_RESET":
      return { ...s, draft: { boardIds: [] } };
    case "BLOCKED":
      return s.blocked === a.value ? s : { ...s, blocked: a.value };
    case "HIGHLIGHT_PLAY":
      return s.highlightPlay === a.value ? s : { ...s, highlightPlay: a.value };
  }
}
