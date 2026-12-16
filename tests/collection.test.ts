import { test } from "node:test";
import assert from "node:assert/strict";
import {
  coinsEarned,
  computeBestiary,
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

test("uma moeda a cada mil pontos, só de partidas verificadas", () => {
  assert.equal(coinsEarned([run({ score: 12_999 })]), 12);
  assert.equal(coinsEarned([run({ score: 50_000, verified: false })]), 0);
});

test("o infinito só rende moedas pelo que passou da campanha", () => {
  const campaign = run({ run_id: "x", outcome: "victory", score: 300_000 });
  const endless = run({ run_id: "x", mode: "endless", score: 345_500 });
  assert.equal(coinsEarned([campaign, endless]), 300 + 45);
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
