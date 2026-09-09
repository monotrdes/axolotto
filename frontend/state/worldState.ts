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
  | "santuario" | "rankings" | "amigos" | "gashapon" | "gana";

export interface LegacyPayload {
  storeSection?: "official" | "reciclon" | "market";
  storeDrawer?: "sobres" | "webitos";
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
  | { kind: "settling"; axoId: number };

export interface PlayDraft {
  axoId?: number;
  boardIds: number[];
  mode?: "cpu" | "solo" | "multi" | "hosted";
  playMode?: "auto" | "manual";
  room?: "rookie" | "champion";
  hostedRoomId?: number;
  budget?: Budget;
  multiplier?: number;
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

export function worldReducer(s: WorldState, a: WorldAction): WorldState {
  switch (a.type) {
    case "FOCUS":
      if (s.game && !(a.focus.kind === "spot" && (a.focus.id === "mesa-partida" || a.focus.id === "cenote"))) {
        return { ...s, blocked: true };
      }
      return { ...s, focus: a.focus, sheet: null };
    case "OPEN_SHEET":
      if (s.game && a.sheet.kind !== "settings") {
        return { ...s, blocked: true };
      }
      return { ...s, sheet: a.sheet }; // reemplaza al abierto: máx. 1
    case "CLOSE_SHEET":
      return { ...s, sheet: null };
    case "SET_GAME": {
      if (JSON.stringify(a.game) === JSON.stringify(s.game)) return s;
      if (a.game === null) {
        // Fin de partida → volver al cenote con draft limpio
        return {
          ...s,
          game: null,
          draft: { boardIds: [] },
          focus: { kind: "spot", area: "piramide", id: "cenote" },
          sheet: null,
        };
      }
      // cpu / solo / multi / lobby → cámara a la mesa, sin sheet legacy
      return {
        ...s,
        game: a.game,
        sheet: null,
        highlightPlay: false,
        focus: { kind: "spot", area: "piramide", id: "mesa-partida" },
      };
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
