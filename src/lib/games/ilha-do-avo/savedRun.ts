import { isMutatorId } from "./mutators";
import { isSkillNodeId } from "./skillTree";
import { DIFFICULTY_IDS, MAP_IDS, RULES_VERSION, SAVE_VERSION, type SavedRun } from "./types";

/**
 * Salvamento local da partida em andamento, um por perfil. O visitante tem um
 * espaço próprio ("guest"), separado de qualquer conta.
 */
const STORAGE_PREFIX = "rastaflix_ovelhera_save_v1:";

export const GUEST_PROFILE = "guest";

function keyFor(profile: string): string {
  return `${STORAGE_PREFIX}${profile}`;
}

type Checkpoint = Pick<SavedRun, "runId" | "phase" | "endlessMode">;
type Result = { run_id: string | null; mode: string; outcome: string | null };

export function isFinishedRun(save: Checkpoint, scores: readonly Result[]): boolean {
  return scores.some((score) => {
    if (score.run_id !== save.runId) return false;
    if (score.mode === "endless") return true;
    if (save.endlessMode || score.mode !== "campaign") return false;
    return !(save.phase === "victory" && score.outcome === "victory");
  });
}

export function newerSave(local: SavedRun | null, cloud: SavedRun | null): SavedRun | null {
  if (!local || !cloud) return local ?? cloud;
  if (local.runId === cloud.runId) {
    if (local.endlessMode !== cloud.endlessMode) return local.endlessMode ? local : cloud;
    if (local.elapsedSeconds !== cloud.elapsedSeconds) return local.elapsedSeconds > cloud.elapsedSeconds ? local : cloud;
  }
  // Escolher uma carta ou atravessar um portal pode não avançar o relógio.
  return cloud.savedAt > local.savedAt ? cloud : local;
}

export function isPlayableSave(value: unknown): value is SavedRun {
  const save = value as SavedRun | null;
  if (
    !save ||
    typeof save !== "object" ||
    save.version !== SAVE_VERSION ||
    save.rulesVersion !== RULES_VERSION ||
    typeof save.runId !== "string" ||
    save.runId.length === 0 ||
    !MAP_IDS.includes(save.mapId) ||
    !MAP_IDS.includes(save.startMapId) ||
    !["paused", "levelup", "victory"].includes(save.phase) ||
    !Number.isFinite(save.elapsedSeconds) ||
    save.elapsedSeconds < 0 ||
    (save.difficulty !== undefined && !DIFFICULTY_IDS.includes(save.difficulty)) ||
    (save.skills !== undefined && (!Array.isArray(save.skills) || !save.skills.every(isSkillNodeId))) ||
    (save.mutators !== undefined && (!Array.isArray(save.mutators) || !save.mutators.every(isMutatorId))) ||
    !save.player ||
    typeof save.player !== "object" ||
    !Number.isFinite(save.player.hp) ||
    !Number.isFinite(save.player.maxHp) ||
    save.player.maxHp <= 0 ||
    !Number.isFinite(save.player.xpToNext) ||
    save.player.xpToNext <= 0 ||
    !Number.isFinite(save.player.level) ||
    save.player.level < 1 ||
    !save.abandonSummary ||
    typeof save.abandonSummary !== "object" ||
    !Number.isFinite(save.abandonSummary.score) ||
    ![
      save.enemies,
      save.pickups,
      save.upgradeChoices,
      save.weapons,
      save.passives,
      save.evolutions,
      save.weaponCooldowns,
    ].every(Array.isArray) ||
    (save.phase === "levelup" && save.upgradeChoices.length === 0) ||
    !save.enemies.every(
      (e) =>
        Boolean(e) &&
        typeof e === "object" &&
        Number.isFinite(e.hp) &&
        Number.isFinite(e.maxHp) &&
        Number.isFinite(e.x) &&
        Number.isFinite(e.z)
    )
  ) {
    return false;
  }
  const c = save.combat;
  return (
    !c ||
    ([c.shots, c.bolts, c.clouds, c.meteors, c.dangers, c.said].every(Array.isArray) &&
      c.shots.every((p) => Array.isArray(p?.hitIds) && (!p.volley || Array.isArray(p.volley.targets))))
  );
}

export function loadSavedRun(profile: string): SavedRun | null {
  try {
    const raw = localStorage.getItem(keyFor(profile));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isPlayableSave(parsed) ? parsed : null;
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
