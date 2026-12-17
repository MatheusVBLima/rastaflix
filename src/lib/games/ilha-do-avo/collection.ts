import { ENEMY_ARCHETYPES, EVOLUTIONS, MAP_DEFINITIONS, WEAPON_DEFINITIONS } from "./content";
import { MAP_IDS, type WeaponId } from "./types";

/**
 * Progressão permanente do Ovelhera Survivors. Nada aqui muda o poder do personagem:
 * são visuais, alternativas de início e registros de descoberta.
 *
 * As moedas ganhas não ficam gravadas. São calculadas a partir das partidas
 * verificadas, então não dá para ganhar moeda sem jogar. Só as compras são gravadas.
 */
export interface CollectionRun {
  run_id?: string | null;
  mode?: string | null;
  outcome?: string | null;
  start_map?: string | null;
  reached_map?: string | null;
  bosses_defeated?: number;
  score: number;
  verified?: boolean;
  loadout?: { weapons: { id: string; evolved: boolean }[] } | null;
  stats?: { damageTaken?: { source: string; amount: number }[] } | null;
}

export interface SkinDefinition {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly cost: number;
  /** Cores multiplicadas sobre as texturas originais (0xffffff = sem alteração) */
  readonly shirt: number;
  readonly shorts: number;
  readonly hair: number | null;
}

export const DEFAULT_SKIN_ID = "classico";

export const SKINS: readonly SkinDefinition[] = [
  {
    id: DEFAULT_SKIN_ID,
    name: "Clássico",
    description: "Camiseta amarela e short vermelho.",
    cost: 0,
    shirt: 0xffffff,
    shorts: 0xffffff,
    hair: null,
  },
  {
    id: "reggae",
    name: "Verde Reggae",
    description: "Camiseta verde.",
    cost: 300,
    shirt: 0x74ff74,
    shorts: 0xffffff,
    hair: null,
  },
  {
    id: "tangerina",
    name: "Tangerina",
    description: "Camiseta laranja e short escuro.",
    cost: 600,
    shirt: 0xff9050,
    shorts: 0x6a6a78,
    hair: null,
  },
  {
    id: "noite_de_live",
    name: "Noite de Live",
    description: "Camiseta vermelha e short preto.",
    cost: 1000,
    shirt: 0xff4a4a,
    shorts: 0x3c3c46,
    hair: null,
  },
  {
    id: "platinado",
    name: "Platinado",
    description: "O visual clássico, com o cabelo descolorido.",
    cost: 1500,
    shirt: 0xffffff,
    shorts: 0xffffff,
    hair: 0xe9dfc4,
  },
];

export function skinById(id: string | null | undefined): SkinDefinition {
  return SKINS.find((skin) => skin.id === id) ?? SKINS[0]!;
}

// O saldo e os preços existentes continuam na unidade menor (1 Sushi).
export const POINTS_PER_SUSHI = 1000;
export const SUSHI_PER_BRUTUS = 10;

export function snackAmounts(balance: number) {
  const brutus = Math.floor(balance / SUSHI_PER_BRUTUS);
  const sushi = balance % SUSHI_PER_BRUTUS;
  return { brutus, sushi };
}

export function formatSnacks(balance: number): string {
  const { brutus, sushi } = snackAmounts(balance);
  return [
    brutus > 0 && `${brutus.toLocaleString("pt-BR")} Brutus`,
    (sushi > 0 || !brutus) && `${sushi} ${sushi === 1 ? "Sushi" : "Sushis"}`,
  ].filter(Boolean).join(" e ");
}

export function sushiForScore(points: number) {
  return Math.floor(Math.max(0, points) / POINTS_PER_SUSHI);
}

/**
 * Moedas ganhas no histórico. A continuação no infinito repete os pontos da
 * campanha que a originou, então só conta o que foi feito a mais.
 */
export function coinsEarned(allRuns: CollectionRun[]): number {
  const runs = allRuns.filter((run) => run.verified !== false);
  const campaignScore = new Map<string, number>();
  for (const run of runs) {
    if (run.mode !== "endless" && run.run_id) campaignScore.set(run.run_id, run.score);
  }
  let coins = 0;
  for (const run of runs) {
    const base = run.mode === "endless" ? (campaignScore.get(run.run_id ?? "") ?? run.score) : 0;
    coins += sushiForScore(run.score - base);
  }
  return coins;
}

/** Armas liberadas como arma inicial: a Pedra, e toda arma cuja evolução já foi descoberta. */
export function unlockedStartWeapons(allRuns: CollectionRun[]): WeaponId[] {
  const unlocked = new Set<WeaponId>(["pedra"]);
  for (const run of allRuns) {
    if (run.verified === false) continue;
    for (const weapon of run.loadout?.weapons ?? []) {
      if (weapon.evolved && weapon.id in WEAPON_DEFINITIONS) unlocked.add(weapon.id as WeaponId);
    }
  }
  return (Object.keys(WEAPON_DEFINITIONS) as WeaponId[]).filter((id) => unlocked.has(id));
}

export interface BestiaryEntry {
  id: string;
  name: string;
  kind: "inimigo" | "chefe";
  /** Onde aparece (chefes) */
  place: string | null;
  discovered: boolean;
  defeated: boolean;
}

/**
 * Registro de inimigos e chefes. Um inimigo comum é descoberto quando acerta o herói;
 * um chefe, quando o jogador chega à luta (toma dano dele) ou passa da sua fase.
 */
export function computeBestiary(allRuns: CollectionRun[]): BestiaryEntry[] {
  const runs = allRuns.filter((run) => run.verified !== false);
  const sources = new Set<string>();
  const defeatedMaps = new Set<string>();
  for (const run of runs) {
    for (const hit of run.stats?.damageTaken ?? []) sources.add(hit.source);
    const start = run.start_map ? MAP_IDS.findIndex((id) => id === run.start_map) : 0;
    const reached = MAP_IDS.findIndex((id) => id === run.reached_map);
    if (start < 0 || reached < start) continue;
    // O treino não derrota retroativamente os chefes das fases puladas.
    const finished = run.mode === "endless" || run.outcome === "victory";
    const cleared = run.bosses_defeated ?? (reached - start + Number(finished));
    for (const map of MAP_IDS.slice(start, Math.min(reached + 1, start + cleared))) defeatedMaps.add(map);
  }

  const common: BestiaryEntry[] = Object.values(ENEMY_ARCHETYPES)
    .filter((enemy) => !enemy.isBoss)
    .map((enemy) => ({
      id: enemy.id,
      name: enemy.name,
      kind: "inimigo",
      place: null,
      discovered: sources.has(enemy.name) || sources.has(`${enemy.name} Enfurecido`),
      defeated: false,
    }));

  const bosses: BestiaryEntry[] = MAP_IDS.map((mapId) => {
    const map = MAP_DEFINITIONS[mapId];
    const defeated = defeatedMaps.has(mapId);
    return {
      id: `chefe_${mapId}`,
      name: map.bossDisplayName,
      kind: "chefe",
      place: map.name,
      discovered: defeated || sources.has(map.bossDisplayName),
      defeated,
    };
  });

  return [...common, ...bosses];
}

/** Texto de como liberar uma arma inicial ainda bloqueada. */
export function startWeaponRequirement(id: WeaponId): string {
  return `Descubra a evolução ${EVOLUTIONS[id].name}`;
}
