import { test } from "node:test";
import assert from "node:assert/strict";
import { bossRushRules, chestReward, ELITES, MAP_EXCLUSIVE_EVENTS, stageEvent } from "@/lib/games/ilha-do-avo/stageEvents";
import { ELITE_MODIFIER_INFO, EVOLUTIONS, HORDE_BY_MAP, MAP_LIST, PASSIVE_LIST, SYNERGIES, WEAPON_LIST } from "@/lib/games/ilha-do-avo/content";
import { computeAchievements } from "@/lib/games/ilha-do-avo/achievements";

test("cada miniboss faz parte da horda permitida da fase", () => {
  const ids = MAP_LIST.map(({ id }) => {
    const elite = ELITES[id].id;
    assert.ok(HORDE_BY_MAP[id].includes(elite));
    return elite;
  });
  assert.equal(new Set(ids).size, MAP_LIST.length);
});

test("a rotação diária oferece quatro evoluções com a passiva correspondente", () => {
  const days = [0, 1, 2, 3].map((d) => bossRushRules(20000 + d));
  assert.equal(new Set(days.map((r) => r.weapon)).size, 4);
  for (const day of days) {
    assert.equal(day.passive, EVOLUTIONS[day.weapon].passive);
    assert.deepEqual(bossRushRules(day.seed), day);
  }
});

test("eventos e baús repetem o sorteio da semana independentemente da ordem de coleta", () => {
  const samples = Array.from({ length: 100 }, (_, seed) => seed);
  const rewards = samples.map((seed) => chestReward(seed, 1, "Farol do Avô"));
  assert.equal(new Set(rewards).size, 3);
  assert.equal(new Set(samples.map((seed) => stageEvent(seed, 1))).size, 3);
  for (const seed of samples.reverse()) {
    chestReward(seed, 1, "Pista do Avião");
    assert.equal(chestReward(seed, 1, "Farol do Avô"), rewards[seed]);
  }
});

test("o arsenal tem doze caminhos completos, dez passivas, seis sinergias e cinco eventos exclusivos", () => {
  assert.equal(WEAPON_LIST.length, 12);
  assert.equal(PASSIVE_LIST.length, 10);
  assert.equal(SYNERGIES.length, 6);
  assert.equal(Object.keys(ELITE_MODIFIER_INFO).length, 5);
  assert.equal(Object.keys(MAP_EXCLUSIVE_EVENTS).length, MAP_LIST.length);
  for (const w of WEAPON_LIST) assert.ok(PASSIVE_LIST.some((p) => p.id === EVOLUTIONS[w.id].passive));
  for (const item of [...WEAPON_LIST, ...PASSIVE_LIST]) assert.equal(item.levelDescriptions.length, item.maxLevel);
  for (const syn of SYNERGIES) {
    assert.ok(WEAPON_LIST.some((w) => w.id === syn.weapons[0]));
    assert.ok(WEAPON_LIST.some((w) => w.id === syn.weapons[1]));
  }
  for (const map of MAP_LIST) {
    assert.ok(MAP_EXCLUSIVE_EVENTS[map.id].id.length > 0);
  }
});

test("as conquistas secretas exigem partidas verificadas e a combinação na mesma partida", () => {
  const weapons = ["bilu", "professor_maconha", "cadeira"].map((id) => ({ id, evolved: id === "cadeira" }));
  const win = { mode: "campaign", outcome: "victory", start_map: MAP_LIST[0]!.id, bosses_defeated: 5, loadout: { weapons } };
  const secrets = (runs: typeof win[]) => computeAchievements(runs).filter((a) => ["frequencia", "cantinho"].includes(a.id));
  assert.ok(secrets([win]).every((a) => a.unlocked));
  const invalid = { ...win, verified: false };
  assert.ok(secrets([invalid]).every((a) => !a.unlocked && a.name === "Conquista secreta"));
  const split = weapons.map((w) => ({ ...win, outcome: "defeat", loadout: { weapons: [w] } }));
  assert.ok(secrets(split).every((a) => !a.unlocked));
});
