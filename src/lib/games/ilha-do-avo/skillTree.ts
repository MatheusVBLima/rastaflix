export type SkillBranchId = "ataque" | "sobrevivencia" | "caos";

export const SKILL_NODE_IDS = [
  "atk_foco",
  "atk_critico",
  "atk_chefes",
  "atk_cadencia",
  "surv_vida",
  "surv_passada",
  "surv_invuln",
  "surv_revive",
  "caos_ima",
  "caos_sorteio",
  "caos_lanchassos",
  "caos_mesa",
] as const;

export type SkillNodeId = (typeof SKILL_NODE_IDS)[number];

export interface SkillNode {
  readonly id: SkillNodeId;
  readonly branch: SkillBranchId;
  readonly tier: 1 | 2 | 3 | 4;
  readonly name: string;
  readonly detail: string;
  readonly cost: number;
  readonly requires: SkillNodeId | null;
}

export interface SkillBonuses {
  readonly damageMult: number;
  readonly critChance: number;
  readonly bossDamageMult: number;
  readonly cooldownMult: number;
  readonly bonusMaxHp: number;
  readonly moveSpeedMult: number;
  readonly bonusInvuln: number;
  readonly damageTakenMult: number;
  readonly hasRevive: boolean;
  readonly pickupRangeMult: number;
  readonly bonusRerolls: number;
  readonly bonusBanishes: number;
  readonly lanchassoMult: number;
  readonly extraChoices: number;
  readonly synergyEvoMult: number;
}

export const SKILL_BRANCHES: readonly {
  readonly id: SkillBranchId;
  readonly name: string;
  readonly subtitle: string;
  readonly accent: string;
}[] = [
  {
    id: "ataque",
    name: "Ataque",
    subtitle: "Pressão constante e dano contra chefes.",
    accent: "#f43f5e",
  },
  {
    id: "sobrevivencia",
    name: "Sobrevivência",
    subtitle: "Mobilidade, defesa e segunda chance.",
    accent: "#10b981",
  },
  {
    id: "caos",
    name: "Caos & Lanchassos",
    subtitle: "Controle da build, coleta e economia.",
    accent: "#f59e0b",
  },
];

export const SKILL_TREE: readonly SkillNode[] = [
  // Ramo Ataque
  {
    id: "atk_foco",
    branch: "ataque",
    tier: 1,
    name: "Foco da Live",
    detail: "+5% de dano em todas as armas.",
    cost: 150,
    requires: null,
  },
  {
    id: "atk_critico",
    branch: "ataque",
    tier: 2,
    name: "Clipe Perfeito",
    detail: "+6% de chance de crítico (1,5×) em todas as armas.",
    cost: 450,
    requires: "atk_foco",
  },
  {
    id: "atk_chefes",
    branch: "ataque",
    tier: 3,
    name: "Caça-Chefe",
    detail: "+10% de dano contra chefes, minibosses e elites.",
    cost: 1_100,
    requires: "atk_critico",
  },
  {
    id: "atk_cadencia",
    branch: "ataque",
    tier: 4,
    name: "Hype Permanente",
    detail: "-6% no tempo de recarga de todas as armas.",
    cost: 2_400,
    requires: "atk_chefes",
  },
  // Ramo Sobrevivência
  {
    id: "surv_vida",
    branch: "sobrevivencia",
    tier: 1,
    name: "Casca Grossa",
    detail: "+15 de HP máximo inicial.",
    cost: 150,
    requires: null,
  },
  {
    id: "surv_passada",
    branch: "sobrevivencia",
    tier: 2,
    name: "Jogo de Corpo",
    detail: "+5% de velocidade de movimento.",
    cost: 450,
    requires: "surv_vida",
  },
  {
    id: "surv_invuln",
    branch: "sobrevivencia",
    tier: 3,
    name: "Reflexo do Chat",
    detail: "+0,15s de invulnerabilidade após dano e -5% de dano recebido.",
    cost: 1_100,
    requires: "surv_passada",
  },
  {
    id: "surv_revive",
    branch: "sobrevivencia",
    tier: 4,
    name: "Moderação de Emergência",
    detail: "1× por partida: revive com 40% de HP, 2,5s de invulnerabilidade e empurrão em área.",
    cost: 2_400,
    requires: "surv_invuln",
  },
  // Ramo Caos & Lanchassos
  {
    id: "caos_ima",
    branch: "caos",
    tier: 1,
    name: "Ímã Natural",
    detail: "+18% de alcance de coleta de gemas e latas.",
    cost: 150,
    requires: null,
  },
  {
    id: "caos_sorteio",
    branch: "caos",
    tier: 2,
    name: "Mão Quente",
    detail: "+1 sorteio e +1 banimento de cartas por partida.",
    cost: 450,
    requires: "caos_ima",
  },
  {
    id: "caos_lanchassos",
    branch: "caos",
    tier: 3,
    name: "Vale-Brutus",
    detail: "+15% de Sushis ganhos ao fim da partida (sem alterar pontos do ranking).",
    cost: 1_100,
    requires: "caos_sorteio",
  },
  {
    id: "caos_mesa",
    branch: "caos",
    tier: 4,
    name: "Sexto Sentido",
    detail: "+1 carta na tela de nível (4 opções) e +10% de dano em evoluções e sinergias.",
    cost: 2_400,
    requires: "caos_lanchassos",
  },
];

