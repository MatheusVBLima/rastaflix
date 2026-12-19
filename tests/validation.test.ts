import { test } from "node:test";
import assert from "node:assert/strict";
import { validateRunResult, type RunResultInput } from "@/lib/games/ilha-do-avo/validation";
import { MAP_DEFINITIONS } from "@/lib/games/ilha-do-avo/content";
import { MAP_IDS, RULES_VERSION } from "@/lib/games/ilha-do-avo/types";
import { challengeSeed, challengeWeekOf } from "@/lib/games/ilha-do-avo/challenge";

/** Derrota plausível na primeira fase, aos 4 minutos. */
function baseRun(overrides: Partial<RunResultInput> = {}): RunResultInput {
  return {
    rulesVersion: RULES_VERSION,
    difficulty: "normal",
    challengeWeek: null,
    startWeapon: "pedra",
    mode: "campaign",
    outcome: "defeat",
    startMap: "ilha_avo_romeno",
    reachedMap: "ilha_avo_romeno",
    score: 9_000,
    kills: 300,
    levelReached: 12,
    survivalSeconds: 240,
    bossesDefeated: 0,
    weaponsUsed: ["Pedra Nv.5", "Surto Nv.3"],
    loadout: {
      weapons: [
        { id: "pedra", level: 5, evolved: false },
        { id: "surto", level: 3, evolved: false },
      ],
      passives: [{ id: "velocidade_rasta", level: 2 }],
    },
    ...overrides,
  };
}

const campaignSeconds = MAP_IDS.reduce((sum, id) => sum + MAP_DEFINITIONS[id].bossSpawnSecond, 0);

test("partida comum passa sem inconsistências", () => {
  assert.deepEqual(validateRunResult(baseRun()), []);
});

test("vitória completa no tempo mínimo passa", () => {
  const flags = validateRunResult(
    baseRun({
      outcome: "victory",
      reachedMap: "sao_luis",
      bossesDefeated: 5,
      survivalSeconds: campaignSeconds + 60,
      kills: 6_000,
      levelReached: 40,
      score: 400_000,
    })
  );
  assert.deepEqual(flags, []);
});

test("vitória rápida demais é barrada", () => {
  const flags = validateRunResult(
    baseRun({ outcome: "victory", reachedMap: "sao_luis", bossesDefeated: 5, survivalSeconds: 600 })
  );
  assert.ok(flags.includes("time_too_short"));
});

test("começar em São Luís e vencer exige só o chefe final", () => {
  const flags = validateRunResult(
    baseRun({
      startMap: "sao_luis",
      reachedMap: "sao_luis",
      outcome: "victory",
      bossesDefeated: 1,
      survivalSeconds: MAP_DEFINITIONS.sao_luis.bossSpawnSecond + 30,
    })
  );
  assert.deepEqual(flags, []);
});

test("voltar de fase é barrado", () => {
  const flags = validateRunResult(baseRun({ startMap: "curitiba", reachedMap: "rio_de_janeiro" }));
  assert.ok(flags.includes("map_order"));
});

test("avançar de fase sem derrotar o chefe é barrado", () => {
  const flags = validateRunResult(
    baseRun({ reachedMap: "rio_de_janeiro", bossesDefeated: 1, survivalSeconds: 900 })
  );
  assert.ok(flags.includes("bosses_vs_stages"));
});

test("vitória fora da fase final ou no infinito é barrada", () => {
  assert.ok(validateRunResult(baseRun({ outcome: "victory" })).includes("victory_state"));
  assert.ok(
    validateRunResult(
      baseRun({ mode: "endless", outcome: "victory", reachedMap: "sao_luis", bossesDefeated: 6, survivalSeconds: 3000 })
    ).includes("victory_state")
  );
});

test("pontuação acima do teto é barrada", () => {
  assert.ok(validateRunResult(baseRun({ score: 5_000_000 })).includes("score_ceiling"));
});

test("abates impossíveis para o tempo são barrados", () => {
  assert.ok(validateRunResult(baseRun({ kills: 50_000 })).includes("kill_rate"));
});

