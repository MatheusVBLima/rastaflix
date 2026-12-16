import { test } from "node:test";
import assert from "node:assert/strict";
import { computeAchievements, type AchievementRun } from "@/lib/games/ilha-do-avo/achievements";

const run = (overrides: Partial<AchievementRun> = {}): AchievementRun => ({
  mode: "campaign",
  outcome: "defeat",
  start_map: "ilha_avo_romeno",
  difficulty: "normal",
  bosses_defeated: 0,
  verified: true,
  ...overrides,
});
const status = (runs: AchievementRun[], id: string) => computeAchievements(runs).find((a) => a.id === id)!;

test("sem partidas, nada está conquistado", () => {
  assert.ok(computeAchievements([]).every((a) => !a.unlocked && a.progress === 0));
});

test("vitória só conta começando na primeira fase", () => {
  assert.equal(status([run({ outcome: "victory", start_map: "sao_luis" })], "primeira_vitoria").unlocked, false);
  assert.equal(status([run({ outcome: "victory" })], "primeira_vitoria").unlocked, true);
});

test("partidas fora do ranking não contam", () => {
  assert.equal(status([run({ outcome: "victory", verified: false })], "primeira_vitoria").unlocked, false);
});

test("evoluções descobertas somam entre partidas, sem repetir", () => {
  const a = run({ loadout: { weapons: [{ id: "pedra", evolved: true }, { id: "surto", evolved: false }] } });
  const b = run({ loadout: { weapons: [{ id: "pedra", evolved: true }, { id: "esculacho", evolved: true }] } });
  const s = status([a, b], "colecionador");
  assert.equal(s.progress, 2);
  assert.equal(s.unlocked, false);
});

test("o infinito não conta em dobro minibosses e objetivos da campanha", () => {
  const campaign = run({ outcome: "victory", stats: { minibossesDefeated: 5, objectivesCompleted: 5 } });
  const endless = run({ mode: "endless", stats: { minibossesDefeated: 5, objectivesCompleted: 5 } });
  assert.equal(status([campaign, endless], "cacador_de_elite").progress, 5);
  assert.equal(status([campaign, endless], "veterano").progress, 1);
});

test("pesadelo exige vitória nessa dificuldade", () => {
  assert.equal(status([run({ outcome: "victory", difficulty: "hard" })], "pesadelo").unlocked, false);
  assert.equal(status([run({ outcome: "victory", difficulty: "nightmare" })], "pesadelo").unlocked, true);
});