export const SKILL_NODE_BY_ID: Record<SkillNodeId, SkillNode> = Object.fromEntries(
  SKILL_TREE.map((node) => [node.id, node])
) as Record<SkillNodeId, SkillNode>;

const SKILL_NODE_SET = new Set<string>(SKILL_NODE_IDS);

export function isSkillNodeId(value: unknown): value is SkillNodeId {
  return typeof value === "string" && SKILL_NODE_SET.has(value);
}

/**
 * Filtra IDs válidos, remove duplicatas e garante que toda cadeia de pré-requisitos
 * está satisfeita, devolvendo os nós em ordem canônica.
 */
export function sanitizeSkillNodes(ids: readonly unknown[] | null | undefined): SkillNodeId[] {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const raw = new Set<SkillNodeId>();
  for (const item of ids) {
    if (isSkillNodeId(item)) raw.add(item);
  }
  const valid = new Set<SkillNodeId>();
  for (const id of SKILL_NODE_IDS) {
    if (!raw.has(id)) continue;
    let req = SKILL_NODE_BY_ID[id].requires;
    let ok = true;
    while (req) {
      if (!raw.has(req)) {
        ok = false;
        break;
      }
      req = SKILL_NODE_BY_ID[req].requires;
    }
    if (ok) valid.add(id);
  }
  return SKILL_NODE_IDS.filter((id) => valid.has(id));
}

export function computeSkillBonuses(unlocked: readonly SkillNodeId[]): SkillBonuses {
  const active = new Set<SkillNodeId>(sanitizeSkillNodes(unlocked));
  const has = (id: SkillNodeId) => active.has(id);
  return {
    damageMult: has("atk_foco") ? 1.05 : 1,
    critChance: has("atk_critico") ? 0.06 : 0,
    bossDamageMult: has("atk_chefes") ? 1.1 : 1,
    cooldownMult: has("atk_cadencia") ? 0.94 : 1,
    bonusMaxHp: has("surv_vida") ? 15 : 0,
    moveSpeedMult: has("surv_passada") ? 1.05 : 1,
    bonusInvuln: has("surv_invuln") ? 0.15 : 0,
    damageTakenMult: has("surv_invuln") ? 0.95 : 1,
    hasRevive: has("surv_revive"),
    pickupRangeMult: has("caos_ima") ? 1.18 : 1,
    bonusRerolls: has("caos_sorteio") ? 1 : 0,
    bonusBanishes: has("caos_sorteio") ? 1 : 0,
    lanchassoMult: has("caos_lanchassos") ? 1.15 : 1,
    extraChoices: has("caos_mesa") ? 1 : 0,
    synergyEvoMult: has("caos_mesa") ? 1.1 : 1,
  };
}
