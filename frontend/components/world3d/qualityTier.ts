/**
 * Detección de tier de calidad gráfica (plan task-84 §7).
 * 'alta' = 6 capas + shader agua | 'media' = 4 capas sin shader | 'ligera' = 2 capas, 30fps.
 */

export type QualityTier = "alta" | "media" | "ligera";
export type QualitySetting = QualityTier | "auto";

const STORAGE_KEY = "axolotto_world_quality";

export function getQualitySetting(): QualitySetting {
  if (typeof window === "undefined") return "auto";
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === "alta" || stored === "media" || stored === "ligera") return stored;
  return "auto";
}

export function setQualitySetting(setting: QualitySetting): void {
  window.localStorage.setItem(STORAGE_KEY, setting);
}

/** Heurística de hardware. Se puede degradar después midiendo frame-time real. */
export function detectQualityTier(): QualityTier {
  if (typeof window === "undefined") return "media";

  const override = getQualitySetting();
  if (override !== "auto") return override;

  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    return "ligera";
  }

  const nav = navigator as Navigator & { deviceMemory?: number };

  // Safari/iOS does not expose deviceMemory — treat as lite tier on touch devices
  // (maxTouchPoints > 0 covers iPhone/iPad and Mac trackpad; Chrome Android exposes
  //  deviceMemory so it only reaches here if deviceMemory is truly undefined)
  if (nav.deviceMemory === undefined && navigator.maxTouchPoints > 0) {
    return "ligera";
  }

  const memory = nav.deviceMemory ?? 4; // non-touch desktop without deviceMemory → assume mid
  const cores = navigator.hardwareConcurrency ?? 4;

  if (memory >= 6 && cores >= 6) return "alta";
  if (memory >= 3 && cores >= 4) return "media";
  return "ligera";
}

/** Returns true when the detected (or overridden) tier is "ligera". */
export function isLiteTier(): boolean {
  return detectQualityTier() === "ligera";
}

/** Degradación automática por frame-time (F7).
 *
 * El motor llama `recordFrameMs(ms)` en cada frame durante los primeros 10 s.
 * Si ≥8 frames consecutivos superan 40 ms en tier media/alta, llama `applyQuality`
 * un nivel abajo — una sola vez por sesión (sessionStorage).
 */
const SESSION_DEGRADED_KEY = "axolotto_quality_degraded";

type DegradeCallback = (tier: QualityTier) => void;

const _state = {
  consecutive: 0,
  done: false,
  elapsed: 0,
  cb: null as DegradeCallback | null,
};

export function initAutoDegradation(currentTier: QualityTier, cb: DegradeCallback): void {
  if (typeof window === "undefined") return;
  if (window.sessionStorage.getItem(SESSION_DEGRADED_KEY)) return; // already degraded this session
  if (currentTier === "ligera") return; // already at lowest
  _state.done = false;
  _state.consecutive = 0;
  _state.elapsed = 0;
  _state.cb = cb;
}

export function recordFrameMs(ms: number, currentTier: QualityTier): void {
  if (_state.done) return;
  _state.elapsed += ms;
  if (_state.elapsed > 10_000) { _state.done = true; return; } // first 10 s only

  if (ms > 40) {
    _state.consecutive++;
    if (_state.consecutive >= 8 && _state.cb) {
      const next: QualityTier = currentTier === "alta" ? "media" : "ligera";
      _state.done = true;
      window.sessionStorage.setItem(SESSION_DEGRADED_KEY, "1");
      _state.cb(next);
    }
  } else {
    _state.consecutive = 0;
  }
}

export const TIER_PROFILE: Record<
  QualityTier,
  { maxParallaxLayers: number; particles: boolean; waterShader: boolean; fpsCap: number }
> = {
  alta: { maxParallaxLayers: 6, particles: true, waterShader: true, fpsCap: 60 },
  media: { maxParallaxLayers: 4, particles: true, waterShader: false, fpsCap: 60 },
  ligera: { maxParallaxLayers: 2, particles: false, waterShader: false, fpsCap: 30 },
};
