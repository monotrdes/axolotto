// ═══════════════════════════════════════════════════════
// TYPES — Santuario
// ═══════════════════════════════════════════════════════
export type SpotType = 'egg' | 'axo' | 'empty' | 'bed';
export type SpotSlot = { type: SpotType; data: any };
export type SelectedSlot = SpotSlot;

export interface AxoPos {
  left: number; bottom: number; depth: number;
  duration: number; delay: number; driftX: number;
}

export interface CaveItem {
  id: number;
  name: string;
  rarity?: string;
  item_metadata?: Record<string, any>;
}

export interface CaveData {
  axo_id: number;
  cave_items: CaveItem[];
  max_slots: number;
}

export interface InventoryItem {
  id?: number;
  item_id?: number;
  quantity: number;
  name?: string;
  rarity?: string;
  item_type?: string;
  item_metadata?: Record<string, any>;
}

// ── Diorama 3D ──────────────────────────────────────────
/** Estado de la cueva que el diorama necesita (de GET /cave/status). */
export interface CaveStatusData {
  level: number;
  spots: number;
  hasTable: boolean;
  tableSeats: number;
}

/** Payload de GET /cave/decorations que consume el diorama. */
export interface DecorSlotInfo {
  slot_id: string;
  subcategory: string;
}
export interface DecorItemDetail {
  name?: string;
  emoji?: string;
  color?: string | null;
}
export interface DecoracionesData {
  decorations: Record<string, number | null>;
  slots: DecorSlotInfo[];
  items: Record<string, DecorItemDetail>;
}


