import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAP_LIST, HORDE_BY_MAP, ENEMY_ARCHETYPES, PLAYER_BASE_STATS } from "@/lib/games/ilha-do-avo/content";
import { STAGE_STORY, RUN_STORY, stageIntro } from "@/lib/games/ilha-do-avo/lore";
import { PATTERNS, volley } from "@/lib/games/ilha-do-avo/bossPatterns";
import { computeBestiary } from "@/lib/games/ilha-do-avo/collection";

test("as cinco fases preservam os nomes dos golpes e as falas aprovadas", () => {
  const doc = JSON.parse(readFileSync("docs/ovelhera-survivors/lore.json", "utf8"));
  assert.equal(RUN_STORY.opening, doc.lore_geral.texto_de_abertura);
  assert.deepEqual(MAP_LIST.map(m => m.bossArchetypeId), ["evostt", "lucas_podolski", "shady", "surskity", "morango"]);
  for (const [i, map] of MAP_LIST.entries()) {
    const source = doc.chefes[i];
    const story = STAGE_STORY[map.id];
    assert.equal(map.id, source.mapa);
    assert.equal(story.bossAppear, source.frase_ao_aparecer);
    assert.equal(story.bossDefeat, source.frase_ao_ser_derrotado);
    assert.equal(story.dash, source.ataques[0].nome);
    assert.equal(story.burst, source.ataques[1].nome);
    assert.ok(stageIntro(map.id).objective.includes(map.bossDisplayName));
  }
});

test("somente São Luís recebe os apoios e nunca sorteia Paraíba ou Markaum", () => {
  for (const map of MAP_LIST) {
    const ids = HORDE_BY_MAP[map.id];
    assert.deepEqual(new Set(ids), new Set(["fubass", "evangelion", "zkug",
      ...(map.isFinalStage ? ["pastor_binaldo", "tecladista"] : ["paraiba", "marcao"])]));
    assert.ok(ids.every(id => !ENEMY_ARCHETYPES[id].isBoss && ENEMY_ARCHETYPES[id].spawnWeight > 0));
    assert.ok(ids.some(id => ENEMY_ARCHETYPES[id].minSpawnSecond === 0));
  }
});

test("cada chefe tem um golpe inicial e uma sequência de disparos distintos", () => {
  assert.equal(new Set(Object.values(PATTERNS).map(p => p.primary)).size, 5);
  const counts = MAP_LIST.map(({ id }) => {
    const waves = Array.from({ length: PATTERNS[id].waves }, (_, index) => volley(id, index, 1));
    assert.ok(waves.flat().every(shot => Number.isFinite(shot.angle) && shot.speed > 0));
    return waves.flat().length;
  });
  assert.deepEqual(counts, [16, 11, 14, 15, 28]);
  assert.notEqual(volley("sao_luis", 0, 1)[0]!.angle, volley("sao_luis", 1, 1)[0]!.angle);
});

test("o muro tem uma única abertura larga o suficiente para o herói", () => {
  const wall = volley("coronel_fabriciano", 0, 1);
  const diameter = 2 * (PLAYER_BASE_STATS.radius + 0.42);
  assert.equal(wall.slice(1).filter((shot, i) => shot.offset - wall[i]!.offset > diameter).length, 1);
  assert.ok(wall.every(shot => shot.angle === 0));
});

test("treinar no Rio e derrotar o Shady antes do portal registra apenas ele", () => {
  const entries = computeBestiary([{ score: 4500, mode: "training", start_map: "rio_de_janeiro",
    reached_map: "rio_de_janeiro", bosses_defeated: 1 }]);
  assert.deepEqual(entries.filter(e => e.defeated).map(e => e.name), ["Shady"]);
});
