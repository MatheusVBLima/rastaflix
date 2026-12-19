import { MAP_IDS, type WeaponId } from "./types";

export const HERO_IDS = [
  "ovelhera",
  "ovelhera_rasta",
  "ovelhera_carioca",
  "ovelhera_raid",
  "ovelhera_madrugada",
] as const;
export type Hero = typeof HERO_IDS[number];

export interface HeroMetadata {
  readonly name: string;
  readonly stage: number;
  readonly weapon: WeaponId | null;
  readonly detail: string;
  readonly minDifficulty?: "hard" | "nightmare";
}

export const HEROES: Record<Hero, HeroMetadata> = {
  ovelhera: { name: "Ovelhera clássico", stage: 0, weapon: null, detail: "Escolha sua arma inicial entre as que já descobriu." },
  ovelhera_rasta: { name: "Ovelhera Rastafári", stage: 1, weapon: "bilu", detail: "Causa 12% mais dano aos chefes." },
  ovelhera_carioca: { name: "Ovelhera da Orla", stage: 3, weapon: "brasao", detail: "+15% de área nas habilidades e +8% de velocidade com combo de 15 ou mais." },
  ovelhera_raid: { name: "Rasta Soberbo", stage: 4, weapon: "raid", detail: "A Camisa da Soberba reduz a recarga em 10% com combo de 10 ou mais. Abaixo disso, a recarga aumenta 4%." },
  ovelhera_madrugada: {
    name: "Ovelhera da Madrugada",
    stage: 0,
    minDifficulty: "hard",
    weapon: "bot_live",
    detail: "+12% de chance de crítico e +15% de dano em evoluções e sinergias. Começa com -10 de HP máximo.",
  },
};

// A primeira versão gravava o ID do chefe nas preferências, nos saves e nos resultados.
export const LEGACY_HERO_IDS = ["evostt", "surskity"] as const;
export function restoreHero(id: unknown): Hero {
  if (id === "evostt") return "ovelhera_rasta";
  if (id === "surskity") return "ovelhera_raid";
  return HERO_IDS.find(hero => hero === id) ?? "ovelhera";
}

export const TALENT_IDS = ["neutro", "sorte", "filtro", "corrida", "coleta", "risco"] as const;
export type Talent = typeof TALENT_IDS[number];
export const TALENTS = {
  neutro: { name: "Sem talento", stage: 0, detail: "Regras clássicas." },
  sorte: { name: "Segunda chance", stage: 1, detail: "+1 sorteio, −1 banimento." },
  filtro: { name: "Moderação", stage: 1, detail: "+1 banimento, −1 sorteio." },
  corrida: { name: "Pé na estrada", stage: 3, detail: "+8% de velocidade, −15% de alcance de coleta." },
  coleta: { name: "Colecionador", stage: 3, detail: "+20% de alcance de coleta, −6% de velocidade." },
  risco: { name: "Tudo pela live", stage: 5, detail: "+8% de dano causado, +12% de dano recebido." },
} as const;

type History = {
  created_at?: string; challenge_week?: string | null; difficulty?: string | null;
  verified?: boolean; run_id?: string | null; mode?: string | null; outcome?: string | null;
  start_map?: string | null; reached_map?: string | null; bosses_defeated: number;
};

export function stageHistory(history: History[]) {
  const rows = MAP_IDS.map((id) => ({ id, visits: 0, victories: 0, defeats: 0, abandoned: 0 }));
  for (const run of history) {
    if (run.verified === false || run.mode === "endless") continue;
    const start = MAP_IDS.findIndex((id) => id === run.start_map);
    const end = MAP_IDS.findIndex((id) => id === run.reached_map);
    if (start < 0 || end < start) continue;
    for (let i = start; i <= end; i++) {
      const row = rows[i]!;
      row.visits++;
      if (i - start < run.bosses_defeated) row.victories++;
      else if (i === end && run.outcome === "defeat") row.defeats++;
      else if (i === end && run.outcome === "abandoned") row.abandoned++;
    }
  }
  return rows;
}

export function careerProgress(history: History[]) {
  const stages = stageHistory(history);
  let path = 0;
  while (stages[path]?.victories) path++;
  const medals = new Set<string>();
  let wonHardOrNightmare = false;
  for (const run of history) {
    const officialWin =
      run.verified !== false &&
      run.mode === "campaign" &&
      !run.challenge_week &&
      run.outcome === "victory" &&
      run.start_map === MAP_IDS[0];
    if (officialWin && run.created_at) medals.add(run.created_at.slice(0, 7));
    if (officialWin && (run.difficulty === "hard" || run.difficulty === "nightmare")) {
      wonHardOrNightmare = true;
    }
  }
  return {
    medals: [...medals].sort().reverse(),
    stages,
    heroes: HERO_IDS.filter((id) => {
      const meta = HEROES[id];
      if (meta.minDifficulty) return wonHardOrNightmare;
      return !meta.stage || Boolean(stages[meta.stage - 1]?.victories);
    }),
    talents: TALENT_IDS.filter((id) => TALENTS[id].stage <= path),
  };
}

/** Campanha e continuação gravam contadores acumulados. Use só a versão mais avançada. */
export function distinctAdventures<T extends History>(history: T[]): T[] {
  const ids = new Set(history.filter((r) => r.mode === "endless" && r.verified !== false).map((r) => r.run_id));
  return history.filter((r) => r.verified !== false && (r.mode === "endless" || !r.run_id || !ids.has(r.run_id)));
}