test("build maior do que o nível comporta é barrada", () => {
  const flags = validateRunResult(baseRun({ levelReached: 4 }));
  assert.ok(flags.includes("loadout_vs_level"));
});

test("evolução sem os requisitos é barrada", () => {
  const flags = validateRunResult(
    baseRun({
      loadout: {
        weapons: [
          { id: "pedra", level: 3, evolved: true },
          { id: "surto", level: 3, evolved: false },
        ],
        passives: [],
      },
    })
  );
  assert.ok(flags.includes("loadout_invalid"));
});

test("arma desconhecida ou acima do nível máximo é barrada", () => {
  const unknown = baseRun();
  unknown.loadout.weapons[1] = { id: "bazuca", level: 1, evolved: false };
  assert.ok(validateRunResult(unknown).includes("loadout_invalid"));

  const overLevel = baseRun();
  overLevel.loadout.weapons[0] = { id: "pedra", level: 9, evolved: false };
  assert.ok(validateRunResult(overLevel).includes("loadout_invalid"));
});

test("versão de regras diferente fica fora do ranking", () => {
  assert.ok(validateRunResult(baseRun({ rulesVersion: RULES_VERSION + 1 })).includes("rules_version"));
});

test("abandono depois de derrotar o chefe, antes do portal, passa", () => {
  const flags = validateRunResult(
    baseRun({ outcome: "abandoned", bossesDefeated: 1, survivalSeconds: 330, kills: 900, score: 40_000, levelReached: 18 })
  );
  assert.deepEqual(flags, []);
});

test("dificuldade maior eleva o teto de pontos na mesma proporção", () => {
  const score = 95_000;
  assert.ok(validateRunResult(baseRun({ score })).includes("score_ceiling"));
  assert.deepEqual(validateRunResult(baseRun({ score, difficulty: "nightmare" })), []);
});

test("desafio semanal exige a semente da semana, dificuldade normal e primeira fase", () => {
  const week = "2026-W51";
  const ok = baseRun({ challengeWeek: week, seed: challengeSeed(week) });
  assert.deepEqual(validateRunResult(ok), []);
  assert.ok(validateRunResult({ ...ok, seed: 123 }).includes("challenge_rules"));
  assert.ok(validateRunResult({ ...ok, difficulty: "hard" }).includes("challenge_rules"));
  assert.ok(
    validateRunResult({ ...ok, startMap: "curitiba", reachedMap: "curitiba" }).includes("challenge_rules")
  );
});

test("semana do desafio segue o calendário ISO", () => {
  assert.equal(challengeWeekOf(new Date("2026-12-15T12:00:00Z")), "2026-W51");
  assert.equal(challengeWeekOf(new Date("2027-01-01T12:00:00Z")), "2026-W53");
  assert.equal(challengeWeekOf(new Date("2027-01-04T00:00:00Z")), "2027-W01");
  assert.notEqual(challengeSeed("2026-W51"), challengeSeed("2026-W52"));
  assert.ok(challengeSeed("2026-W51") > 0 && challengeSeed("2026-W51") <= 4_294_967_295);
});

test("a arma inicial precisa estar na build", () => {
  assert.ok(validateRunResult(baseRun({ startWeapon: "esculacho" })).includes("loadout_invalid"));
  const run = baseRun({ startWeapon: "surto" });
  assert.deepEqual(validateRunResult(run), []);
});

test("o tempo mínimo inclui o chefe antes do portal e os ciclos do infinito", () => {
  assert.ok(validateRunResult(baseRun({ bossesDefeated: 1 })).includes("time_too_short"));
  const endless = baseRun({ mode: "endless", reachedMap: "sao_luis", survivalSeconds: campaignSeconds + 100, bossesDefeated: 7 });
  assert.ok(validateRunResult(endless).includes("time_too_short"));
  assert.deepEqual(validateRunResult({ ...endless, bossesDefeated: 6 }), []);
});

