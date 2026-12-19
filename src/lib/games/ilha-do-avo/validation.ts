import {
  DIFFICULTIES,
  MINIBOSS_TIME_FRACTION,
  OBJECTIVE_HOLD_SECONDS,
  OBJECTIVE_START_SECOND,
  ENEMY_ARCHETYPES,
  EVOLUTIONS,
  EVOLUTION_LIMIT,
  MAP_DEFINITIONS,
  PASSIVE_DEFINITIONS,
  PASSIVE_REQUIRED,
  PASSIVE_LIMIT,
  WEAPON_LIMIT,
  WEAPON_DEFINITIONS,
  minimumXpForLevel,
} from "./content";
import { challengeSeed } from "./challenge";
import {
  MAP_IDS,
  RULES_VERSION,
  type DifficultyId,
  type MapId,
  type PassiveId,
  type RunMode,
  type RunOutcome,
  type WeaponId,
} from "./types";

/**
 * Conferência de coerência de um resultado enviado pelo cliente.
 *
 * O jogo roda no navegador, então o servidor não consegue provar que a partida
 * aconteceu. O que dá para fazer é recusar resultados impossíveis pelas regras:
 * fases fora de ordem, tempo menor que o mínimo para chegar onde chegou, pontos
 * acima do teto para aquele tempo e abates, e builds que o nível não comporta.
 * Os limites são folgados de propósito, para não punir uma partida legítima.
 */
export interface RunResultInput {
  rulesVersion: number;
  difficulty: DifficultyId;
  /** Semana do desafio semanal, ou null em partida livre */
  challengeWeek: string | null;
  seed?: number;
  startWeapon: string;
  mode: RunMode;
  outcome: RunOutcome;
  startMap: MapId;
  reachedMap: MapId;
  score: number;
  kills: number;
  levelReached: number;
  survivalSeconds: number;
  bossesDefeated: number;
  weaponsUsed: string[];
  stats?: {
    hero?: string;
    talent?: string;
    skills?: readonly string[];
    mutators?: readonly string[];
    damageDealt?: { id: string; amount: number }[];
    chestsOpened: number;
    flawlessBosses: number;
    minibossesDefeated: number;
    objectivesCompleted: number;
    elitesDefeated?: number;
    synergiesTriggered?: readonly string[];
  };
  loadout: {
    weapons: { id: string; level: number; evolved: boolean }[];
    passives: { id: string; level: number }[];
  };
}

export type RunFlag =
  | "rules_version"
  | "map_order"
  | "victory_state"
  | "bosses_vs_stages"
  | "time_too_short"
  | "stats_invalid"
  | "kill_rate"
  | "score_ceiling"
  | "loadout_invalid"
  | "loadout_vs_level"
  | "level_vs_xp"
  | "challenge_rules";

const COMMON = Object.values(ENEMY_ARCHETYPES).filter((e) => !e.isBoss);
const MAX_COMMON_SCORE = Math.max(...COMMON.map((e) => e.scoreValue));
const MAX_COMMON_XP = Math.max(...COMMON.map((e) => e.xpValue));

/** Teto de abates por segundo: bem acima do ritmo máximo de surgimento de inimigos (incluindo cercos). */
const MAX_KILLS_PER_SECOND = 22;
/** Minibosses, objetivos e eventos exclusivos de mapa de uma campanha inteira, com folga. */
const SIDE_REWARD_SCORE = 20_000;
/** Folga de pontos e XP extras para inimigos de elite com modificadores. */
const ELITE_BONUS_SCORE = 120;
const ELITE_BONUS_XP = 4;

/** Tempo mínimo para os chefes extras no infinito (escala de 95s até o piso de 55s). */
function minEndlessBossSeconds(extraBosses: number): number {
  let total = 0;
  for (let i = 0; i < extraBosses; i++) {
    total += Math.max(55, 95 - i * 2.5);
  }
  return total;
}

