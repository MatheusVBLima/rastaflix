/**
 * Desafio semanal: todos jogam a mesma semente, na mesma fase inicial e na
 * dificuldade normal, durante uma semana ISO (segunda a domingo, em UTC).
 */

/** Identificador da semana, ex.: "2026-W51". */
export function challengeWeekOf(date: Date = new Date()): string {
  // Algoritmo ISO 8601: a semana pertence ao ano da sua quinta-feira
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const weekday = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** Semente (32 bits sem sinal) de uma semana: FNV-1a do identificador. */
export function challengeSeed(week: string): number {
  let hash = 0x811c9dc5;
  const text = `ovelhera-survivors:${week}`;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0 || 1;
}

/** Fim da semana do desafio (próxima segunda-feira, 00:00 UTC). */
export function challengeWeekEnd(date: Date = new Date()): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const weekday = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + (8 - weekday));
  return d;
}

export const CHALLENGE_WEEK_PATTERN = /^\d{4}-W\d{2}$/;
