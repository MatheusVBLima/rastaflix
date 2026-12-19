import type { CueLevels } from "./audio";

export type GamePhase = "title" | "playing" | "levelup" | "paused" | "victory" | "gameover";

export type QualityLevel = "high" | "low";

export type MapId =
  | "ilha_avo_romeno"
  | "coronel_fabriciano"
  | "rio_de_janeiro"
  | "curitiba"
  | "sao_luis";

export type WeaponId =
  | "pedra"
  | "surto"
  | "engrossar_voz"
  | "professor_maconha"
  | "chuva_tempero"
  | "esculacho"
  | "cadeira"
  | "bilu"
  | "raid"
  | "muro"
  | "brasao"
  | "bot_live";

export type PassiveId =
  | "velocidade_rasta"
  | "estoque_redbull"
  | "ima_xp"
  | "hype_live"
  | "capacete"
  | "conhecimento"
  | "plateia"
  | "corte"
  | "pano"
  | "teclado";

/** Combinações de armas que dão um bônus extra quando ambas estão na build. */
export type SynergyId =
  | "cantinho_fechado"
  | "frequencia_alien"
  | "pedrada_sonica"
  | "sazon_explosivo"
  | "esculacho_viral"
  | "tropa_nobre";

/** Modificadores aplicados às elites da horda (a partir de 90 s de partida). */
export type EliteModifierId = "blindado" | "frenetico" | "vampirico" | "explosivo" | "escudo_aura";

export type EnemyArchetypeId =
  | "evostt"
  | "lucas_podolski"
  | "shady"
  | "surskity"
  | "tecladista"
  | "pastor_binaldo"
  | "marcao"
  | "paraiba"
  | "fubass"
  | "evangelion"
  | "zkug"
  | "morango";

/** Golpe exclusivo de cada chefe de fase. A Morango alterna entre todos. */
export type BossSpecialKind = "cruz" | "reforcos" | "falta" | "overclock";

export type PickupKind = "chest" | "xp_small" | "xp_medium" | "xp_big" | "redbull" | "magnet" | "fechar_live";

export interface MapDefinition {
  readonly id: MapId;
  readonly order: number;
  readonly name: string;
  readonly subtitle: string;
  readonly stateLabel: string;
  readonly description: string;
  readonly landmarks: readonly string[];
  readonly playableRadius: number;
  readonly difficultyMultiplier: number;
  readonly maxEnemiesBase: number;
  readonly bossSpawnSecond: number;
  readonly bossArchetypeId: EnemyArchetypeId;
  readonly bossDisplayName: string;
  readonly bossTitle: string;
  /** Golpe exclusivo do chefe: nome e como o jogador responde a ele. */
  readonly bossSignature: { readonly name: string; readonly counter: string };
  readonly isFinalStage: boolean;
  readonly nextMapId: MapId | null;
  readonly skyColor: number;
  readonly fogColor: number;
  readonly fogDensity: number;
  readonly sunColor: number;
  readonly sunIntensity: number;
  readonly hemiSkyColor: number;
  readonly hemiGroundColor: number;
  readonly accentColor: string;
}

export interface WeaponDefinition {
  readonly id: WeaponId;
  readonly name: string;
  readonly shortName: string;
  readonly tagline: string;
  readonly color: string;
  readonly accentHex: number;
  readonly maxLevel: number;
  readonly levelDescriptions: readonly string[];
}

export interface PassiveDefinition {
  readonly id: PassiveId;
  readonly name: string;
  readonly shortName: string;
  readonly tagline: string;
  readonly color: string;
  readonly maxLevel: number;
  readonly levelDescriptions: readonly string[];
}

export interface EnemyArchetypeDefinition {
  readonly id: EnemyArchetypeId;
  readonly name: string;
  readonly title?: string;
  readonly isBoss: boolean;
  readonly role: "chaser" | "bruiser" | "tank" | "skirmisher" | "support" | "boss";
  readonly baseHp: number;
  readonly speed: number;
  readonly damage: number;
  readonly radius: number;
  readonly xpValue: number;
  readonly scoreValue: number;
  readonly primaryColor: number;
  readonly secondaryColor: number;
  readonly accentColor: number;
  readonly scale: number;
  readonly minSpawnSecond: number;
  readonly spawnWeight: number;
  readonly rangedCooldown?: number;
  readonly rangedDistance?: number;
}

export interface UpgradeChoice {
  readonly kind: "weapon" | "passive" | "evolution";
  readonly id: WeaponId | PassiveId;
  readonly name: string;
  readonly tagline: string;
  readonly description: string;
  readonly color: string;
  readonly currentLevel: number;
  readonly nextLevel: number;
  readonly maxLevel: number;
  readonly isNew: boolean;
}

