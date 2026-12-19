import { test } from "node:test";
import assert from "node:assert/strict";
import {
  coinsEarned,
  computeBestiary,
  difficultyBonusCoins,
  difficultyClearRewards,
  formatSnacks,
  SKINS,
  snackAmounts,
  SUSHI_PER_BRUTUS,
  unlockedPrestigeSkins,
  unlockedStartWeapons,
  type CollectionRun,
} from "@/lib/games/ilha-do-avo/collection";

const run = (overrides: Partial<CollectionRun> = {}): CollectionRun => ({
  run_id: "a",
  mode: "campaign",
  outcome: "defeat",
  reached_map: "ilha_avo_romeno",
  score: 0,
  verified: true,
  ...overrides,
});

test("um Sushi a cada mil pontos, só de partidas verificadas", () => {
  assert.equal(coinsEarned([run({ score: 12_999 })]), 12);
  assert.equal(coinsEarned([run({ score: 50_000, verified: false })]), 0);
});

test("o infinito só rende lanches pelo que passou da campanha", () => {
  const campaign = run({ run_id: "x", outcome: "victory", score: 300_000 });
  const endless = run({ run_id: "x", mode: "endless", score: 345_500 });
  assert.equal(coinsEarned([campaign, endless]), 300 + 45);
  assert.equal(formatSnacks(coinsEarned([campaign, endless])), "34 Brutus e 5 Sushis");
});

test("a conversão de Sushi em Brutus mantém o saldo e o valor dos visuais", () => {
  assert.equal(formatSnacks(0), "0 Sushis");
  assert.equal(formatSnacks(1), "1 Sushi");
  assert.equal(formatSnacks(10), "1 Brutus");
  assert.equal(formatSnacks(15), "1 Brutus e 5 Sushis");
  assert.equal(formatSnacks(21), "2 Brutus e 1 Sushi");
  for (const amount of [9, 10, 11, 12345, ...SKINS.map(skin => skin.cost)]) {
    const { brutus, sushi } = snackAmounts(amount);
    assert.equal(brutus * SUSHI_PER_BRUTUS + sushi, amount);
    assert.ok(sushi >= 0 && sushi < SUSHI_PER_BRUTUS);
  }
});

test("arma inicial libera ao descobrir a evolução", () => {
  assert.deepEqual(unlockedStartWeapons([]), ["pedra"]);
  const withEvolution = run({ loadout: { weapons: [{ id: "surto", evolved: true }, { id: "esculacho", evolved: false }] } });
  assert.deepEqual(unlockedStartWeapons([withEvolution]), ["pedra", "surto"]);
  assert.deepEqual(unlockedStartWeapons([{ ...withEvolution, verified: false }]), ["pedra"]);
});

test("bestiário: inimigo aparece ao acertar o herói, chefe ao passar da fase", () => {
  const entries = computeBestiary([
    run({
      reached_map: "coronel_fabriciano",
      stats: { damageTaken: [{ source: "Fubass", amount: 20 }, { source: "Zkug Enfurecido", amount: 5 }] },
    }),
  ]);
  const get = (id: string) => entries.find((e) => e.id === id)!;
  assert.equal(get("fubass").discovered, true);
  assert.equal(get("zkug").discovered, true);
  assert.equal(get("evangelion").discovered, false);
  assert.equal(get("chefe_ilha_avo_romeno").defeated, true);
  assert.equal(get("chefe_coronel_fabriciano").defeated, false);
  assert.equal(get("chefe_sao_luis").discovered, false);
});

test("vencer a campanha registra a Morango como derrotada", () => {
  const entries = computeBestiary([run({ reached_map: "sao_luis", outcome: "victory" })]);
  assert.equal(entries.find((e) => e.id === "chefe_sao_luis")!.defeated, true);
});

test("Vale-Brutus (caos_lanchassos) e mutadores somam bônus aditivo em Sushis", () => {
  const withoutSkill = run({ run_id: "s1", score: 100_000 });
  const withSkill = run({ run_id: "s2", score: 100_000, stats: { skills: ["caos_ima", "caos_sorteio", "caos_lanchassos"] } });
  const withMutators = run({
    run_id: "s3",
    score: 100_000,
    stats: { skills: ["caos_lanchassos"], mutators: ["sem_cura", "uma_arma"] },
  });
  assert.equal(coinsEarned([withoutSkill]), 100);
  assert.equal(coinsEarned([withSkill]), 115);
  assert.equal(coinsEarned([withMutators]), 170);
  assert.equal(coinsEarned([withoutSkill, withSkill]), 215);
});

test("recompensas por zerar por dificuldade liberam bônus únicos e o Manto do Pesadelo", () => {
  assert.equal(difficultyBonusCoins([]), 0);
  assert.deepEqual(unlockedPrestigeSkins([]), []);

  const normalWin = run({ start_map: "ilha_avo_romeno", reached_map: "sao_luis", outcome: "victory", difficulty: "normal" });
  assert.equal(difficultyBonusCoins([normalWin]), 300);

  const hardWin = run({ start_map: "ilha_avo_romeno", reached_map: "sao_luis", outcome: "victory", difficulty: "hard" });
  assert.equal(difficultyBonusCoins([hardWin]), 300 + 750);

  const nightmareWin = run({ start_map: "ilha_avo_romeno", reached_map: "sao_luis", outcome: "victory", difficulty: "nightmare" });
  assert.equal(difficultyBonusCoins([nightmareWin]), 300 + 750 + 1500);
  assert.deepEqual(unlockedPrestigeSkins([nightmareWin]), ["pesadelo_real"]);
  assert.equal(difficultyClearRewards([nightmareWin]).every((r) => r.unlocked), true);
});
