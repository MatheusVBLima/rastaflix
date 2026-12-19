import type { BossProgress, DifficultyDefinition, EliteModifierId, MapId, WeaponId } from "./types";

// Vida por encontro na mesma partida. Quem inicia um treino em outra
// cidade enfrenta o primeiro patamar, pois ainda está formando a build.
const bossHpByTier = [10000, 19500, 25000, 30000, 35000] as const;
const bossRushHpByTier = [5000, 8500, 11500, 14500, 19000] as const;

export function bossHealth(tier: number, difficulty: DifficultyDefinition) {
  const index = Math.max(0, tier - 1);
  const base = bossHpByTier[Math.min(index, bossHpByTier.length - 1)]!;
  const extra = Math.max(0, tier - bossHpByTier.length);
  // No infinito a vida segue crescendo sem teto: 0,22 por chefe e uma parcela quadrática.
  return Math.round(base * (1 + 0.22 * extra + 0.03 * extra * extra) * difficulty.enemyHp);
}

// ---------------------------------------------------------------------------
// Modo infinito: a pressão não tem teto e o ciclo passa pelos cinco chefes.
// ---------------------------------------------------------------------------
export const ENDLESS_BOSS_MAPS = [
  "ilha_avo_romeno", "coronel_fabriciano", "rio_de_janeiro", "curitiba", "sao_luis",
] as const satisfies readonly MapId[];

/** Chefe da vez no infinito: a Morango fecha cada ciclo de cinco. */
export function endlessBossMap(kills: number): MapId {
  return ENDLESS_BOSS_MAPS[Math.max(0, kills) % ENDLESS_BOSS_MAPS.length]!;
}

export function endlessHpMult(kills: number) {
  const k = Math.min(Math.max(0, kills), 120);
  return (1 + k * 0.06) * Math.pow(1.07, Math.max(0, k - 10));
}
export function endlessDamageMult(kills: number) {
  const k = Math.min(Math.max(0, kills), 120);
  return 1 + k * 0.035 + Math.max(0, k - 10) * 0.03;
}
export function endlessSpeedMult(kills: number) {
  return 1 + Math.min(0.45, Math.max(0, kills) * 0.018);
}
export function endlessBossDelay(kills: number) {
  return Math.max(55, 95 - Math.max(0, kills) * 2.5);
}
/** A cada três chefes, elites e pesados resistem mais a lentidão e empurrão. */
export function endlessCcResist(kills: number) {
  return Math.min(0.85, 0.05 * Math.floor(Math.max(0, kills) / 3));
}
/** Menor fator de velocidade que a lentidão consegue impor a elites no infinito. */
export function endlessSlowFloor(kills: number) {
  return Math.min(0.88, 0.45 + endlessCcResist(kills));
}

// Chance de uma elite da horda receber um modificador, por fase (infinito: sempre).
const eliteModifierByStage = [0.4, 0.55, 0.7, 0.8, 0.9] as const;
export function eliteModifierChance(stageOrder: number, endless: boolean) {
  if (endless) return 1;
  return eliteModifierByStage[Math.min(eliteModifierByStage.length - 1, Math.max(0, stageOrder - 1))]!;
}
/** Fase em que cada modificador passa a poder aparecer. */
export const ELITE_MODIFIER_MIN_STAGE: Record<EliteModifierId, number> = {
  blindado: 1, frenetico: 1, explosivo: 2, vampirico: 3, escudo_aura: 4,
};
export function eligibleEliteModifiers(stageOrder: number): EliteModifierId[] {
  return (Object.keys(ELITE_MODIFIER_MIN_STAGE) as EliteModifierId[])
    .filter((id) => stageOrder >= ELITE_MODIFIER_MIN_STAGE[id]);
}

export function bossRushHealth(tier: number, difficulty: DifficultyDefinition) {
  const index = Math.max(0, tier - 1);
  const base = bossRushHpByTier[Math.min(index, bossRushHpByTier.length - 1)]!;
  const extra = Math.max(0, tier - bossRushHpByTier.length);
  return Math.round(base * (1 + 0.15 * Math.sqrt(extra)) * difficulty.enemyHp);
}

// O segundo ataque de cada trio é um especial. O contador já faz parte
// do save e avança no aviso, antes da execução do golpe.
export function completedSpecials(boss: Pick<BossProgress, "attackCount" | "bossState">) {
  const started = Math.floor((boss.attackCount + 1) / 3);
  return started - (boss.bossState === "telegraph_special" ? 1 : 0);
}

// A Morango tem quatro especiais; chefes anteriores exigem menos repetições
// para quebrar a guarda sem alongar demais o início e o meio da campanha.
export const GUARD_SPECIALS = 4;
export function guardSpecialsForStage(stageOrder: number) {
  if (stageOrder <= 2) return 2;
  if (stageOrder <= 4) return 3;
  return GUARD_SPECIALS;
}

export function bossVulnerability(completed: number, guardTotal = GUARD_SPECIALS) {
  if (completed < guardTotal) return 0.5;
  return Math.min(4, 1 + completed - guardTotal);
}