export interface EquippedSlotSnapshot {
  readonly evolved?: boolean;
  readonly id: WeaponId | PassiveId;
  readonly name: string;
  readonly shortName: string;
  readonly level: number;
  readonly maxLevel: number;
  readonly color: string;
  readonly kind: "weapon" | "passive";
}

export interface BossHudSnapshot {
  readonly specials: number | null;
  readonly guardTotal?: number;
  readonly enraged?: boolean;
  readonly id: EnemyArchetypeId;
  readonly name: string;
  readonly title: string;
  readonly hp: number;
  readonly maxHp: number;
  readonly tier: number;
  readonly isFinalBoss: boolean;
}

export interface FloatingBanner {
  readonly id: number;
  readonly text: string;
  readonly tone: "boss" | "pickup" | "wave" | "info";
}

export interface DamageNumberSnapshot {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly kind: "normal" | "crit" | "heal" | "player";
  readonly alpha: number;
}

export interface MinimapMarker {
  readonly nx: number; // -1..1 relativo ao mapa
  readonly nz: number; // -1..1 relativo ao mapa
  readonly kind: "chest" | "landmark" | "redbull" | "boss" | "portal";
  readonly label?: string;
}

export interface MinimapSnapshot {
  readonly playerNx: number;
  readonly playerNz: number;
  readonly markers: MinimapMarker[];
}

export interface PortalSnapshot {
  readonly active: boolean;
  readonly targetMapName: string;
  readonly distance: number;
}

export const MAP_IDS = [
  "ilha_avo_romeno",
  "coronel_fabriciano",
  "rio_de_janeiro",
  "curitiba",
  "sao_luis",
] as const satisfies readonly MapId[];

/** Incrementar sempre que uma mudança de regras tornar pontuações incomparáveis. */
export const RULES_VERSION = 1;

export type RunMode = "campaign" | "endless";
export type DifficultyId = "normal" | "hard" | "nightmare";
export const DIFFICULTY_IDS = ["normal", "hard", "nightmare"] as const satisfies readonly DifficultyId[];

export interface DifficultyDefinition {
  readonly id: DifficultyId;
  readonly label: string;
  readonly description: string;
  readonly enemyHp: number;
  readonly enemyDamage: number;
  readonly enemySpeed: number;
  readonly spawnRate: number;
  /** Multiplicador da pontuação final: mais risco, mais pontos */
  readonly scoreMultiplier: number;
}
export type RunOutcome = "victory" | "defeat" | "abandoned";

export interface RunLoadout {
  readonly weapons: { id: WeaponId; level: number; evolved: boolean }[];
  readonly passives: { id: PassiveId; level: number }[];
}

export interface RunStats {
  /** Nós da Árvore de Habilidades aplicados na partida (vazio em modos de regras fixas). */
  readonly skills?: import("./skillTree").SkillNodeId[];
  /** Mutadores de desafio ativos na partida (vazio em modos de regras fixas). */
  readonly mutators?: import("./mutators").MutatorId[];
  readonly elitesDefeated?: number;
  readonly synergiesTriggered?: SynergyId[];
  readonly hero?: import("./progression").Hero;
  readonly talent?: import("./progression").Talent;
  /** Dano causado por habilidade (id da arma, ou "fechar_live"), maior primeiro */
  readonly damageDealt: { id: string; amount: number }[];
  /** Dano recebido por origem (nome do inimigo ou do golpe), maior primeiro */
  readonly damageTaken: { source: string; amount: number }[];
  readonly chestsOpened: number;
  /** Chefes derrotados sem o herói tomar dano durante a luta */
  readonly flawlessBosses: number;
  readonly minibossesDefeated: number;
  readonly objectivesCompleted: number;
}

/** Objetivo secundário opcional da fase, mostrado no HUD enquanto ativo. */
export interface ObjectiveSnapshot {
  readonly label: string;
  /** 0 a 1 */
  readonly progress: number;
  readonly secondsLeft: number;
  readonly distance: number;
  readonly angle: number;
  readonly inside: boolean;
}

export interface RunSummary {
  /** ID estável da partida; a continuação no infinito mantém o mesmo. */
  readonly runId: string;
  readonly rulesVersion: number;
  readonly mode: RunMode;
  readonly outcome: RunOutcome;
  readonly startMapId: MapId;
  readonly mapId: MapId;
  readonly loadout: RunLoadout;
  readonly stats: RunStats;
  readonly difficulty: DifficultyId;
  /** Semana do desafio semanal ("2026-W51"), ou null em partidas livres */
  readonly challengeWeek: string | null;
  /** Arma com que a partida começou */
  readonly startWeapon: WeaponId;
  readonly score: number;
  readonly kills: number;
  readonly level: number;
  readonly survivalSeconds: number;
  readonly bossesDefeated: number;
  readonly weaponsUsed: string[];
  readonly defeatedBy: string;
  readonly mapName: string;
  readonly victory: boolean;
  readonly seed: number;
}

