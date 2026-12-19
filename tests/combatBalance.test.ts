import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bossHealth, bossRushHealth, bossVulnerability, buildPressure, completedSpecials, eliteHit,
  eliteModifierChance, eligibleEliteModifiers, endlessBossDelay, endlessBossMap, endlessCcResist,
  endlessDamageMult, endlessHpMult, endlessSlowFloor, endlessSpeedMult,
  guardSpecialsForStage, hordeHealth, knockbackFactor, RED_BOY_REGEN, spawnInterval,
  wavePace, weaponCooldown, type Volley,
} from "@/lib/games/ilha-do-avo/combatBalance";
import {
  DIFFICULTIES, ENEMY_ARCHETYPES, EVOLUTION_LIMIT, MAP_LIST, PASSIVE_DEFINITIONS, PASSIVE_LIMIT,
  WEAPON_LIMIT, WEAPON_LIST, minimumXpForLevel, xpRequiredForLevel,
} from "@/lib/games/ilha-do-avo/content";
import {
  ACCESSIBILITY_STORAGE_KEY, defaultAccessibilitySettings, loadAccessibilitySettings,
  sanitizeAccessibilitySettings, saveAccessibilitySettings,
} from "@/lib/games/ilha-do-avo/accessibility";
import { HEROES, HERO_IDS } from "@/lib/games/ilha-do-avo/progression";

test("cada nível melhora a recarga das doze armas", () => {
  for (const weapon of WEAPON_LIST) {
    let previous = Infinity;
    for (let level = 1; level <= weapon.maxLevel; level++) {
      const seconds = weaponCooldown(weapon.id, level);
      assert.ok(seconds > 0 && seconds < previous, weapon.id);
      previous = seconds;
    }
  }
});

test("a abertura preserva o ritmo e a campanha ainda tem escolhas em São Luís", () => {
  for (let level = 1; level <= 10; level++) {
    assert.equal(xpRequiredForLevel(level), minimumXpForLevel(level));
  }
  function levelAt(xp: number) {
    let level = 1;
    while (xp >= xpRequiredForLevel(level)) {
      xp -= xpRequiredForLevel(level);
      level++;
    }
    return level;
  }
  // Referências de XP acumulado, sem níveis grátis de baús e objetivos.
  const island = levelAt(4000);
  const fabriciano = levelAt(19000);
  const full = WEAPON_LIMIT * 5 + PASSIVE_LIMIT * 5 + EVOLUTION_LIMIT;
  assert.ok(island >= 17 && island <= 22);
  assert.ok(fabriciano >= 29 && fabriciano <= 34);
  assert.ok(levelAt(55000) <= full - 3);
  assert.ok(levelAt(85000) >= full);
});

test("o cerco alterna pico e respiro sem acelerar a reposição média nem o duelo", () => {
  const interval = (time: number, boss = false) => spawnInterval(time, 1, DIFFICULTIES.normal, boss);
  assert.equal(wavePace(89), 1);
  assert.ok(interval(90) < interval(89));
  assert.ok(interval(102) > interval(120));
  assert.equal(wavePace(180), wavePace(90));
  assert.ok(interval(90, true) > interval(102));
  let total = 0;
  for (let second = 90; second < 180; second++) total += wavePace(second);
  assert.ok(Math.abs(total - 90) < 1e-8);
});

test("a pressão acompanha as evoluções ao longo das fases 2–5 sem crescer indefinidamente", () => {
  assert.equal(buildPressure(120), 0);
  assert.ok(buildPressure(300) > 0 && buildPressure(300) < buildPressure(600));
  assert.ok(buildPressure(600) < buildPressure(1200));
  assert.ok(buildPressure(1200) < buildPressure(1500));
  assert.equal(buildPressure(1500), buildPressure(3600));
});

test("a vida dos chefes cresce por encontro, inclusive na maratona e no infinito", () => {
  const { normal, hard, nightmare } = DIFFICULTIES;
  for (let tier = 1; tier <= MAP_LIST.length + 2; tier++) {
    const hp = bossHealth(tier, normal);
    assert.ok(Number.isInteger(hp) && hp > 0);
    assert.ok(hp < bossHealth(tier, hard));
    assert.ok(bossHealth(tier, hard) < bossHealth(tier, nightmare));
    assert.ok(hp < bossHealth(tier + 1, normal));
    if (tier < MAP_LIST.length) {
      assert.ok(bossRushHealth(tier, normal) < bossRushHealth(tier + 1, normal));
    }
  }
  assert.ok(ENEMY_ARCHETYPES.morango.damage >= 36);
});