// Segundos por disparo do nível 1 ao 5, antes de Hype e Camisa da Soberba.
const cooldowns: Record<WeaponId, readonly [number, number, number, number, number]> = {
  pedra: [0.74, 0.7, 0.66, 0.62, 0.58],
  esculacho: [1.48, 1.36, 1.24, 1.12, 1],
  surto: [1.75, 1.58, 1.4, 1.24, 1.08],
  engrossar_voz: [1.88, 1.69, 1.5, 1.31, 1.12],
  professor_maconha: [3.6, 3.45, 3.3, 3.15, 3],
  chuva_tempero: [2.18, 2.06, 1.94, 1.82, 1.7],
  cadeira: [1.32, 1.21, 1.1, 0.99, 0.88],
  bilu: [1.48, 1.33, 1.18, 1.03, 0.88],
  raid: [1.48, 1.36, 1.24, 1.13, 1.02],
  muro: [1.54, 1.42, 1.3, 1.18, 1.06],
  brasao: [3.6, 3.35, 3.1, 2.85, 2.6],
  bot_live: [4.4, 4.1, 3.8, 3.5, 3.2],
};

export function weaponCooldown(id: WeaponId, level: number) {
  return cooldowns[id][level - 1] ?? cooldowns[id][0];
}

// Cada chefe recebe um acerto cheio por disparo, mesmo se a pedra central errar.
// Os outros projéteis do leque ainda recompensam quem se aproxima.
export interface Volley {
  id: number;
  targets: number[];
  /** Alvos que já sofreram o estilhaço da Pedrada Sônica neste disparo (chefes uma única vez). */
  shattered?: number[];
}

export function eliteHit(kind: "pedra" | "esculacho" | "engrossar_voz" | "chuva_tempero", damage: number,
  target: number, volley?: Volley) {
  if (!volley) return damage;
  if (!volley.targets.includes(target)) {
    volley.targets.push(target);
    return damage;
  }
  if (kind === "chuva_tempero") return damage * 0.5;
  return damage * (kind === "esculacho" ? 0.16 : 0.1);
}

export const WAVE_SECONDS = 30;
export const RED_BOY_REGEN = 0.25;

// Resistência progressiva a knockback nas fases 2–5 para impedir que elites,
// hordas pesadas e minibosses fiquem travados fora da tela com armas acumuladas.
const eliteKbResist = [0, 0.25, 0.45, 0.55, 0.65] as const;
const heavyKbResist = [0, 0.15, 0.28, 0.38, 0.48] as const;

export function knockbackFactor(
  stageOrder: number,
  isBoss: boolean,
  isMiniboss: boolean,
  isElite: boolean,
  role: string
) {
  if (isBoss) return 0;
  const idx = Math.min(eliteKbResist.length - 1, Math.max(0, stageOrder - 1));
  if (isMiniboss) return Math.min(0.25, 1 - (eliteKbResist[idx] ?? 0));
  if (stageOrder >= 2 && isElite) return 1 - (eliteKbResist[idx] ?? 0);
  if (stageOrder >= 2 && (role === "tank" || role === "bruiser")) {
    return 1 - (heavyKbResist[idx] ?? 0);
  }
  return 1;
}

// A cada três ondas, concentre reforços em 12 s e depois dê espaço
// para recolher XP. A média do ciclo não aumenta a oferta de drops.
export function wavePace(seconds: number) {
  const cycle = WAVE_SECONDS * 3;
  if (seconds < cycle) return 1;
  const phase = seconds % cycle;
  if (phase < 12) return 1.45;
  if (phase < WAVE_SECONDS) return 0.7;
  return 1;
}

/** Acelera a horda aos poucos. O ritmo cai durante o duelo com o chefe. */
export function spawnInterval(seconds: number, multiplier: number, difficulty: DifficultyDefinition, boss: boolean) {
  const opening = Math.min(1, Math.max(0, (seconds - 25) / 65));
  const pace = Math.max(0.4, (0.98 - seconds * 0.0014) / Math.sqrt(multiplier));
  const interval = 1.45 + (pace - 1.45) * opening;
  const rate = boss ? 1 / 1.7 : wavePace(seconds);
  return interval / ((1 + (difficulty.spawnRate - 1) * opening) * rate);
}

// Depois da abertura, a vida acompanha a entrada das evoluções e segue
// crescendo pelas fases 2–5 para manter pressão contra builds carregadas.
export function buildPressure(seconds: number) {
  return Math.min(1.15, Math.max(0, (seconds - 120) / 1180));
}

export function hordeHealth(seconds: number, stage: number, difficulty: DifficultyDefinition) {
  const time = Math.min(seconds, 1900);
  const growth = Math.min(time, 950) / 356 + Math.max(0, time - 950) / 520 + buildPressure(time);
  const ramp = Math.min(1, time / 120);
  const stageCarryover = stage > 1 ? 1 + (stage - 1) * 0.06 * ramp : 1;
  const area = (1 + (stage - 1) * ramp) * stageCarryover;
  const mode = 1 + (difficulty.enemyHp - 1) * Math.min(1, time / 125);
  return (1 + growth) * area * mode;
}
