import { EVOLUTIONS } from "./content";
import { MAP_IDS } from "./types";

/**
 * Conquistas do Ovelhera Survivors. São derivadas do histórico de partidas
 * verificadas do jogador, então não há nada extra para gravar nem para forjar:
 * se a partida está no histórico, a conquista existe.
 *
 * Nenhuma dá bônus de poder. São marcos e descobertas.
 */
export interface AchievementRun {
  mode?: string | null;
  outcome?: string | null;
  start_map?: string | null;
  difficulty?: string | null;
  challenge_week?: string | null;
  bosses_defeated: number;
  verified?: boolean;
  loadout?: { weapons: { id: string; evolved: boolean }[] } | null;
  stats?: {
    chestsOpened?: number;
    flawlessBosses?: number;
    minibossesDefeated?: number;
    objectivesCompleted?: number;
  } | null;
}

export interface AchievementStatus {
  id: string;
  name: string;
  description: string;
  unlocked: boolean;
  progress: number;
  goal: number;
}

interface AchievementRule {
  id: string;
  name: string;
  description: string;
  goal: number;
  secret?: boolean;
  progress(runs: AchievementRun[]): number;
}

const EVOLUTION_COUNT = Object.keys(EVOLUTIONS).length;
const sum = (runs: AchievementRun[], pick: (run: AchievementRun) => number) =>
  runs.reduce((total, run) => total + pick(run), 0);
const any = (runs: AchievementRun[], test: (run: AchievementRun) => boolean) => (runs.some(test) ? 1 : 0);
const wonCampaign = (run: AchievementRun) =>
  run.mode === "campaign" && run.outcome === "victory" && run.start_map === MAP_IDS[0];

const RULES: AchievementRule[] = [
  {
    id: "primeira_vitoria",
    name: "Fechou a live",
    description: "Vença a campanha começando na Ilha do Avô Romeno.",
    goal: 1,
    progress: (runs) => any(runs, wonCampaign),
  },
  {
    id: "intocavel",
    name: "Intocável",
    description: "Derrote um chefe sem tomar dano durante a luta.",
    goal: 1,
    progress: (runs) => any(runs, (run) => (run.stats?.flawlessBosses ?? 0) > 0),
  },
  {
    id: "colecionador",
    name: "Colecionador de evoluções",
    description: "Descubra todas as evoluções de arma.",
    goal: EVOLUTION_COUNT,
    progress: (runs) => {
      const found = new Set<string>();
      for (const run of runs) for (const w of run.loadout?.weapons ?? []) if (w.evolved) found.add(w.id);
      return found.size;
    },
  },
  {
    id: "caca_ao_tesouro",
    name: "Caça ao tesouro",
    description: "Abra 4 baús em uma única partida.",
    goal: 4,
    progress: (runs) => Math.max(0, ...runs.map((run) => run.stats?.chestsOpened ?? 0)),
  },
  {
    id: "dono_do_pedaco",
    name: "Dono do pedaço",
    description: "Complete 10 objetivos de fase.",
    goal: 10,
    progress: (runs) => sum(runs, (run) => (run.mode === "endless" ? 0 : (run.stats?.objectivesCompleted ?? 0))),
  },
  {
    id: "cacador_de_elite",
    name: "Caçador de elite",
    description: "Derrote 10 minibosses.",
    goal: 10,
    progress: (runs) => sum(runs, (run) => (run.mode === "endless" ? 0 : (run.stats?.minibossesDefeated ?? 0))),
  },
  {
    id: "pesadelo",
    name: "Acordou do pesadelo",
    description: "Vença a campanha na dificuldade Pesadelo.",
    goal: 1,
    progress: (runs) => any(runs, (run) => wonCampaign(run) && run.difficulty === "nightmare"),
  },
  {
    id: "desafiante",
    name: "Desafiante da semana",
    description: "Termine uma partida do desafio semanal.",
    goal: 1,
    progress: (runs) => any(runs, (run) => Boolean(run.challenge_week)),
  },
  {
    id: "maratonista",
    name: "Sem hora pra acabar",
    description: "Derrote 10 chefes em uma partida que chegou ao modo infinito.",
    goal: 10,
    progress: (runs) =>
      Math.max(0, ...runs.filter((run) => run.mode === "endless").map((run) => run.bosses_defeated)),
  },
  {
    id: "cantinho",
    name: "Devolvi a cadeira",
    description: "Derrote a Morango na campanha com o Giro da Cadeira.",
    secret: true,
    goal: 1,
    progress: (runs) => any(runs, (run) => wonCampaign(run) &&
      !!run.loadout?.weapons.some((w) => w.id === "cadeira" && w.evolved)),
  },
  {
    id: "frequencia",
    name: "Frequência do Bilu",
    description: "Combine Sinal do Bilu e Professor Maconha. Os raios dão críticos nos alvos lentos.",
    secret: true,
    goal: 1,
    progress: (runs) => any(runs, (run) =>
      ["bilu", "professor_maconha"].every((id) => run.loadout?.weapons.some((w) => w.id === id))),
  },
  {
    id: "veterano",
    name: "Veterano das hordas",
    description: "Jogue 25 partidas.",
    goal: 25,
    progress: (runs) => runs.filter((run) => run.mode !== "endless").length,
  },
];

/** Só partidas verificadas pelo servidor contam. */
export function computeAchievements(allRuns: AchievementRun[]): AchievementStatus[] {
  const runs = allRuns.filter((run) => run.verified !== false);
  return RULES.map((rule) => {
    const progress = Math.min(rule.goal, rule.progress(runs));
    return {
      id: rule.id,
      name: rule.secret && progress < rule.goal ? "Conquista secreta" : rule.name,
      description: rule.secret && progress < rule.goal ? "Descubra uma combinação da história." : rule.description,
      unlocked: progress >= rule.goal,
      progress,
      goal: rule.goal,
    };
  });
}
