import { createSeededRandom } from "./rng";
import type { EnemyArchetypeId, MapId } from "./types";

export const ELITES = {
  ilha_avo_romeno: { id: "fubass", hint: "Passe entre os disparos" },
  coronel_fabriciano: { id: "marcao", hint: "Saia da linha de queda" },
  rio_de_janeiro: { id: "zkug", hint: "Desvie da sequência de chutes" },
  curitiba: { id: "evangelion", hint: "Saia do gelo antes que feche" },
  sao_luis: { id: "tecladista", hint: "Rompa o ritmo da horda" },
} as const satisfies Record<MapId, { id: EnemyArchetypeId; hint: string }>;

// Sorteios isolados. Nem a ordem de coleta nem os rerrolamentos alteram os eventos.
export function stageEvent(seed: number, order: number) {
  return createSeededRandom(seed ^ (order * 0x732fd)).pick(["intervalo", "ima", "invasao"] as const);
}

export function chestReward(seed: number, order: number, landmark: string) {
  let hash = seed ^ (order * 0x21a63);
  for (const char of landmark) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const roll = createSeededRandom(hash).next();
  return roll < 0.12 ? "lendario" : roll < 0.45 ? "raro" : "comum";
}

/** Treino do dia, sem pontuação competitiva. O dia vira junto com as missões (UTC). */
export function bossRushRules(day = Math.floor(Date.now() / 86_400_000)) {
  const variants = [
    { weapon: "bilu", passive: "conhecimento", label: "Contato alienígena" },
    { weapon: "cadeira", passive: "capacete", label: "No cantinho" },
    { weapon: "muro", passive: "corte", label: "Cerco do Muro" },
    { weapon: "raid", passive: "plateia", label: "Chat em peso" },
  ] as const;
  return { ...variants[day % variants.length]!, seed: day };
}
