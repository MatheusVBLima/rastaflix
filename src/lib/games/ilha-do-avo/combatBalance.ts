import type { DifficultyDefinition, WeaponId } from "./types";

// Segundos por disparo do nível 1 ao 5, antes de Hype e Camisa da Soberba.
const cooldowns: Record<WeaponId, readonly [number, number, number, number, number]> = {
  pedra: [0.74, 0.7, 0.66, 0.62, 0.58],
  esculacho: [1.48, 1.36, 1.24, 1.12, 1],
  surto: [2, 1.78, 1.55, 1.32, 1.1],
  engrossar_voz: [1.88, 1.69, 1.5, 1.31, 1.12],
  professor_maconha: [3.6, 3.45, 3.3, 3.15, 3],
  chuva_tempero: [2.18, 2.06, 1.94, 1.82, 1.7],
  cadeira: [1.32, 1.21, 1.1, 0.99, 0.88],
  bilu: [1.48, 1.33, 1.18, 1.03, 0.88],
  raid: [1.66, 1.55, 1.44, 1.33, 1.22],
  muro: [1.72, 1.6, 1.48, 1.36, 1.24],
};

export function weaponCooldown(id: WeaponId, level: number) {
  return cooldowns[id][level - 1] ?? cooldowns[id][0];
}

// Cada chefe recebe um acerto cheio por disparo, mesmo se a pedra central errar.
// Os outros projéteis do leque ainda recompensam quem se aproxima.
export interface Volley {
  id: number;
  targets: number[];
}

export function eliteHit(kind: "pedra" | "esculacho" | "engrossar_voz", damage: number,
  target: number, volley?: Volley) {
  if (!volley) return damage;
  if (!volley.targets.includes(target)) {
    volley.targets.push(target);
    return damage;
  }
  return damage * (kind === "esculacho" ? 0.24 : 0.1);
}

/** Acelera a horda aos poucos. O ritmo cai durante o duelo com o chefe. */
export function spawnInterval(seconds: number, multiplier: number, difficulty: DifficultyDefinition, boss: boolean) {
  const opening = Math.min(1, Math.max(0, (seconds - 25) / 65));
  const pace = Math.max(0.4, (0.98 - seconds * 0.0014) / Math.sqrt(multiplier));
  const interval = 1.45 + (pace - 1.45) * opening;
  return interval / (1 + (difficulty.spawnRate - 1) * opening) * (boss ? 1.7 : 1);
}

// O ganho de vida por tempo desacelera depois do Rio. A fase e a dificuldade
// ainda multiplicam esse valor, e no infinito cada chefe acrescenta outro bônus.
export function hordeHealth(seconds: number, stage: number, difficulty: DifficultyDefinition) {
  const time = Math.min(seconds, 1900);
  const growth = Math.min(time, 950) / 356 + Math.max(0, time - 950) / 520;
  const area = 1 + (stage - 1) * Math.min(1, time / 120);
  const mode = 1 + (difficulty.enemyHp - 1) * Math.min(1, time / 125);
  return (1 + growth) * area * mode;
}
