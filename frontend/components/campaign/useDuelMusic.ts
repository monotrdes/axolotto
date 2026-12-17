import { useEffect, useRef } from "react";
import { gameSoundUrl } from "./gameSound";

type Music = "map" | "game" | "game-lead" | "game-danger" | "game-both";
const LEVEL = 0.15;
const FADE_MS = 550;

export function matchMusic(playerClose: boolean, enemyClose: boolean): Music {
  if (playerClose && enemyClose) return "game-both";
  if (playerClose) return "game-lead";
  if (enemyClose) return "game-danger";
  return "game";
}

export function useDuelMusic(track: Music | null) {
  const active = useRef<HTMLAudioElement | null>(null);
  const fading = useRef<HTMLAudioElement | null>(null);
  const frame = useRef(0);

  useEffect(() => () => {
    cancelAnimationFrame(frame.current);
    active.current?.pause();
    fading.current?.pause();
    active.current = null;
    fading.current = null;
  }, []);

  useEffect(() => {
    cancelAnimationFrame(frame.current);
    fading.current?.pause();
    const previous = active.current;
    fading.current = previous;
    const next = track ? new Audio(gameSoundUrl(track)) : null;
    active.current = next;
    if (next) {
      next.volume = 0;
      next.loop = true;
    }
    const sync = () => {
      if (document.hidden) {
        next?.pause();
        previous?.pause();
      } else if (next?.paused) {
        void next.play().catch(() => undefined);
      }
    };
    sync();
    const initialVolume = previous?.volume ?? 0;
    const started = performance.now();
    const fade = (now: number) => {
      const fraction = Math.min(1, (now - started) / FADE_MS);
      if (next) next.volume = LEVEL * fraction;
      if (previous) previous.volume = initialVolume * (1 - fraction);
      if (fraction < 1) frame.current = requestAnimationFrame(fade);
      else {
        previous?.pause();
        fading.current = null;
      }
    };
    frame.current = requestAnimationFrame(fade);
    document.addEventListener("visibilitychange", sync);
    document.addEventListener("pointerdown", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      document.removeEventListener("pointerdown", sync);
    };
  }, [track]);
}