/** Incrementar quando o formato do salvamento mudar; saves antigos são descartados. */
export const SAVE_VERSION = 1;

export interface BossProgress {
  bossState: "chase" | "telegraph_dash" | "dash" | "casting" | "telegraph_burst" | "telegraph_special" | "recovery";
  bossStateTimer: number;
  dashDirX: number;
  dashDirZ: number;
  bossMoveToggle: boolean;
  sequenceStep?: number;
  attackCount: number;
  specialKind: BossSpecialKind | null;
  specialIndex: number;
  overclockTimer: number;
  overclockShot: number;
  faltaShotsLeft?: number;
  faltaShotTimer?: number;
  brickGapOffset?: number;
  cruzSecondTimer?: number;
  cruzBaseAngle?: number;
}

export interface SavedEnemy {
  readonly entityId?: number;
  readonly boss?: BossProgress;
  readonly vx?: number;
  readonly vz?: number;
  readonly slowTimer?: number;
  readonly slowFactor?: number;
  readonly archetypeId: EnemyArchetypeId;
  readonly isBoss: boolean;
  readonly isFinalBoss: boolean;
  readonly displayName: string;
  readonly displayTitle: string;
  readonly bossTier: number;
  readonly baseScale: number;
  readonly x: number;
  readonly z: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly speed: number;
  readonly damage: number;
  readonly radius: number;
  readonly attackCooldown: number;
  readonly isMiniboss?: boolean;
  readonly isElite?: boolean;
  readonly eliteMod?: EliteModifierId;
  readonly hasteRemaining?: number;
}

export interface SavedPickup {
  readonly kind: PickupKind;
  readonly x: number;
  readonly z: number;
  readonly xpValue: number;
  readonly magnetized: boolean;
  readonly landmark?: string;
}

export interface CombatSnapshot {
  reviveUsed?: boolean;
  mapEventDone?: boolean;
  elitesDefeated?: number;
  synergiesTriggered?: SynergyId[];
  nextId: number;
  invuln: number;
  idle: number;
  anchorX?: number;
  anchorZ?: number;
  campSeconds?: number;
  hits: number;
  chilled: number;
  echo: number;
  combo: number;
  comboTime: number;
  said: string[];
  objective?: { label: string; x: number; z: number; radius: number; held: number; timeLeft: number };
  shots: {
    kind: "pedra" | "esculacho" | "engrossar_voz"; x: number; y: number; z: number;
    vx: number; vz: number; damage: number; radius: number; knockback: number; life: number;
    volley?: import("./combatBalance").Volley;
    pierceLeft: number; bouncesLeft: number; hitIds: number[]; targetEnemyId: number | null; speed: number;
    viral?: boolean;
  }[];
  bolts: {
    x: number; z: number; vx: number; vz: number; damage: number; radius: number; life: number;
    sourceName: string; color: number; art?: EnemyArchetypeId;
  }[];
  clouds: {
    kind: "professor_maconha"; followsPlayer: boolean; x: number; z: number;
    radius: number; damagePerTick: number; slowFactor: number; tickTimer: number; life: number; maxLife: number;
  }[];
  meteors: { x: number; z: number; radius: number; damage: number; delay: number; elapsed: number }[];
  dangers: {
    x: number; z: number; radius: number; damage: number; source: string; duration: number; time: number; ice: boolean;
  }[];
}

