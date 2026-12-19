import { EVOLUTIONS, MAP_DEFINITIONS, WEAPON_DEFINITIONS } from "./content";
import { MAP_IDS, type WeaponId } from "./types";

/** Campos de uma partida usados nas métricas de equilíbrio. */
export interface BalanceRun {
  mode?: string | null;
  outcome?: string | null;
  start_map?: string | null;
  reached_map?: string | null;
  survival_seconds: number;
  difficulty?: string | null;
  challenge_week?: string | null;
  verified?: boolean | null;
  flags?: string[] | null;
  loadout?: { weapons: { id: string; evolved: boolean }[] } | null;
}

export interface GameBalance {
  /** Partidas de campanha oficial (começando na primeira fase) consideradas */
  campaignRuns: number;
  campaignWinRate: number;
  /** Onde as campanhas terminam: derrotas e abandonos por fase */
  stages: { mapId: string; name: string; reached: number; defeats: number; abandons: number; avgSeconds: number }[];
  /** Com que frequência cada arma aparece, evolui, e vence quando evoluída */
  weapons: { id: string; name: string; picked: number; evolved: number; evolvedWins: number }[];
  difficulties: { id: string; runs: number; wins: number }[];
  unverified: { total: number; byFlag: { flag: string; count: number }[] };
}

/**
 * Métricas de equilíbrio a partir das partidas registradas. Treino (início direto
 * em outra fase) e desafio semanal ficam fora dos números de campanha.
 */
export function computeGameBalance(rows: BalanceRun[]): GameBalance {
  const flagCounts = new Map<string, number>();
  let unverifiedTotal = 0;
  for (const row of rows) {
    if (row.verified === false) {
      unverifiedTotal += 1;
      for (const flag of row.flags ?? []) flagCounts.set(flag, (flagCounts.get(flag) ?? 0) + 1);
    }
  }

  const campaign = rows.filter(
    (row) => row.verified !== false && !row.challenge_week && row.mode === "campaign" && row.start_map === MAP_IDS[0]
  );
  const wins = campaign.filter((row) => row.outcome === "victory").length;

  const stages = MAP_IDS.map((mapId, index) => {
    const endedHere = campaign.filter((row) => row.reached_map === mapId && row.outcome !== "victory");
    const reached = campaign.filter((row) => MAP_IDS.indexOf(row.reached_map as never) >= index).length;
    const seconds = endedHere.reduce((total, row) => total + row.survival_seconds, 0);
    return {
      mapId,
      name: MAP_DEFINITIONS[mapId].name,
      reached,
      defeats: endedHere.filter((row) => row.outcome === "defeat").length,
      abandons: endedHere.filter((row) => row.outcome === "abandoned").length,
      avgSeconds: endedHere.length ? Math.round(seconds / endedHere.length) : 0,
    };
  });

  const weapons = (Object.keys(WEAPON_DEFINITIONS) as WeaponId[]).map((id) => {
    const withWeapon = campaign.filter((row) => row.loadout?.weapons.some((w) => w.id === id));
    const evolved = withWeapon.filter((row) => row.loadout?.weapons.some((w) => w.id === id && w.evolved));
    return {
      id,
      name: `${WEAPON_DEFINITIONS[id].name} → ${EVOLUTIONS[id].name}`,
      picked: withWeapon.length,
      evolved: evolved.length,
      evolvedWins: evolved.filter((row) => row.outcome === "victory").length,
    };
  });

  const difficulties = ["normal", "hard", "nightmare"].map((id) => {
    const runs = campaign.filter((row) => (row.difficulty ?? "normal") === id);
    return { id, runs: runs.length, wins: runs.filter((row) => row.outcome === "victory").length };
  });

  return {
    campaignRuns: campaign.length,
    campaignWinRate: campaign.length ? wins / campaign.length : 0,
    stages,
    weapons,
    difficulties,
    unverified: {
      total: unverifiedTotal,
      byFlag: [...flagCounts.entries()].map(([flag, count]) => ({ flag, count })).sort((a, b) => b.count - a.count),
    },
  };
}
