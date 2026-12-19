import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeSkillBonuses,
  isSkillNodeId,
  sanitizeSkillNodes,
  SKILL_BRANCHES,
  SKILL_NODE_BY_ID,
  SKILL_NODE_IDS,
  SKILL_TREE,
} from "@/lib/games/ilha-do-avo/skillTree";

test("árvore tem 3 ramos, 12 nós e custos esperados (150/450/1100/2400)", () => {
  assert.equal(SKILL_BRANCHES.length, 3);
  assert.equal(SKILL_TREE.length, 12);
  assert.equal(SKILL_NODE_IDS.length, 12);
  const totalCost = SKILL_TREE.reduce((sum, node) => sum + node.cost, 0);
  assert.equal(totalCost, 12_300);
  for (const branch of SKILL_BRANCHES) {
    const nodes = SKILL_TREE.filter((n) => n.branch === branch.id);
    assert.deepEqual(
      nodes.map((n) => [n.tier, n.cost]),
      [
        [1, 150],
        [2, 450],
        [3, 1_100],
        [4, 2_400],
      ]
    );
    assert.equal(nodes[0]!.requires, null);
    for (let i = 1; i < nodes.length; i++) {
      assert.equal(nodes[i]!.requires, nodes[i - 1]!.id);
    }
  }
});

test("sanitizeSkillNodes remove inválidos, duplicados e nós sem pré-requisito", () => {
  assert.equal(isSkillNodeId("atk_foco"), true);
  assert.equal(isSkillNodeId("invalido"), false);
  // T2 sem T1 é descartado
  assert.deepEqual(sanitizeSkillNodes(["atk_critico", "surv_revive"]), []);
  // Cadeia parcial + duplicatas + fora de ordem -> devolve ordem canônica válida
  assert.deepEqual(
    sanitizeSkillNodes(["caos_ima", "atk_critico", "atk_foco", "atk_foco", "lixo", "atk_cadencia"]),
    ["atk_foco", "atk_critico", "caos_ima"]
  );
  assert.ok(SKILL_NODE_BY_ID.surv_revive.requires === "surv_invuln");
});

test("computeSkillBonuses devolve neutros sem nós e soma completa com todos os 12 nós", () => {
  const empty = computeSkillBonuses([]);
  assert.deepEqual(empty, {
    damageMult: 1,
    critChance: 0,
    bossDamageMult: 1,
    cooldownMult: 1,
    bonusMaxHp: 0,
    moveSpeedMult: 1,
    bonusInvuln: 0,
    damageTakenMult: 1,
    hasRevive: false,
    pickupRangeMult: 1,
    bonusRerolls: 0,
    bonusBanishes: 0,
    lanchassoMult: 1,
    extraChoices: 0,
    synergyEvoMult: 1,
  });

  const full = computeSkillBonuses(SKILL_NODE_IDS);
  assert.deepEqual(full, {
    damageMult: 1.05,
    critChance: 0.06,
    bossDamageMult: 1.1,
    cooldownMult: 0.94,
    bonusMaxHp: 15,
    moveSpeedMult: 1.05,
    bonusInvuln: 0.15,
    damageTakenMult: 0.95,
    hasRevive: true,
    pickupRangeMult: 1.18,
    bonusRerolls: 1,
    bonusBanishes: 1,
    lanchassoMult: 1.15,
    extraChoices: 1,
    synergyEvoMult: 1.1,
  });
});