/** Campos opcionais preservam os saves anteriores à retomada de combate. */
export interface SavedRun {
  /** Nós da Árvore de Habilidades fixados no início da partida. */
  readonly skills?: import("./skillTree").SkillNodeId[];
  /** Mutadores de desafio ativos na partida. */
  readonly mutators?: import("./mutators").MutatorId[];
  readonly combat?: CombatSnapshot;
  readonly version: number;
  readonly rulesVersion: number;
  readonly savedAt: number;
  readonly runId: string;
  readonly seed: number;
  readonly rngState: number;
  readonly fxRngState: number;
  readonly rewardsState: number;
  /** Fase em que a partida reabre. Uma partida salva "jogando" reabre pausada. */
  readonly phase: "paused" | "levelup" | "victory";
  readonly mapId: MapId;
  readonly startMapId: MapId;
  readonly elapsedSeconds: number;
  readonly stageElapsedSeconds: number;
  readonly wave: number;
  readonly score: number;
  readonly kills: number;
  readonly bossesDefeated: number;
  readonly stageBossSpawned: boolean;
  readonly endlessMode: boolean;
  readonly endlessBossTimer: number;
  readonly bossTierCounter: number;
  readonly spawnTimer: number;
  readonly worldRedBullTimer: number;
  readonly nextDanger: number;
  readonly player: {
    readonly x: number;
    readonly z: number;
    readonly facing: number;
    readonly hp: number;
    readonly maxHp: number;
    readonly xp: number;
    readonly level: number;
    readonly xpToNext: number;
    readonly redBullBoostTimer: number;
    readonly lastDamageSource: string;
  };
  readonly weapons: [WeaponId, number][];
  readonly passives: [PassiveId, number][];
  readonly evolutions: WeaponId[];
  readonly weaponCooldowns: [WeaponId, number][];
  readonly upgradeChoices: UpgradeChoice[];
  readonly damageDealt?: [string, number][];
  readonly damageTaken?: [string, number][];
  readonly rerollsLeft?: number;
  readonly banishesLeft?: number;
  readonly banished?: (WeaponId | PassiveId)[];
  readonly difficulty?: DifficultyId;
  readonly challengeWeek?: string | null;
  readonly startWeapon?: WeaponId;
  readonly endlessBossKills?: number;
  readonly stageMinibossSpawned?: boolean;
  readonly stageObjectiveDone?: boolean;
  readonly counters?: { chests: number; flawless: number; minibosses: number; objectives: number };
  readonly enemies: SavedEnemy[];
  readonly pickups: SavedPickup[];
  readonly portal: { readonly x: number; readonly z: number } | null;
  /** Resumo usado para registrar a partida como abandonada se o jogador descartá-la. */
  readonly abandonSummary: RunSummary;
}

export interface HudSnapshot {
  readonly hero: import("./progression").Hero;
  readonly talent: import("./progression").Talent;
  readonly startWeapon: WeaponId;
  readonly startMapId?: MapId;
  readonly bossRush: boolean;
  readonly trial: Readonly<import("./heroTrial").TrialStats> | null;
  readonly phase: GamePhase;
  readonly mapId: MapId;
  readonly mapName: string;
  readonly mapOrder: number;
  readonly totalMaps: number;
  readonly stageElapsedSeconds: number;
  readonly bossCountdownSeconds: number | null;
  readonly hp: number;
  readonly maxHp: number;
  readonly xp: number;
  readonly xpToNext: number;
  readonly level: number;
  readonly score: number;
  readonly kills: number;
  readonly wave: number;
  readonly elapsedSeconds: number;
  readonly bossesDefeated: number;
  readonly redBullBoostRemaining: number;
  readonly weapons: EquippedSlotSnapshot[];
  readonly passives: EquippedSlotSnapshot[];
  readonly upgradeChoices: UpgradeChoice[];
  readonly rerollsLeft: number;
  readonly banishesLeft: number;
  readonly banished: (WeaponId | PassiveId)[];
  readonly difficulty: DifficultyId;
  readonly challengeWeek: string | null;
  readonly objective: ObjectiveSnapshot | null;
  readonly boss: BossHudSnapshot | null;
  readonly miniboss?: { readonly name: string; readonly hp: number; readonly maxHp: number } | null;
  readonly activeSynergies?: SynergyId[];
  readonly reviveReady?: boolean;
  readonly activeSkillCount?: number;
  readonly mutators?: import("./mutators").MutatorId[];
  readonly accessibility?: import("./accessibility").AccessibilitySettings;
  readonly portal: PortalSnapshot | null;
  readonly minimap: MinimapSnapshot;
  readonly speech: {
    speaker: string;
    line: string;
    kind: "dialogue" | "skill" | "clear";
    /** Posição da cabeça do chefe em % da arena. Ausente após sua derrota. */
    anchor?: { x: number; y: number; feetY: number };
  } | null;
  readonly banner: FloatingBanner | null;
  readonly damageNumbers: DamageNumberSnapshot[];
  readonly summary: RunSummary | null;
  readonly seed: number;
  readonly treasure: { label: string; distance: number; angle: number } | null;
  readonly combo: number;
  readonly comboRemaining: number;
  readonly hurt: number;
  readonly music: number;
  readonly effects: number;
  readonly cueLevels: CueLevels;
  readonly enemyCount: number;
  readonly quality: QualityLevel;
  readonly muted: boolean;
  readonly needsAudioGesture: boolean;
}

export const GAME_SLUG = "ilha-do-avo-romeno";
export const ARENA_PLAYABLE_RADIUS = 96;
export const ISLAND_VISUAL_RADIUS = 108;
