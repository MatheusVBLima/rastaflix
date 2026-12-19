import { MAP_IDS } from "./types";

export type SeasonTierId = "aldeao" | "bonde" | "nobre" | "lenda";

export interface SeasonInfo {
  readonly id: string;
  readonly number: number;
  readonly name: string;
  readonly subtitle: string;
  readonly startsAtIso: string;
  readonly endsAtIso: string;
  readonly daysLeft: number;
}

export interface SeasonTierInfo {
  readonly id: SeasonTierId;
  readonly name: string;
  readonly color: string;
  readonly requirement: string;
}

export interface SeasonProgress {
  readonly season: SeasonInfo;
  readonly tier: SeasonTierInfo | null;
  readonly nextTier: SeasonTierInfo | null;
  readonly bestScore: number;
  readonly runsCount: number;
  readonly victories: number;
  readonly bosses: number;
}

export interface SeasonRun {
  created_at: string;
  verified?: boolean;
  mode?: string | null;
  outcome?: string | null;
  start_map?: string | null;
  difficulty?: string | null;
  challenge_week?: string | null;
  score: number;
  bosses_defeated: number;
}

const SEASON_THEMES = [
  { name: "Temporada da Ilha", subtitle: "O início do cerco na Ilha do Naque." },
  { name: "Cerco do Muro", subtitle: "Reforços de Fabriciano testam a resistência da live." },
  { name: "Noite no Calçadão", subtitle: "Ritmo acelerado pelas areias de Copacabana." },
  { name: "Geada em Curitiba", subtitle: "Sobrevivência gelada entre araucárias e biarticulados." },
  { name: "Caranguejada Real", subtitle: "Confronto decisivo no Centro Histórico de São Luís." },
  { name: "Soberba da Live", subtitle: "Os maiores combos e builds da comunidade." },
] as const;

export const SEASON_TIERS: readonly SeasonTierInfo[] = [
  {
    id: "aldeao",
    name: "Aldeão",
    color: "#94a3b8",
    requirement: "Registre pelo menos 1 partida na temporada.",
  },
  {
    id: "bonde",
    name: "Bonde da Live",
    color: "#38bdf8",
    requirement: "Faça 150.000 pontos ou derrote 3 chefes na temporada.",
  },
  {
    id: "nobre",
    name: "Nobre com Brasão",
    color: "#a855f7",
    requirement: "Faça 450.000 pontos ou vença a campanha oficial na temporada.",
  },
  {
    id: "lenda",
    name: "Lenda da Ilha",
    color: "#f59e0b",
    requirement: "Faça 900.000 pontos ou vença no Difícil/Pesadelo na temporada.",
  },
];

// Temporada 1 = Dezembro de 2026 (2026 * 12 + 11)
const EPOCH_MONTH_INDEX = 2026 * 12 + 11;

export function seasonOf(date: Date = new Date()): SeasonInfo {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const monthIndex = year * 12 + month;
  const number = Math.max(1, monthIndex - EPOCH_MONTH_INDEX + 1);
  const theme = SEASON_THEMES[(number - 1) % SEASON_THEMES.length]!;
  const start = new Date(Date.UTC(year, month, 1));
  const end = new Date(Date.UTC(year, month + 1, 1));
  const daysLeft = Math.max(0, Math.ceil((end.getTime() - date.getTime()) / 86_400_000));
  return {
    id: `${year}-${String(month + 1).padStart(2, "0")}`,
    number,
    name: theme.name,
    subtitle: theme.subtitle,
    startsAtIso: start.toISOString(),
    endsAtIso: end.toISOString(),
    daysLeft,
  };
}

export function computeSeasonProgress(runs: readonly SeasonRun[], now: Date = new Date()): SeasonProgress {
  const season = seasonOf(now);
  const inSeason = runs.filter(
    (run) =>
      run.verified !== false &&
      run.created_at >= season.startsAtIso &&
      run.created_at < season.endsAtIso
  );

  let bestScore = 0;
  let victories = 0;
  let hardOrNightmareVictories = 0;
  let bosses = 0;
  let runsCount = 0;

  for (const run of inSeason) {
    if (run.score > bestScore) bestScore = run.score;
    if (run.mode !== "endless") {
      runsCount += 1;
      bosses += run.bosses_defeated;
    }
    const officialWin =
      run.mode === "campaign" &&
      run.outcome === "victory" &&
      run.start_map === MAP_IDS[0] &&
      !run.challenge_week;
    if (officialWin) {
      victories += 1;
      if (run.difficulty === "hard" || run.difficulty === "nightmare") {
        hardOrNightmareVictories += 1;
      }
    }
  }

  let tierIndex = -1;
  if (inSeason.length > 0) tierIndex = 0;
  if (bestScore >= 150_000 || bosses >= 3) tierIndex = 1;
  if (bestScore >= 450_000 || victories >= 1) tierIndex = 2;
  if (bestScore >= 900_000 || hardOrNightmareVictories >= 1) tierIndex = 3;

  return {
    season,
    tier: tierIndex >= 0 ? SEASON_TIERS[tierIndex]! : null,
    nextTier: tierIndex + 1 < SEASON_TIERS.length ? SEASON_TIERS[tierIndex + 1]! : null,
    bestScore,
    runsCount,
    victories,
    bosses,
  };
}
