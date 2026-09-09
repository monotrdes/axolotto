// Types for play page
export type OnboardingPhase =
  | "loading"
  | "intro"
  | "tutorial"
  | "branch"
  | "done";

export interface SyncData {
  is_new_user: boolean;
  tutorial_completed: boolean;
  cave_level: number;
  cave_name: string | null;
}

export interface VipTierConfig {
  emoji: string;
  color: string;
  glow: string;
  label: string;
}
