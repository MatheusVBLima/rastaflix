export const MUTATOR_IDS = ["sem_cura", "uma_arma", "canhao_vidro", "horda_turbo"] as const;

export type MutatorId = (typeof MUTATOR_IDS)[number];

export interface MutatorDefinition {
  readonly id: MutatorId;
  readonly name: string;
  readonly shortLabel: string;
  readonly detail: string;
  readonly sushiBonusPct: number;
  readonly color: string;
}

export const MUTATORS: readonly MutatorDefinition[] = [
  {
    id: "sem_cura",
    name: "Sem Cura",
    shortLabel: "Sem Cura",
    detail: "Desativa regeneração, cura de Red Boy, baús, portal, nível máximo e revive.",
    sushiBonusPct: 25,
    color: "#f43f5e",
  },
  {
    id: "uma_arma",
    name: "Uma Arma Só",
    shortLabel: "1 Arma",
    detail: "Limita a build a 1 arma (passivas e evolução liberadas), mas dá +25% de dano nessa arma.",
    sushiBonusPct: 30,
    color: "#f59e0b",
  },
  {
    id: "canhao_vidro",
    name: "Canhão de Vidro",
    shortLabel: "Vidro",
    detail: "+35% de dano causado, mas +60% de dano recebido.",
    sushiBonusPct: 25,
    color: "#a855f7",
  },
  {
    id: "horda_turbo",
    name: "Horda Turbo",
    shortLabel: "Turbo",
    detail: "Inimigos surgem 25% mais rápido e se movem 15% mais depressa.",
    sushiBonusPct: 20,
    color: "#38bdf8",
  },
];

export const MUTATOR_BY_ID: Record<MutatorId, MutatorDefinition> = Object.fromEntries(
  MUTATORS.map((m) => [m.id, m])
) as Record<MutatorId, MutatorDefinition>;

const MUTATOR_SET = new Set<string>(MUTATOR_IDS);

export function isMutatorId(value: unknown): value is MutatorId {
  return typeof value === "string" && MUTATOR_SET.has(value);
}

/** Remove duplicatas e IDs desconhecidos, devolvendo mutadores em ordem canônica. */
export function sanitizeMutators(raw: readonly unknown[] | null | undefined): MutatorId[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const present = new Set<MutatorId>();
  for (const item of raw) {
    if (isMutatorId(item)) present.add(item);
  }
  return MUTATOR_IDS.filter((id) => present.has(id));
}

/** Soma percentual de Sushis extras (0..100%) pelos mutadores ativos. Não altera pontos no ranking. */
export function mutatorSushiBonusPct(ids: readonly unknown[] | null | undefined): number {
  let pct = 0;
  for (const id of sanitizeMutators(ids)) {
    pct += MUTATOR_BY_ID[id].sushiBonusPct;
  }
  return pct;
}
