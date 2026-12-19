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

test("novas conquistas de estilo de jogo e marcos de carreira", () => {
  assert.equal(computeAchievements([]).length, 22);

  // Difícil ou Pesadelo
  assert.equal(status([run({ outcome: "victory", difficulty: "normal" })], "dificil_vitoria").unlocked, false);
  assert.equal(status([run({ outcome: "victory", difficulty: "hard" })], "dificil_vitoria").unlocked, true);

  // Purista (sem evoluções) e Minimalista (<= 3 armas)
  const puristWin = run({
    outcome: "victory",
    survival_seconds: 2100,
    loadout: {
      weapons: [
        { id: "pedra", evolved: false },
        { id: "surto", evolved: false },
        { id: "brasao", evolved: false },
      ],
    },
    stats: { hero: "ovelhera", flawlessBosses: 3, elitesDefeated: 15, synergiesTriggered: ["pedrada_sonica", "tropa_nobre"] },
  });
  assert.equal(status([puristWin], "purista").unlocked, true);
  assert.equal(status([puristWin], "minimalista").unlocked, true);
  assert.equal(status([puristWin], "relampago").unlocked, true);
  assert.equal(status([puristWin], "sem_arranhao").unlocked, true);

  // Relâmpago falha acima de 37 min (2220s)
  assert.equal(status([run({ outcome: "victory", survival_seconds: 2300 })], "relampago").unlocked, false);

  // Trindade Rasta (3 versões diferentes vencendo campanha oficial)
  const w2 = run({
    outcome: "victory",
    loadout: { weapons: [{ id: "brasao", evolved: true }] },
    stats: { hero: "ovelhera_rasta", elitesDefeated: 10, synergiesTriggered: ["cantinho_fechado"] },
  });
  const w3 = run({ outcome: "victory", stats: { hero: "ovelhera_madrugada" } });
  assert.equal(status([puristWin, w2], "trindade_rasta").progress, 2);
  assert.equal(status([puristWin, w2, w3], "trindade_rasta").unlocked, true);
  assert.equal(status([puristWin, w2], "cacador_modificadores").unlocked, true);
  assert.equal(status([puristWin, w2], "mestre_sinergias").unlocked, true);
  assert.equal(status([w2], "arsenal_novo").unlocked, true);
  assert.equal(status([puristWin], "arsenal_novo").unlocked, false);

  // Lenda do Infinito (45 min ou 15 chefes)
  assert.equal(status([run({ mode: "endless", survival_seconds: 2699, bosses_defeated: 14 })], "infinito_mestre").unlocked, false);
  assert.equal(status([run({ mode: "endless", survival_seconds: 2700, bosses_defeated: 10 })], "infinito_mestre").unlocked, true);
  assert.equal(status([run({ mode: "endless", survival_seconds: 1800, bosses_defeated: 15 })], "infinito_mestre").unlocked, true);
});
