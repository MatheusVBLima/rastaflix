import assert from "node:assert/strict";
import { test } from "node:test";
import { createTrialWaves, HERO_TRIAL } from "@/lib/games/ilha-do-avo/heroTrial";
import { HORDE_BY_MAP, MAP_DEFINITIONS } from "@/lib/games/ilha-do-avo/content";

function simulate(times: number[]) {
  const advance = createTrialWaves();
  const spawns: [string, number, number][] = [];
  for (const time of times) advance(time, (id, distance, angle) => spawns.push([id, distance, angle]));
  return spawns;
}

test("teste de versões repete a horda ao reiniciar, inclusive com pausas e saltos de tempo", () => {
  const bySecond = simulate(Array.from({ length: HERO_TRIAL.duration + 1 }, (_, i) => i));
  assert.equal(bySecond.length, 34);
  assert.deepEqual(simulate([0, 0, 4, 8, 8, 26, 42, 45]), bySecond);
  assert.deepEqual(simulate([HERO_TRIAL.duration]), bySecond);
});

test("o teste enfrenta apenas a horda da ilha e deixa uma trégua na chegada do Evostt", () => {
  assert.equal(MAP_DEFINITIONS[HERO_TRIAL.map].bossArchetypeId, "evostt");
  assert.equal(HERO_TRIAL.duration - HERO_TRIAL.bossAt, 30);
  const enemies = new Set<string>(HORDE_BY_MAP[HERO_TRIAL.map]);
  assert.ok(simulate([HERO_TRIAL.duration]).every(([id]) => enemies.has(id)));
  assert.equal(simulate([0]).length, 6);
  assert.equal(simulate([HERO_TRIAL.bossAt]).length, 22);
  assert.deepEqual(simulate([HERO_TRIAL.bossAt - 2]), simulate([HERO_TRIAL.bossAt + 5]));
});