test("a guarda escala por fase e resiste ao aviso do especial final até a execução", () => {
  assert.equal(guardSpecialsForStage(1), 2);
  assert.equal(guardSpecialsForStage(2), 2);
  assert.equal(guardSpecialsForStage(3), 3);
  assert.equal(guardSpecialsForStage(4), 3);
  assert.equal(guardSpecialsForStage(5), 4);
  // Especiais nos ataques 2, 5, 8, 11, 14... O aviso já incrementou o contador.
  for (const attackCount of [2, 5, 8, 11]) {
    const completed = completedSpecials({ attackCount, bossState: "telegraph_special" });
    assert.equal(bossVulnerability(completed), 0.5);
  }
  assert.equal(completedSpecials({ attackCount: 11, bossState: "recovery" }), 4);
  assert.equal(completedSpecials({ attackCount: 13, bossState: "chase" }), 4);
  assert.equal(completedSpecials({ attackCount: 14, bossState: "telegraph_special" }), 4);
  assert.equal(completedSpecials({ attackCount: 14, bossState: "recovery" }), 5);
  assert.deepEqual([4, 5, 6, 7, 8].map(c => bossVulnerability(c, 4)), [1, 2, 3, 4, 4]);
  assert.deepEqual([1, 2, 3, 4].map(c => bossVulnerability(c, 2)), [0.5, 1, 2, 3]);
});

test("a resistência a knockback cresce nas fases 2–5 e impede stunlock de minibosses", () => {
  assert.equal(knockbackFactor(1, true, false, false, "boss"), 0);
  assert.equal(knockbackFactor(1, false, false, false, "tank"), 1);
  assert.ok(knockbackFactor(2, false, false, false, "tank") < 1);
  assert.ok(knockbackFactor(5, false, false, false, "tank") < knockbackFactor(2, false, false, false, "tank"));
  assert.ok(knockbackFactor(2, false, true, false, "skirmisher") <= 0.25);
});

test("a carta do Red Boy informa a regeneração aplicada em combate", () => {
  const stock = PASSIVE_DEFINITIONS.estoque_redbull;
  assert.equal(RED_BOY_REGEN * stock.maxLevel, 1.25);
  assert.match(stock.levelDescriptions[0]!, /0,25 HP\/s/);
  assert.match(stock.levelDescriptions[stock.maxLevel - 1]!, /1,25 HP\/s/);
});

test("o primeiro acerto cheio de um disparo é independente por chefe e por ataque", () => {
  const shot: Volley = { id: 5, targets: [] };
  assert.equal(eliteHit("pedra", 50, 2, shot), 50);
  assert.equal(eliteHit("pedra", 50, 2, shot), 5);
  assert.equal(eliteHit("pedra", 50, 3, shot), 50);
  assert.equal(eliteHit("pedra", 50, 2, { id: 6, targets: [] }), 50);
  assert.equal(eliteHit("pedra", 50, 2), 50); // projétil de um save antigo
  const rain: Volley = { id: 7, targets: [] };
  assert.equal(eliteHit("chuva_tempero", 100, 9, rain), 100);
  assert.equal(eliteHit("chuva_tempero", 100, 9, rain), 50);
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

test("o modo infinito gira os cinco chefes e escala sem teto plano", () => {
  const cycle = [0, 1, 2, 3, 4].map(endlessBossMap);
  assert.equal(new Set(cycle).size, 5);
  assert.equal(endlessBossMap(5), endlessBossMap(0));
  assert.ok(endlessHpMult(15) > endlessHpMult(10) && endlessHpMult(40) > endlessHpMult(30));
  assert.ok(endlessDamageMult(40) > endlessDamageMult(30));
  assert.ok(endlessSpeedMult(20) > endlessSpeedMult(5));
  assert.ok(endlessBossDelay(10) < endlessBossDelay(0) && endlessBossDelay(30) >= 55);
  assert.ok(endlessCcResist(9) > endlessCcResist(3) && endlessSlowFloor(9) > endlessSlowFloor(0));
  assert.equal(eliteModifierChance(5, true), 1);
  assert.equal(eligibleEliteModifiers(1).length, 2);
  assert.equal(eligibleEliteModifiers(5).length, 5);
});

test("configurações de acessibilidade têm padrões seguros e sanitizam valores inválidos", () => {
  assert.equal(ACCESSIBILITY_STORAGE_KEY, "rastaflix_ovelhera_a11y_v1");
  const defaults = defaultAccessibilitySettings();
  assert.equal(defaults.showDamageNumbers, true);
  assert.equal(defaults.highContrastTelegraphs, false);
  assert.equal(defaults.particleDensity, "normal");
  assert.deepEqual(loadAccessibilitySettings(), defaults);
  saveAccessibilitySettings(defaults); // no-op seguro sem window

  const clean = sanitizeAccessibilitySettings({
    showDamageNumbers: false,
    reduceFlash: true,
    reduceShake: true,
    highContrastTelegraphs: true,
    particleDensity: "low",
  });
  assert.deepEqual(clean, {
    showDamageNumbers: false,
    reduceFlash: true,
    reduceShake: true,
    highContrastTelegraphs: true,
    particleDensity: "low",
  });

  const fallback = sanitizeAccessibilitySettings({
    particleDensity: "ultra" as "normal",
    reduceFlash: "yes" as unknown as boolean,
  });
  assert.equal(fallback.particleDensity, "normal");
  assert.equal(fallback.reduceFlash, defaults.reduceFlash);
});

test("as cinco versões do Ovelhera incluem Orla (Brasão) e Madrugada (Bot da Live)", () => {
  assert.equal(HERO_IDS.length, 5);
  assert.equal(HEROES.ovelhera_carioca.weapon, "brasao");
  assert.equal(HEROES.ovelhera_madrugada.weapon, "bot_live");
});
