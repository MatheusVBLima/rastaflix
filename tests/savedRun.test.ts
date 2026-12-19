import { test } from "node:test";
import assert from "node:assert/strict";
import { isFinishedRun, newerSave, isPlayableSave } from "@/lib/games/ilha-do-avo/savedRun";
import { RULES_VERSION, SAVE_VERSION, type SavedRun } from "@/lib/games/ilha-do-avo/types";

const paused = { runId: "a", phase: "paused", endlessMode: false, elapsedSeconds: 60, savedAt: 500 } as SavedRun;

test("a conta descarta a cópia encerrada e respeita a escolha do infinito", () => {
  const victory = [{ run_id: "a", mode: "campaign", outcome: "victory" }];
  const menu = { ...paused, phase: "victory" as const };
  const endless = { ...paused, endlessMode: true };
  assert.equal(isFinishedRun(paused, victory), true);
  assert.equal(isFinishedRun(menu, victory), false);
  assert.equal(isFinishedRun(endless, victory), false);
  const ended = [...victory, { run_id: "a", mode: "endless", outcome: "defeat" }];
  for (const save of [paused, menu, endless]) assert.equal(isFinishedRun(save, ended), true);
  assert.equal(isFinishedRun({ ...paused, runId: "b" }, ended), false);
});

test("o relógio empatado preserva a carta mais recente e o avanço ao infinito", () => {
  const chosen = { ...paused, savedAt: 510 };
  assert.equal(newerSave(paused, chosen), chosen);
  assert.equal(newerSave(chosen, paused), chosen);
  const endless = { ...paused, endlessMode: true };
  assert.equal(newerSave(chosen, endless), endless);
  assert.equal(newerSave(chosen, {...paused, elapsedSeconds: 1, savedAt: 530}), chosen);
});

test("aceita o formato anterior, bloqueia mapas, campos inválidos e ataques corrompidos", () => {
  const old = {
    ...paused,
    version: SAVE_VERSION,
    rulesVersion: RULES_VERSION,
    mapId: "sao_luis",
    startMapId: "sao_luis",
    player: { hp: 60, maxHp: 110, level: 5, xpToNext: 80 },
    abandonSummary: { score: 1200 },
    enemies: [{ hp: 50, maxHp: 50, x: 10, z: -4 }],
    pickups: [],
    upgradeChoices: [],
    weapons: [],
    passives: [],
    evolutions: [],
    weaponCooldowns: [],
  };
  assert.equal(isPlayableSave(old), true);
  assert.equal(isPlayableSave({ ...old, difficulty: "nightmare" }), true);
  assert.equal(isPlayableSave({ ...old, mapId: "inexistente" }), false);
  assert.equal(isPlayableSave({ ...old, combat: { shots: [null] } }), false);
  assert.equal(isPlayableSave({ ...old, abandonSummary: {} }), false);
  assert.equal(isPlayableSave({ ...old, abandonSummary: { score: Number.NaN } }), false);
  assert.equal(isPlayableSave({ ...old, phase: "levelup", upgradeChoices: [] }), false);
  assert.equal(isPlayableSave({ ...old, phase: "levelup", upgradeChoices: [{ kind: "weapon", id: "pedra" }] }), true);
  assert.equal(isPlayableSave({ ...old, difficulty: "impossivel" }), false);
  assert.equal(isPlayableSave({ ...old, player: { ...old.player, maxHp: 0 } }), false);
  assert.equal(isPlayableSave({ ...old, player: { ...old.player, xpToNext: 0 } }), false);
  assert.equal(isPlayableSave({ ...old, player: { ...old.player, xpToNext: Number.NaN } }), false);
  assert.equal(isPlayableSave({ ...old, enemies: [null] }), false);
  assert.equal(isPlayableSave({ ...old, enemies: [{ hp: Number.NaN, maxHp: 50, x: 0, z: 0 }] }), false);
  assert.equal(isPlayableSave({ ...old, skills: ["atk_foco", "surv_vida"] }), true);
  assert.equal(isPlayableSave({ ...old, skills: ["atk_foco", "invalido"] }), false);
  assert.equal(isPlayableSave({ ...old, mutators: ["sem_cura", "horda_turbo"] }), true);
  assert.equal(isPlayableSave({ ...old, mutators: ["sem_cura", "invalido"] }), false);
});
