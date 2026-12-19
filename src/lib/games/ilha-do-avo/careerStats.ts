import { distinctAdventures } from "./progression";
import { DIFFICULTY_IDS, MAP_IDS, type DifficultyId, type MapId } from "./types";

export interface CareerStatRun {
  run_id?: string | null;
  created_at: string;
  verified?: boolean;
  mode?: string | null;
  outcome?: string | null;
  start_map?: string | null;
  reached_map?: string | null;
  difficulty?: string | null;
  challenge_week?: string | null;
  score: number;
  kills: number;
  survival_seconds: number;
  bosses_defeated: number;
  stats?: {
    damageDealt?: { id: string; amount: number }[];
  } | null;
}

export interface DifficultyStat {
  readonly id: DifficultyId;
  readonly runs: number;
  readonly victories: number;
  readonly winRate: number;
  readonly bestScore: number;
  readonly fastestVictorySeconds: number | null;
}

export interface StageRecord {
  readonly id: MapId;
  readonly bestScore: number;
  readonly bestKills: number;
  readonly bestSurvivalSeconds: number;
}

export interface TrendPoint {
  readonly score: number;
  readonly outcome: string | null;
  readonly createdAt: string;
}

export interface PersonalStats {
  readonly byDifficulty: DifficultyStat[];
  readonly averageDps: number;
  readonly deadliestWeapon: { readonly id: string; readonly totalDamage: number; readonly runs: number } | null;
  readonly stageRecords: StageRecord[];
  readonly recentTrend: TrendPoint[];
}

export function computePersonalStats(allRuns: readonly CareerStatRun[]): PersonalStats {
  const verified = allRuns.filter((run) => run.verified !== false);
  const adventures = distinctAdventures([...verified]);

  const byDifficulty: DifficultyStat[] = DIFFICULTY_IDS.map((id) => {
    const nonEndless = verified.filter(
      (run) => run.mode !== "endless" && (run.difficulty ?? "normal") === id
    );
    const officialWins = nonEndless.filter(
      (run) => run.mode === "campaign" && run.outcome === "victory" && run.start_map === MAP_IDS[0] && !run.challenge_week
    );
    const bestScore = verified
      .filter((run) => (run.difficulty ?? "normal") === id)
      .reduce((max, run) => Math.max(max, run.score), 0);
    let fastestVictorySeconds: number | null = null;
    for (const win of officialWins) {
      if (fastestVictorySeconds === null || win.survival_seconds < fastestVictorySeconds) {
        fastestVictorySeconds = win.survival_seconds;
      }
    }
    return {
      id,
      runs: nonEndless.length,
      victories: officialWins.length,
      winRate: nonEndless.length > 0 ? officialWins.length / nonEndless.length : 0,
      bestScore,
      fastestVictorySeconds,
    };
  });

  let totalDamage = 0;
  let totalDamageSeconds = 0;
  const weaponDamage = new Map<string, { totalDamage: number; runs: number }>();

  for (const run of adventures) {
    const dealt = run.stats?.damageDealt ?? [];
    if (dealt.length > 0 && run.survival_seconds > 0) {
      let runDamage = 0;
      for (const hit of dealt) {
        runDamage += hit.amount;
        if (hit.id === "fechar_live") continue;
        const entry = weaponDamage.get(hit.id) ?? { totalDamage: 0, runs: 0 };
        entry.totalDamage += hit.amount;
        entry.runs += 1;
        weaponDamage.set(hit.id, entry);
      }
      totalDamage += runDamage;
      totalDamageSeconds += run.survival_seconds;
    }
  }

  let deadliestWeapon: PersonalStats["deadliestWeapon"] = null;
  for (const [id, data] of weaponDamage) {
    if (!deadliestWeapon || data.totalDamage > deadliestWeapon.totalDamage) {
      deadliestWeapon = { id, totalDamage: data.totalDamage, runs: data.runs };
    }
  }

  const stageRecords: StageRecord[] = MAP_IDS.map((mapId) => {
    const matching = adventures.filter((run) => run.reached_map === mapId);
    return {
      id: mapId,
      bestScore: matching.reduce((max, run) => Math.max(max, run.score), 0),
      bestKills: matching.reduce((max, run) => Math.max(max, run.kills), 0),
      bestSurvivalSeconds: matching.reduce((max, run) => Math.max(max, run.survival_seconds), 0),
    };
  });

  const recentTrend: TrendPoint[] = adventures
    .slice(0, 10)
    .reverse()
    .map((run) => ({
      score: run.score,
      outcome: run.outcome ?? null,
      createdAt: run.created_at,
    }));

  return {
    byDifficulty,
    averageDps: totalDamageSeconds > 0 ? Math.round(totalDamage / totalDamageSeconds) : 0,
    deadliestWeapon,
    stageRecords,
    recentTrend,
  };
}
