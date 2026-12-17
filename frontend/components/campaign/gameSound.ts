const SOUND_BASE = "/campaign-v3/game-sound";

type GameSound = "mark" | "turn" | "win" | "loss" | "button" | "rival-react" | "rival-threat" |
  "rival-chispa" | "rival-nube" | "rival-tacho" | "rival-candelaria" | "rival-copal";

export function playGameSound(kind: GameSound) {
  if (document.hidden) return;
  const sound = new Audio(gameSoundUrl(kind));
  const volumes: Partial<Record<GameSound, number>> = { button: 0.30, mark: 0.56, turn: 0.27, win: 0.74, loss: 0.69 };
  sound.volume = volumes[kind] ?? 0.31;
  void sound.play().catch(() => undefined);
}

export function playButtonSound(target: EventTarget | null) {
  if (!(target instanceof Element) || !target.closest("button:not(:disabled)")) return;
  if (!target.closest(".journey-board-grid, .gg-board, [data-silent-button]")) playGameSound("button");
}

export function playRivalReaction(opponent: string, urgent = false) {
  const reactions: Record<string, GameSound> = {
    nube: "rival-nube", tacho: "rival-tacho", candelaria: "rival-candelaria",
    chispa: "rival-chispa", lola: urgent ? "rival-threat" : "rival-react", copal: "rival-copal",
  };
  playGameSound(reactions[opponent] ?? "rival-chispa");
}

export function gameSoundUrl(name: string) {
  return `${SOUND_BASE}/${name}.mp3?v=dynamic-2`;
}