test("recusa contadores impossíveis e IDs fora do catálogo", () => {
  const stats = { chestsOpened: 12, flawlessBosses: 1, minibossesDefeated: 1, objectivesCompleted: 2 };
  assert.ok(validateRunResult(baseRun({ stats })).includes("stats_invalid"));
  const run = baseRun();
  run.loadout.weapons[1]!.id = "constructor";
  assert.ok(validateRunResult(run).includes("loadout_invalid"));
});

test("desafio semanal fixa o herói e o talento e rejeita dano de fora da build", () => {
  const stats = { chestsOpened: 0, flawlessBosses: 0, minibossesDefeated: 0, objectivesCompleted: 0 };
  const challengeWeek = "2026-W51";
  const weekly = { challengeWeek, seed: challengeSeed(challengeWeek) };
  assert.deepEqual(validateRunResult(baseRun({ ...weekly, stats })), []);
  for (const option of [{ hero: "evostt" }, { talent: "risco" }]) {
    assert.ok(validateRunResult(baseRun({ ...weekly, stats: { ...stats, ...option } })).includes("challenge_rules"));
  }
  for (const change of [{ objectivesCompleted: 1 }, { minibossesDefeated: 1 }, { damageDealt: [{ id: "muro", amount: 5 }] }]) {
    assert.ok(validateRunResult(baseRun({ survivalSeconds: 8, stats: { ...stats, ...change } })).includes("stats_invalid"));
  }
  assert.deepEqual(validateRunResult(baseRun({ stats: { ...stats, damageDealt: [{ id: "fechar_live", amount: 3000 }] } })), []);
});

test("campanha completa pós-18/12 (chefes longos, 6 armas mantidas, Difícil/Pesadelo) passa sem falso positivo", () => {
  const fullLoadout = {
    weapons: [
      { id: "bilu", level: 5, evolved: true },
      { id: "pedra", level: 5, evolved: false },
      { id: "surto", level: 5, evolved: true },
      { id: "esculacho", level: 5, evolved: false },
      { id: "chuva_tempero", level: 5, evolved: false },
      { id: "muro", level: 5, evolved: false },
    ],
    passives: [
      { id: "conhecimento", level: 5 },
      { id: "estoque_redbull", level: 5 },
      { id: "hype_live", level: 5 },
      { id: "velocidade_rasta", level: 5 },
    ],
  };
  const weaponsUsed = ["Contato Imediato", "Pedra Nv.5", "Surto Duplo", "Esculacho Nv.5", "Tempero Nv.5", "Muro Nv.5"];
  const stats = {
    hero: "ovelhera_rasta",
    talent: "risco",
    chestsOpened: 12,
    flawlessBosses: 2,
    minibossesDefeated: 5,
    objectivesCompleted: 4,
    damageDealt: fullLoadout.weapons.map((w) => ({ id: w.id, amount: 450_000 })),
  };
  for (const [difficulty, score] of [
    ["normal", 950_000],
    ["hard", 1_450_000],
    ["nightmare", 2_100_000],
  ] as const) {
    const flags = validateRunResult(
      baseRun({
        difficulty,
        startWeapon: "bilu",
        outcome: "victory",
        reachedMap: "sao_luis",
        bossesDefeated: 5,
        survivalSeconds: campaignSeconds + 450,
        kills: 14_000,
        levelReached: 55,
        score,
        weaponsUsed,
        loadout: fullLoadout,
        stats,
      })
    );
    assert.deepEqual(flags, [], `Falso positivo em ${difficulty}: ${flags.join(", ")}`);
  }
});

