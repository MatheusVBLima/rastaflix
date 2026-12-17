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

test("aceita o formato anterior, bloqueia mapas e ataques corrompidos", () => {
  const old = { ...paused, version: SAVE_VERSION, rulesVersion: RULES_VERSION, mapId: "sao_luis", startMapId: "sao_luis",
    player: { hp: 60 }, abandonSummary: {}, enemies: [], pickups: [], upgradeChoices: [],
    weapons: [], passives: [], evolutions: [], weaponCooldowns: [] };
  assert.equal(isPlayableSave(old), true);
  assert.equal(isPlayableSave({ ...old, mapId: "inexistente" }), false);
  assert.equal(isPlayableSave({ ...old, combat: { shots: [null] } }), false);
});
