import { gameSoundUrl } from "./gameSound";

const PREGON_BASE = "/campaign-v3/pregones-mx";
const VOICE_KEY = "axolotto.cardVoice";
export const CARD_VOICES = {
  "pregon-mujer": "Mujer · con pregón",
  "nombre-mujer": "Mujer · solo nombre",
  "pregon-hombre": "Hombre · con pregón",
  "nombre-hombre": "Hombre · solo nombre",
} as const;
export type CardVoice = keyof typeof CARD_VOICES;
let player: HTMLAudioElement | undefined;

export function getCardVoice(): CardVoice {
  try {
    const saved = localStorage.getItem(VOICE_KEY);
    if (saved && Object.hasOwn(CARD_VOICES, saved)) return saved as CardVoice;
  } catch {
    // Storage may be disabled in private browsing.
  }
  return "pregon-mujer";
}

let selectedVoice: CardVoice | undefined;

export function setCardVoice(voice: CardVoice) {
  selectedVoice = voice;
  try {
    localStorage.setItem(VOICE_KEY, voice);
  } catch {
    // The selection still applies to the current page.
  }
}

export function playPregon(number: number, availableSeconds?: number, onFinished?: () => void) {
  if (!Number.isInteger(number) || number < 1 || number > 56) return;
  player ??= new Audio();
  const clip = player;
  const mode = selectedVoice ?? getCardVoice();
  const folder = mode === "pregon-mujer" ? PREGON_BASE : `${PREGON_BASE}/${mode}`;
  const speaker = mode.endsWith("hombre") ? "santiago" : "maria";
  const cue = number === 55 ? "inicio" : number === 56 ? "buenas" : null;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    onFinished?.();
  };
  clip.onended = onFinished ? finish : null;
  clip.onerror = onFinished ? finish : null;
  clip.onloadedmetadata = () => {
    if (availableSeconds && Number.isFinite(clip.duration)) {
      clip.playbackRate = Math.min(2, Math.max(1, clip.duration / Math.max(0.5, availableSeconds - 0.15)));
    }
  };
  clip.playbackRate = 1;
  const version = number === 54 && speaker === "santiago" ? "botarga-2" : "voice-options-1";
  clip.src = cue ? gameSoundUrl(`${cue}-${speaker}`) : `${folder}/${String(number).padStart(2, "0")}.mp3?v=${version}`;
  void player.play().catch(() => {
    if (clip.onended === finish) finish();
  });
}

export function stopPregon() {
  player?.pause();
}

