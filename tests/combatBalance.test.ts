import { test } from "node:test";
import assert from "node:assert/strict";
import { eliteHit, hordeHealth, spawnInterval, weaponCooldown, type Volley } from "@/lib/games/ilha-do-avo/combatBalance";
import { DIFFICULTIES, MAP_LIST, WEAPON_LIST } from "@/lib/games/ilha-do-avo/content";

test("cada nível melhora a recarga das dez armas", () => {
  for (const weapon of WEAPON_LIST) {
    let previous = Infinity;
    for (let level = 1; level <= weapon.maxLevel; level++) {
      const seconds = weaponCooldown(weapon.id, level);
      assert.ok(seconds > 0 && seconds < previous, weapon.id);
      previous = seconds;
    }
  }
});

test("o primeiro acerto cheio de um disparo é independente por chefe e por ataque", () => {
  const shot: Volley = { id: 5, targets: [] };
  assert.equal(eliteHit("pedra", 50, 2, shot), 50);
  assert.equal(eliteHit("pedra", 50, 2, shot), 5);
  assert.equal(eliteHit("pedra", 50, 3, shot), 50);
  assert.equal(eliteHit("pedra", 50, 2, { id: 6, targets: [] }), 50);
  assert.equal(eliteHit("pedra", 50, 2), 50); // projétil de um save antigo
});

test("a curta distância nem Avalanche nem os quatro orbes quadruplicam o dano no chefe", () => {
  for (const [kind, count] of [["pedra", 6], ["esculacho", 4], ["engrossar_voz", 4]] as const) {
    const shot: Volley = { id: 1, targets: [] };
    let damage = 0;
    for (let i = 0; i < count; i++) damage += eliteHit(kind, 100, 7, shot);
    assert.ok(damage > 100 && damage < 200, kind);
  }
});

test("o treino começa com vida de primeira fase e cada dificuldade mantém sua progressão", () => {
  const { normal, hard, nightmare } = DIFFICULTIES;
  for (const map of MAP_LIST) {
    const stage = map.difficultyMultiplier;
    for (const mode of [normal, hard, nightmare]) {
      assert.equal(hordeHealth(0, stage, mode), 1);
      assert.ok(hordeHealth(60, stage, mode) < hordeHealth(300, stage, mode));
      assert.equal(hordeHealth(1900, stage, mode), hordeHealth(4000, stage, mode));
      assert.ok(spawnInterval(300, stage, mode, true) > spawnInterval(300, stage, mode, false));
    }
    for (const t of [60, 300, 1500]) {
      const hp = [normal, hard, nightmare].map(mode => hordeHealth(t, stage, mode));
      const delay = [normal, hard, nightmare].map(mode => spawnInterval(t, stage, mode, false));
      assert.ok(hp[0]! < hp[1]! && hp[1]! < hp[2]!);
      assert.ok(delay[0]! > delay[1]! && delay[1]! > delay[2]!);
    }
  }
});
