import type { SpriteRecipe } from "./AxolotitoSprite";
export type Card = {
  id: number;
  name: string;
  image_url?: string;
  number: number;
  color_family?: "red" | "yellow" | "green" | "blue" | "purple";
  color_label?: string;
  color_hex?: string;
  color_icon?: string;
};
export type Board = {
  id: number;
  name: string;
  card_ids: number[];
  marked_indices?: number[];
  phase?: number;
  threat?: DuelBoard;
};
export type Axo = {
  id: number;
  name: string;
  appearance?: string;
  sprite?: SpriteRecipe | null;
  accessories?: number[];
  stat_effects?: Record<string, number>;
  level?: number;
};
export type PaceMode = "normal" | "comfortable" | "dynamic";
export type Level = {
  number: number;
  kit?: number;
  boss: boolean;
  pack_positions?: number[];
  id: number;
  title: string;
  region: string;
  phases: string[];
  enemy_tables: number;
  quick_turns: number;
  locked: boolean;
  completed: boolean;
  best_stars?: number;
  adaptive_message?: string;
  available_powerups?: string[];
  base_call_interval_seconds?: number;
  opponent_id?: string;
  episode_id?: string;
  color_rule?: { family: "red" | "yellow" | "green" | "blue" | "purple"; threshold: number; bonus: string; description: string };
};
export type Campaign = {
  levels: Level[];
  unlocked_powerups?: string[];
  current_level: number;
  highest_completed_level: number;
  last_won_level?: number | null;
  total_stars: number;
  player_board_slots: number;
  campaign_version?: number;
  rematch_setup?: { axolotito_id?: number; board_ids?: number[]; powerups?: string[]; assist?: boolean; pace_mode?: PaceMode };
  axolotito_id?: number;
};
export type Bootstrap = {
  leaderboard_enabled?: boolean;
  discoveries?: CampaignReward[];
  profile: {
    nickname: string;
    age_band: string;
    profile_complete: boolean;
    onboarding_step: string;
  };
  starter: { axo_id: number; board_id: number; appearance: string };
  axolotitos: Axo[];
  boards: Board[];
  catalog: Card[];
  unlocked_card_ids: number[];
  cosmetics: string[];
  seen_story_scenes?: string[];
  campaign: Campaign;
  campaign_coins: number;
  active_session_id: string | null;
};
export type DuelBoard = {
  board_id: number;
  phase: number;
  marks_needed: number;
  future_calls_needed: number;
  ready_to_mark?: number;
  closest_routes?: number;
  equally_close_routes?: number;
  target_cells: number[];
};
export type DuelState = {
  leader: "player" | "enemy" | "tie";
  player: DuelBoard;
  enemy: DuelBoard;
};
export type Opponent = {
  id: string;
  name: string;
  species: string;
  portrait_key?: string;
  total_boards: number;
};
export type PaceSnapshot = {
  mode: PaceMode;
  base_seconds: number;
  agility_bonus_seconds: number;
  comfort_bonus_seconds: number;
  effective_seconds: number;
};
export type CampaignReward = {
  discovery_key?: string;
  type: "board" | "board_slot" | "axo_growth" | "companion" | "cosmetic" | "pack" | "coins";
  id?: number | string;
  title: string;
  description: string;
  icon: string;
};
export type LiveSession = {
  id: string;
  version?: number;
  campaign_version?: number;
  rematch_setup?: { axolotito_id?: number; board_ids?: number[]; powerups?: string[]; assist?: boolean; pace_mode?: PaceMode };
  axolotito_id?: number;
  status: "active" | "paused" | "phase" | "enemy_buenas" | "finished";
  can_control: boolean;
  highlight_until?: number;
  radar_until?: number;
  level: Level;
  drawn_card_ids: number[];
  current_card_id: number | null;
  turns: number;
  deadline: number | null;
  opening_until?: number | null;
  server_time: number;
  player_boards: Board[];
  enemy_boards: Board[];
  enemy_board_summaries?: Array<{
    id: number;
    name: string;
    marked_count: number;
    phase: number;
  }>;
  phase: number;
  errors: number;
  result: "victory" | "defeat" | "abandoned" | null;
  stars: number;
  available_powerups: string[];
  board_powers?: { board_id: number; card_id: number; kind: "figure" | "called"; ready: boolean }[];
  board_power_hint?: { board_id: number; cells: number[]; phase: number; until: number } | null;
  charges: Record<string, number>;
  stat_effects: {
    interval_seconds: number;
    highlight_seconds: number;
    aid_charges: number;
    luck_saves: number;
  };
  pace?: PaceSnapshot;
  opponent?: Opponent;
  duel?: DuelState;
  notice: string | null;
  auto_mark_used: boolean;
  rewards?: CampaignReward[] | null;
  claim_ready?: boolean;
  resolution_until?: number | null;
  color_rule_activated?: boolean;
  next_level: number;
};
export type RivalDetail = { boards: Board[] } | Board[];
export type Api = <T>(
  path: string,
  method?: string,
  body?: unknown,
) => Promise<T>;
export const PATTERNS: Record<string, string> = {
  line: "Línea",
  cuadrito: "Cuadrito",
  esquinas: "Esquinas",
  pocito: "Pocito",
  cruz: "Cruz",
  l_shape: "L",
  z_shape: "Z",
  cruz_diagonal: "X",
  full_board: "Tabla completa",
};
export const AIDS: Record<string, { name: string; description: string }> = {
  flash: {
    name: "Destello",
    description: "Resalta la carta cantada en todas tus tablas.",
  },
  radar: {
    name: "Radar",
    description: "Encuentra la tabla más cercana a la meta.",
  },
  breath: {
    name: "Respiro",
    description: "Amplía el tiempo del canto actual.",
  },
  protection: {
    name: "Protección",
    description: "Perdona un error para el objetivo de precisión.",
  },
  auto_mark_short: {
    name: "Automarcado breve",
    description: "Marca tres cantos. Máximo dos estrellas.",
  },
  auto_mark: {
    name: "Automarcado",
    description: "Marca toda la partida. Máximo dos estrellas.",
  },
  luck: {
    name: "Salvada",
    description: "Recupera una marca de carta ya cantada.",
  },
};
