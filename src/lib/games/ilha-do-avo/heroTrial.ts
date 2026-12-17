import type { EnemyArchetypeId, MapId } from "./types";

// O ensaio começa sempre na mesma ilha e tem a própria sequência de inimigos.
export const HERO_TRIAL = {
  map: "ilha_avo_romeno" satisfies MapId,
  seed: 73119,
  duration: 45,
  bossAt: 15,
  bossHp: 950,
  level: 5,
} as const;

// Duplas próximas favorecem tanto o raio do Bilu quanto a explosão da Raid.
// Na entrada do chefe há uma trégua para o jogador conseguir focar nele.
const waves = [
  { at: 0, pairs: ["fubass", "fubass", "fubass"], angle: 0 },
  { at: 3, pairs: ["fubass", "fubass", "fubass"], angle: 2.4 },
  { at: 6, pairs: ["paraiba", "fubass", "fubass"], angle: 4.8 },
  { at: 10, pairs: ["fubass", "paraiba"], angle: 1.2 },
  { at: 23, pairs: ["paraiba", "fubass"], angle: 3.6 },
  { at: 31, pairs: ["marcao", "fubass"], angle: 0.6 },
  { at: 38, pairs: ["paraiba", "marcao"], angle: 3 },
] as const satisfies readonly { at: number; pairs: readonly EnemyArchetypeId[]; angle: number }[];

// O cursor consome cada onda uma vez, mesmo que o jogo pause ou pule um quadro.
export function createTrialWaves() {
  let next = 0;
  return (elapsed: number, spawn: (id: EnemyArchetypeId, distance: number, angle: number) => void) => {
    while (next < waves.length && waves[next]!.at <= elapsed) {
      const wave = waves[next++]!;
      wave.pairs.forEach((id, i) => {
        const angle = wave.angle + i * 1.6;
        spawn(id, 11, angle);
        spawn(id, 12, angle + 0.18);
      });
    }
  };
}

export type TrialOutcome = "victory" | "defeat" | "timeout";
export interface TrialStats {
  peakCombo: number;
  damage: number;
  outcome: TrialOutcome | null;
}