test("modo infinito longo no Pesadelo com ondas de cerco passa sem falso positivo", () => {
  const flags = validateRunResult(
    baseRun({
      mode: "endless",
      outcome: "defeat",
      difficulty: "nightmare",
      startWeapon: "raid",
      reachedMap: "sao_luis",
      bossesDefeated: 22,
      survivalSeconds: 4200,
      kills: 82_000,
      levelReached: 95,
      score: 18_500_000,
      weaponsUsed: ["Chat em Peso", "Pedra Nv.5", "Surto Nv.5", "Esculacho Nv.5", "Tempero Nv.5", "Muro Nv.5"],
      loadout: {
        weapons: [
          { id: "raid", level: 5, evolved: true },
          { id: "pedra", level: 5, evolved: false },
          { id: "surto", level: 5, evolved: false },
          { id: "esculacho", level: 5, evolved: false },
          { id: "chuva_tempero", level: 5, evolved: false },
          { id: "muro", level: 5, evolved: false },
        ],
        passives: [
          { id: "plateia", level: 5 },
          { id: "hype_live", level: 5 },
          { id: "capacete", level: 5 },
          { id: "estoque_redbull", level: 5 },
        ],
      },
      stats: {
        hero: "ovelhera_raid",
        talent: "neutro",
        chestsOpened: 10,
        flawlessBosses: 5,
        minibossesDefeated: 5,
        objectivesCompleted: 3,
        damageDealt: [{ id: "raid", amount: 12_000_000 }, { id: "fechar_live", amount: 500_000 }],
      },
    })
  );
  assert.deepEqual(flags, []);
});

test("desafio semanal recusa nós da árvore e valida elites/infinito acelerado", () => {
  const week = "2026-W51";
  const stats = { chestsOpened: 0, flawlessBosses: 0, minibossesDefeated: 0, objectivesCompleted: 0 };
  assert.ok(
    validateRunResult(
      baseRun({
        challengeWeek: week,
        seed: challengeSeed(week),
        stats: { ...stats, skills: ["atk_foco"] },
      })
    ).includes("challenge_rules")
  );
  // elitesDefeated não pode exceder kills
  assert.ok(
    validateRunResult(baseRun({ kills: 100, stats: { ...stats, elitesDefeated: 101 } })).includes("stats_invalid")
  );
  assert.deepEqual(
    validateRunResult(baseRun({ kills: 300, stats: { ...stats, elitesDefeated: 40, skills: ["atk_foco", "surv_vida"] } })),
    []
  );
  // Infinito acelerado (15 chefes extras com timer 95s -> 55s): 15 chefes extras levam >= 1162.5s
  const fastEndless = validateRunResult(
    baseRun({
      mode: "endless",
      outcome: "defeat",
      reachedMap: "sao_luis",
      bossesDefeated: 20,
      survivalSeconds: campaignSeconds + 1200,
      kills: 20_000,
      levelReached: 65,
      score: 1_500_000,
    })
  );
  assert.deepEqual(fastEndless, []);
});

test("mutadores são bloqueados no desafio semanal e respeitam limites de uma_arma e horda_turbo", () => {
  const week = "2026-W51";
  const stats = { chestsOpened: 0, flawlessBosses: 0, minibossesDefeated: 0, objectivesCompleted: 0 };
  assert.ok(
    validateRunResult(
      baseRun({
        challengeWeek: week,
        seed: challengeSeed(week),
        stats: { ...stats, mutators: ["sem_cura"] },
      })
    ).includes("challenge_rules")
  );
  // uma_arma exige no máximo 1 arma na build
  assert.ok(
    validateRunResult(
      baseRun({
        stats: { ...stats, mutators: ["uma_arma"] },
      })
    ).includes("loadout_invalid")
  );
  assert.deepEqual(
    validateRunResult(
      baseRun({
        weaponsUsed: ["Pedra Nv.5"],
        loadout: {
          weapons: [{ id: "pedra", level: 5, evolved: false }],
          passives: [{ id: "velocidade_rasta", level: 2 }],
        },
        stats: { ...stats, mutators: ["uma_arma"] },
      })
    ),
    []
  );
  // horda_turbo amplia teto de abates por segundo em +25%
  const highKills = 240 * 24;
  assert.ok(validateRunResult(baseRun({ kills: highKills, survivalSeconds: 240 })).includes("kill_rate"));
  assert.deepEqual(
    validateRunResult(baseRun({ kills: highKills, survivalSeconds: 240, stats: { ...stats, mutators: ["horda_turbo"] } })),
    []
  );
});
