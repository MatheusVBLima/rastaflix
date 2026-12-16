import { RULES_VERSION, SAVE_VERSION, type SavedRun } from "./types";

/**
 * Salvamento local da partida em andamento, um por perfil. O visitante tem um
 * espaço próprio ("guest"), separado de qualquer conta.
 */
const STORAGE_PREFIX = "rastaflix_ovelhera_save_v1:";

export const GUEST_PROFILE = "guest";

function keyFor(profile: string): string {
  return `${STORAGE_PREFIX}${profile}`;
}

/** Lê o save do perfil. Saves de outra versão ou corrompidos são apagados. */
export function loadSavedRun(profile: string): SavedRun | null {
  try {
    const raw = localStorage.getItem(keyFor(profile));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedRun> | null;
    if (
      !parsed ||
      parsed.version !== SAVE_VERSION ||
      parsed.rulesVersion !== RULES_VERSION ||
      typeof parsed.runId !== "string" ||
      !parsed.player ||
      !parsed.abandonSummary
    ) {
      localStorage.removeItem(keyFor(profile));
      return null;
    }
    return parsed as SavedRun;
  } catch {
    return null;
  }
}

/** Retorna false se o navegador recusou a gravação (armazenamento cheio ou bloqueado). */
export function storeSavedRun(profile: string, save: SavedRun): boolean {
  try {
    localStorage.setItem(keyFor(profile), JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedRun(profile: string): void {
  try {
    localStorage.removeItem(keyFor(profile));
  } catch {
    /* ignore */
  }
}
