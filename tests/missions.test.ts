import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MISSION_REWARD,
  MISSION_REWARD_V2,
  WEEKLY_REWARD_LEGACY,
  WEEKLY_REWARD_V2,
  missionCoins,
  missionDay,
  missionsOf,
  missionStatus,
  weeklyMissions,
  weeklyRewards,
  weeklyTemplatesOf,
  type MissionRun,
} from "@/lib/games/ilha-do-avo/missions";

const run = (overrides: Partial<MissionRun> = {}): MissionRun => ({
  created_at: "2026-12-15T12:00:00Z",
  verified: true,
  mode: "campaign",
  kills: 0,
  bosses_defeated: 0,
  survival_seconds: 0,
  difficulty: "normal",
  ...overrides,
});
/** Partida que cumpre qualquer missão do conjunto. */
const perfect = (created_at: string): MissionRun =>
  run({
    created_at,
    kills: 5_000,
    bosses_defeated: 5,
    survival_seconds: 3_000,
    difficulty: "hard",
    challenge_week: "2026-W51",
    loadout: { weapons: [{ id: "pedra", evolved: true }] },
    stats: { chestsOpened: 9, minibossesDefeated: 9, objectivesCompleted: 9 },
  });

test("as missões do dia são três, distintas e iguais para a mesma data", () => {
  const a = missionsOf("2026-12-15").map((m) => m.id);
  assert.equal(a.length, 3);
  assert.equal(new Set(a).size, 3);
  assert.deepEqual(missionsOf("2026-12-15").map((m) => m.id), a);
});

test("dias diferentes variam as missões", () => {
  const days = Array.from({ length: 14 }, (_, i) => missionsOf(`2026-12-${String(i + 1).padStart(2, "0")}`).map((m) => m.id).join());
  assert.ok(new Set(days).size > 5);
});

test("só partidas verificadas do próprio dia cumprem missões", () => {
  const day = "2026-12-15";
  assert.ok(missionStatus([perfect("2026-12-15T23:59:00Z")], day).every((m) => m.done));
  assert.ok(missionStatus([perfect("2026-12-14T23:59:00Z")], day).every((m) => !m.done));
  assert.ok(missionStatus([{ ...perfect("2026-12-15T10:00:00Z"), verified: false }], day).every((m) => !m.done));
  assert.ok(missionStatus([{ ...perfect("2026-12-15T10:00:00Z"), mode: "endless" }], day).every((m) => !m.done));
});

test("moedas de missão somam por dia, sem contar a mesma missão duas vezes", () => {
  const twoRunsSameDay = [perfect("2026-12-15T10:00:00Z"), perfect("2026-12-15T18:00:00Z")];
  assert.equal(missionCoins(twoRunsSameDay), 3 * MISSION_REWARD);
  assert.equal(missionCoins([...twoRunsSameDay, perfect("2026-12-16T10:00:00Z")]), 6 * MISSION_REWARD);
  assert.equal(missionCoins([run()]) <= 3 * MISSION_REWARD, true);
});

test("o dia da missão é contado em UTC", () => {
  assert.equal(missionDay("2026-12-15T23:30:00-03:00"), "2026-12-16");
});

test("recompensas ajustadas valem a partir do corte sem alterar o histórico anterior", () => {
  assert.equal(missionCoins([perfect("2026-12-18T12:00:00Z")]), 3 * MISSION_REWARD);
  assert.equal(missionCoins([perfect("2026-12-19T12:00:00Z")]), 3 * MISSION_REWARD_V2);
  assert.equal(weeklyMissions([], "2026-W51")[0]!.reward, WEEKLY_REWARD_LEGACY);
  assert.equal(weeklyMissions([], "2026-W52")[0]!.reward, WEEKLY_REWARD_V2);
  const w51Run = perfect("2026-12-16T12:00:00Z");
  const w52Run = perfect("2026-12-22T12:00:00Z");
  assert.equal(weeklyRewards([w51Run]), 2 * WEEKLY_REWARD_LEGACY);
  assert.equal(weeklyRewards([w52Run]), 2 * WEEKLY_REWARD_V2);
});

test("missões semanais rotacionam 3 objetivos distintos a partir de 2026-W53", () => {
  const w53 = weeklyTemplatesOf("2026-W53").map((t) => t.id);
  const w01 = weeklyTemplatesOf("2027-W01").map((t) => t.id);
  const w02 = weeklyTemplatesOf("2027-W02").map((t) => t.id);
  assert.equal(w53.length, 3);
  assert.equal(new Set(w53).size, 3);
  assert.deepEqual(weeklyTemplatesOf("2026-W53").map((t) => t.id), w53);
  assert.ok(new Set([w53.join(), w01.join(), w02.join()]).size > 1);
});