/** Tempo mínimo para o chefe de cada fase percorrida ter surgido. */
function minSecondsFor(startIndex: number, stagesWithBossDefeated: number): number {
  let total = 0;
  for (let i = startIndex; i < startIndex + stagesWithBossDefeated && i < MAP_IDS.length; i++) {
    total += MAP_DEFINITIONS[MAP_IDS[i]!].bossSpawnSecond;
  }
  return total;
}

export function validateRunResult(run: RunResultInput): RunFlag[] {
  const flags = new Set<RunFlag>();
  const startIndex = MAP_IDS.indexOf(run.startMap);
  const reachedIndex = MAP_IDS.indexOf(run.reachedMap);
  const lastIndex = MAP_IDS.length - 1;
  const stagesAdvanced = reachedIndex - startIndex;

  if (run.rulesVersion !== RULES_VERSION) flags.add("rules_version");

  // Desafio semanal: semente da semana, dificuldade normal, começando na primeira fase e sem árvore
  if (
    run.challengeWeek !== null &&
    (run.seed !== challengeSeed(run.challengeWeek) ||
      run.difficulty !== "normal" ||
      startIndex !== 0 ||
      (run.stats?.hero ?? "ovelhera") !== "ovelhera" ||
      (run.stats?.talent ?? "neutro") !== "neutro" ||
      (run.stats?.skills?.length ?? 0) > 0 ||
      (run.stats?.mutators?.length ?? 0) > 0 ||
      run.startWeapon !== "pedra")
  ) {
    flags.add("challenge_rules");
  }

  // Fases: só se avança para frente, e o infinito acontece na última
  if (startIndex < 0 || reachedIndex < 0 || stagesAdvanced < 0) flags.add("map_order");
  if (run.mode === "endless" && reachedIndex !== lastIndex) flags.add("map_order");

  // Vitória: só na campanha, e só na fase final
  if (run.outcome === "victory" && (run.mode !== "campaign" || reachedIndex !== lastIndex)) {
    flags.add("victory_state");
  }

  // Chefes: cada portal exige um chefe derrotado
  const campaignWon = run.mode === "endless" || run.outcome === "victory";
  const minBosses = Math.max(0, stagesAdvanced) + (campaignWon ? 1 : 0);
  if (run.bossesDefeated > run.kills || run.bossesDefeated < minBosses) flags.add("bosses_vs_stages");
  if (run.mode === "campaign" && run.bossesDefeated > minBosses + (campaignWon ? 0 : 1)) {
    flags.add("bosses_vs_stages");
  }

  // Tempo: cada chefe só aparece depois do tempo configurado na sua fase
  const stages = Math.max(1, stagesAdvanced + 1);
  const extraBosses = run.mode === "endless" ? Math.max(0, run.bossesDefeated - stages) : 0;
  const minimumTime =
    minSecondsFor(Math.max(startIndex, 0), Math.max(run.bossesDefeated, minBosses)) +
    minEndlessBossSeconds(extraBosses);
  if (run.survivalSeconds + 1 < minimumTime) {
    flags.add("time_too_short");
  }

  const turboMult = run.stats?.mutators?.includes("horda_turbo") ? 1.25 : 1;
  if (run.kills > run.survivalSeconds * MAX_KILLS_PER_SECOND * DIFFICULTIES[run.difficulty].spawnRate * turboMult + 100) flags.add("kill_rate");

  const chestLimit = MAP_IDS.slice(startIndex, reachedIndex + 1)
    .reduce((sum, id) => sum + MAP_DEFINITIONS[id].landmarks.length, 0);
  const stats = run.stats;
  const elitesDefeated = stats?.elitesDefeated ?? 0;
  if (stats && (stats.flawlessBosses > run.bossesDefeated || stats.minibossesDefeated > stages ||
      stats.objectivesCompleted > stages || stats.chestsOpened > chestLimit ||
      elitesDefeated < 0 || elitesDefeated > run.kills ||
      stats.minibossesDefeated + run.bossesDefeated > run.kills)) flags.add("stats_invalid");
  if (stats) {
    const first = MAP_DEFINITIONS[run.startMap];
    if ((stats.objectivesCompleted && run.survivalSeconds + 1 < OBJECTIVE_START_SECOND + OBJECTIVE_HOLD_SECONDS) ||
        (stats.minibossesDefeated && first && run.survivalSeconds + 1 < first.bossSpawnSecond * MINIBOSS_TIME_FRACTION) ||
        stats.damageDealt?.some(hit => hit.id !== "fechar_live" && !run.loadout.weapons.some(w => w.id === hit.id))) {
      flags.add("stats_invalid");
    }
  }
  const freeLevels = stats ? stats.chestsOpened + stats.objectivesCompleted : chestLimit + stages;

  // Pontos: soma generosa de tudo que pontua
  const maxScore =
    DIFFICULTIES[run.difficulty].scoreMultiplier *
    (SIDE_REWARD_SCORE +
    run.survivalSeconds * 1.8 +
    run.kills * (MAX_COMMON_SCORE + MAX_COMMON_XP * 3 + 25) +
    elitesDefeated * ELITE_BONUS_SCORE +
    run.bossesDefeated * 5300 +
    chestLimit * 150 +
    lastIndex * 500 +
    run.levelReached * 250 +
    500);
  if (run.score > maxScore) flags.add("score_ceiling");

  // Build: ids válidos, níveis dentro do máximo e evoluções com os requisitos
  let upgradesSpent = 0;
  let evolutions = 0;
  const passiveLevels = new Map<string, number>();
  for (const passive of run.loadout.passives) {
    const def = PASSIVE_DEFINITIONS[passive.id as PassiveId];
    if (!Object.hasOwn(PASSIVE_DEFINITIONS, passive.id) || !def || passive.level > def.maxLevel || passiveLevels.has(passive.id)) flags.add("loadout_invalid");
    passiveLevels.set(passive.id, passive.level);
    upgradesSpent += passive.level;
  }
  const seenWeapons = new Set<string>();
  for (const weapon of run.loadout.weapons) {
    const def = WEAPON_DEFINITIONS[weapon.id as WeaponId];
    if (!Object.hasOwn(WEAPON_DEFINITIONS, weapon.id) || !def || weapon.level > def.maxLevel || seenWeapons.has(weapon.id)) {
      flags.add("loadout_invalid");
      continue;
    }
    seenWeapons.add(weapon.id);
    upgradesSpent += weapon.level;
    if (weapon.evolved) {
      evolutions += 1;
      upgradesSpent += 1;
      const requiredPassive = EVOLUTIONS[weapon.id as WeaponId].passive;
      if (weapon.level !== def.maxLevel || (passiveLevels.get(requiredPassive) ?? 0) < PASSIVE_REQUIRED) {
        flags.add("loadout_invalid");
      }
    }
  }
  const effectiveWeaponLimit = run.stats?.mutators?.includes("uma_arma") ? 1 : WEAPON_LIMIT;
  if (run.loadout.weapons.length > effectiveWeaponLimit || run.loadout.passives.length > PASSIVE_LIMIT ||
      evolutions > EVOLUTION_LIMIT) flags.add("loadout_invalid");
  // A arma inicial nunca sai da build
  if (!seenWeapons.has(run.startWeapon) || run.weaponsUsed.length !== run.loadout.weapons.length) {
    flags.add("loadout_invalid");
  }
  // A Pedra nível 1 vem de graça; cada nível ganho rende no máximo uma escolha
  if (upgradesSpent - 1 > run.levelReached - 1) flags.add("loadout_vs_level");

  // Nível: descontados os baús, o XP dos abates precisa pagar os níveis
  const levelsFromXp = Math.max(0, run.levelReached - 1 - freeLevels);
  let xpNeeded = 0;
  for (let level = 1; level <= levelsFromXp; level++) xpNeeded += minimumXpForLevel(level);
  if (
    xpNeeded >
    run.kills * MAX_COMMON_XP +
      elitesDefeated * ELITE_BONUS_XP +
      run.bossesDefeated * 6 * 14 +
      stages * 9 * 14 +
      50
  ) {
    flags.add("level_vs_xp");
  }

  return [...flags];
}
