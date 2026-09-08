// ═══════════════════════════════════════════════════════
// TYPES — Store / Tianguis
// ═══════════════════════════════════════════════════════

export type StoreTab = 'official' | 'market' | 'reciclon';

export type UnboxingPhase = 'pack' | 'opening' | 'reveal' | 'summary';

export type CapsuleTier = 'bronce' | 'plata' | 'oro';

export interface StoreItem {
  id: number;
  name: string;
  description?: string;
  price_axg?: number;
  price_gal?: number;
  item_type: string;
  rarity?: string;
  item_metadata?: Record<string, any>;
  is_active?: boolean;
  total_sold?: number;
  max_supply?: number;
  max_per_user?: number | null;
  user_owned?: number;
  // Nido availability — populated by backend for egg items
  sin_nidos?: boolean;
  max_nidos?: number;
  nidos_libres?: number;
  total_huevos?: number;
  // Loot-box odds (Play Store compliance) — populated by backend for booster items
  drop_odds?: Array<{ rarity: string; label_es: string; percent: number }>;
  pity_floor?: boolean;
  guarantee_es?: string;
}

export interface CardItem {
  id: number;
  name: string;
  dynamic_rarity?: string;
  is_shiny?: boolean;
  item_metadata?: Record<string, any>;
  [key: string]: any;
}

export interface PackTheme {
  accentColor: string;
  gradient: string;
  borderColor: string;
  glowColor: string;
  packLabel: string;
  cardBackGradient: string;
  cardBackBorder: string;
  cardBackSymbol: string;
  modalBorder: string;
  modalGlow: string;
  titleText: string;
}

export interface CapsuleResult {
  tier?: string;
  outcome_type?: string;
  item?: StoreItem;
  gal_rewarded?: number;
  results?: CapsuleResult[];
  [key: string]: any;
}

export interface StoreProps {
  userId: string;
  balances: any;
  token: string | null;
  cambiarTab: (tab: any) => void;
  recargarSaldos: () => void;
  /** Mundo papel picado: sección a abrir al tocar un puesto del Tianguis. */
  initialSection?: StoreTab;
  /** Nonce para re-disparar initialSection aunque sea la misma sección. */
  sectionNonce?: number;
  /** Drawer a abrir directamente desde un hotspot 3D (buy-booster / buy-egg). */
  initialDrawer?: 'sobres' | 'webitos';
  /** Nonce para re-disparar initialDrawer aunque sea el mismo drawer. */
  drawerNonce?: number;
  [key: string]: any;
}

export interface AdoptionParticle {
  id: number;
  content: string;
  color: string;
  size: number;
  left: number;
  delay: number;
  duration: number;
  drift: number;
  rot: number;
}
