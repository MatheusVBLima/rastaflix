export type ParticleDensity = "normal" | "low";

export interface AccessibilitySettings {
  showDamageNumbers: boolean;
  reduceFlash: boolean;
  reduceShake: boolean;
  highContrastTelegraphs: boolean;
  particleDensity: ParticleDensity;
}

export const ACCESSIBILITY_STORAGE_KEY = "rastaflix_ovelhera_a11y_v1";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function defaultAccessibilitySettings(): AccessibilitySettings {
  const reduced = prefersReducedMotion();
  return {
    showDamageNumbers: true,
    reduceFlash: reduced,
    reduceShake: reduced,
    highContrastTelegraphs: false,
    particleDensity: "normal",
  };
}

export function sanitizeAccessibilitySettings(
  raw: Partial<AccessibilitySettings> | null | undefined
): AccessibilitySettings {
  const defaults = defaultAccessibilitySettings();
  if (!raw || typeof raw !== "object") return defaults;
  return {
    showDamageNumbers: typeof raw.showDamageNumbers === "boolean" ? raw.showDamageNumbers : defaults.showDamageNumbers,
    reduceFlash: typeof raw.reduceFlash === "boolean" ? raw.reduceFlash : defaults.reduceFlash,
    reduceShake: typeof raw.reduceShake === "boolean" ? raw.reduceShake : defaults.reduceShake,
    highContrastTelegraphs:
      typeof raw.highContrastTelegraphs === "boolean" ? raw.highContrastTelegraphs : defaults.highContrastTelegraphs,
    particleDensity: raw.particleDensity === "low" || raw.particleDensity === "normal"
      ? raw.particleDensity
      : defaults.particleDensity,
  };
}

export function loadAccessibilitySettings(): AccessibilitySettings {
  const defaults = defaultAccessibilitySettings();
  if (typeof window === "undefined") return defaults;
  try {
    const stored = window.localStorage.getItem(ACCESSIBILITY_STORAGE_KEY);
    if (!stored) return defaults;
    const parsed = JSON.parse(stored) as Partial<AccessibilitySettings>;
    return sanitizeAccessibilitySettings(parsed);
  } catch {
    return defaults;
  }
}

export function saveAccessibilitySettings(settings: AccessibilitySettings): void {
  if (typeof window === "undefined") return;
  try {
    const clean = sanitizeAccessibilitySettings(settings);
    window.localStorage.setItem(ACCESSIBILITY_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}
