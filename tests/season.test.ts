import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSeasonProgress, seasonOf } from "@/lib/games/ilha-do-avo/season";
import { computePersonalStats } from "@/lib/games/ilha-do-avo/careerStats";
import { MUTATOR_IDS, mutatorSushiBonusPct, sanitizeMutators } from "@/lib/games/ilha-do-avo/mutators";

test("temporada mensal é determinística em UTC e calcula dias restantes", () => {
  const dec = seasonOf(new Date("2026-12-18T12:00:00Z"));
  assert.equal(dec.id, "2026-12");
  assert.equal(dec.number, 1);
  assert.equal(dec.startsAtIso, "2026-12-01T00:00:00.000Z");
  assert.equal(dec.endsAtIso, "2027-01-01T00:00:00.000Z");
  assert.ok(dec.daysLeft >= 13 && dec.daysLeft <= 15);

  const jan = seasonOf(new Date("2027-01-05T00:00:00Z"));
  assert.equal(jan.id, "2027-01");
  assert.equal(jan.number, 2);
  assert.notEqual(jan.name, dec.name);
});

test("patentes da temporada escalam de Aldeão até Lenda da Ilha", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  assert.equal(computeSeasonProgress([], now).tier, null);

  const aldeao = computeSeasonProgress(
    [{ created_at: "2026-12-15T10:00:00Z", score: 20_000, bosses_defeated: 0, mode: "campaign", verified: true }],
    now
  );
  assert.equal(aldeao.tier?.id, "aldeao");
  assert.equal(aldeao.nextTier?.id, "bonde");

  const bonde = computeSeasonProgress(
    [{ created_at: "2026-12-15T10:00:00Z", score: 160_000, bosses_defeated: 1, mode: "campaign", verified: true }],
    now
  );
  assert.equal(bonde.tier?.id, "bonde");

  const nobre = computeSeasonProgress(
    [{
      created_at: "2026-12-15T10:00:00Z",
      score: 300_000,
      bosses_defeated: 5,
      mode: "campaign",
      outcome: "victory",
      start_map: "ilha_avo_romeno",
      difficulty: "normal",
      verified: true,
    }],
    now
  );
  assert.equal(nobre.tier?.id, "nobre");

  const lenda = computeSeasonProgress(
    [{
      created_at: "2026-12-15T10:00:00Z",
      score: 600_000,
      bosses_defeated: 5,
      mode: "campaign",
      outcome: "victory",
      start_map: "ilha_avo_romeno",
      difficulty: "hard",
      verified: true,
    }],
    now
  );
  assert.equal(lenda.tier?.id, "lenda");
  assert.equal(lenda.nextTier, null);
});

test("estatísticas pessoais calculam taxa por dificuldade, DPS médio, arma letal e tendência", () => {
  const stats = computePersonalStats([
    {
      run_id: "r2",
      created_at: "2026-12-18T12:00:00Z",
      verified: true,
      mode: "campaign",
      outcome: "victory",
      start_map: "ilha_avo_romeno",
      reached_map: "sao_luis",
      difficulty: "hard",
      score: 1_200_000,
      kills: 10_000,
      survival_seconds: 2000,
      bosses_defeated: 5,
      stats: { damageDealt: [{ id: "brasao", amount: 600_000 }, { id: "pedra", amount: 400_000 }] },
    },
    {
      run_id: "r1",
      created_at: "2026-12-17T12:00:00Z",
      verified: true,
      mode: "campaign",
      outcome: "defeat",
      start_map: "ilha_avo_romeno",
      reached_map: "rio_de_janeiro",
      difficulty: "hard",
      score: 200_000,
      kills: 2_000,
      survival_seconds: 1000,
      bosses_defeated: 2,
      stats: { damageDealt: [{ id: "pedra", amount: 500_000 }] },
    },
  ]);

  const hard = stats.byDifficulty.find((d) => d.id === "hard")!;
  assert.equal(hard.runs, 2);
  assert.equal(hard.victories, 1);
  assert.equal(hard.winRate, 0.5);
  assert.equal(hard.bestScore, 1_200_000);
  assert.equal(hard.fastestVictorySeconds, 2000);
  assert.equal(stats.averageDps, 500);
  assert.equal(stats.deadliestWeapon?.id, "pedra");
  assert.equal(stats.deadliestWeapon?.totalDamage, 900_000);
  assert.equal(stats.stageRecords.find((s) => s.id === "sao_luis")!.bestScore, 1_200_000);
  assert.equal(stats.recentTrend.length, 2);
  assert.equal(stats.recentTrend[0]!.score, 200_000);
  assert.equal(stats.recentTrend[1]!.score, 1_200_000);
});

test("mutadores sanitizam em ordem canônica e somam bônus aditivo até +100%", () => {
  assert.deepEqual(sanitizeMutators(["horda_turbo", "sem_cura", "horda_turbo", "fake"]), ["sem_cura", "horda_turbo"]);
  assert.equal(mutatorSushiBonusPct(["sem_cura", "horda_turbo"]), 45);
  assert.equal(mutatorSushiBonusPct(MUTATOR_IDS), 100);
});
