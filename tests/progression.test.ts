import { test } from "node:test";
import assert from "node:assert/strict";
import { careerProgress, distinctAdventures } from "@/lib/games/ilha-do-avo/progression";
import { weeklyMissions, weeklyRewards } from "@/lib/games/ilha-do-avo/missions";
import { MAP_IDS } from "@/lib/games/ilha-do-avo/types";

const win = {
  run_id: "a", verified: true, mode: "campaign", outcome: "victory",
  start_map: MAP_IDS[0], reached_map: MAP_IDS[4], bosses_defeated: 5,
  created_at: "2026-12-15T10:00:00Z", survival_seconds: 2200, kills: 3800,
  loadout: { weapons: [{ id: "pedra", evolved: true }, { id: "raid", evolved: true }] },
};
const endless = { ...win, mode: "endless", kills: 7000, bosses_defeated: 8, outcome: "defeat" };
const invalid = { ...win, run_id: "b", verified: false };

test("infinito usa totais acumulados sem duplicar visitas, desbloqueios e medalhas", () => {
  const runs = [win, endless, invalid];
  assert.deepEqual(distinctAdventures(runs), [endless]);
  const progress = careerProgress(runs);
  assert.deepEqual(progress.medals, ["2026-12"]);
  assert.deepEqual(progress.heroes, ["ovelhera", "evostt", "surskity"]);
  assert.equal(progress.talents.length, 6);
  assert.ok(progress.stages.every(stage => stage.visits === 1 && stage.victories === 1));
  assert.deepEqual(careerProgress([invalid]).heroes, ["ovelhera"]);
  assert.deepEqual(careerProgress([invalid, { ...win, challenge_week: "2026-W51" }]).medals, []);
});

test("treino libera o chefe derrotado e preserva a ordem dos talentos", () => {
  const progress = careerProgress([{ ...win, start_map: MAP_IDS[3], bosses_defeated: 1, outcome: "defeat" }]);
  assert.deepEqual(progress.heroes, ["ovelhera", "surskity"]);
  assert.deepEqual(progress.talents, ["neutro"]);
  assert.equal(progress.stages[4]?.defeats, 1);
  assert.equal(progress.stages[3]?.victories, 1);
  assert.equal(progress.medals.length, 0);
});

test("missões semanais acumulam apenas campanhas válidas e evoluções distintas", () => {
  const runs = [win, endless, invalid];
  assert.deepEqual(weeklyMissions(runs, "2026-W51").map(g => g.progress), [3800, 5, 2]);
  assert.equal(weeklyRewards(runs), 50);
  const second = { ...win, run_id: "c", loadout: { weapons: [{ id: "muro", evolved: true }] } };
  assert.equal(weeklyRewards([...runs, second]), 150);
  assert.equal(weeklyRewards([{ ...win, created_at: "2026-12-01T10:00:00Z" }]), 0);
  assert.equal(weeklyRewards([...runs, { ...second, created_at: "2026-12-21T00:00:00Z" }]), 100);
});
