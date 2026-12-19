import * as THREE from "three";
import { AreaEffects } from "./areaEffects";
import {
  bossHealth, bossRushHealth, bossVulnerability, buildPressure, completedSpecials,
  eliteHit, eliteModifierChance, eligibleEliteModifiers, endlessBossDelay, endlessBossMap,
  endlessCcResist, endlessDamageMult, endlessHpMult, endlessSlowFloor, endlessSpeedMult,
  guardSpecialsForStage, hordeHealth, knockbackFactor, RED_BOY_REGEN,
  spawnInterval, wavePace, WAVE_SECONDS, weaponCooldown, type Volley,
} from "./combatBalance";
import { computeSkillBonuses, sanitizeSkillNodes, type SkillBonuses, type SkillNodeId } from "./skillTree";
import { loadAccessibilitySettings, sanitizeAccessibilitySettings, type AccessibilitySettings } from "./accessibility";
import { sanitizeMutators, type MutatorId } from "./mutators";
import { HERO_TRIAL, createTrialWaves, type TrialStats, type TrialOutcome } from "./heroTrial";
import { HEROES, restoreHero, TALENTS, type Hero, type Talent } from "./progression";
import { bossRushRules, ELITES, MAP_EXCLUSIVE_EVENTS, chestReward, stageEvent } from "./stageEvents";
import { PATTERNS, volley } from "./bossPatterns";
import { ProceduralAudio, type AudioChannel, type SoundCue } from "./audio";
import {
  HORDE_BY_MAP,
  ENEMY_ARCHETYPES,
  EVOLUTIONS,
  EVOLUTION_LIMIT,
  BANISHES_PER_RUN,
  DIFFICULTIES,
  MINIBOSS_TIME_FRACTION,
  OBJECTIVE_HOLD_SECONDS,
  OBJECTIVE_START_SECOND,
  OBJECTIVE_TIME_LIMIT,
  REROLLS_PER_RUN,
  PASSIVE_REQUIRED,
  PASSIVE_LIMIT,
  WEAPON_LIMIT,
  MAP_DEFINITIONS,
  MAP_LIST,
  PASSIVE_DEFINITIONS,
  PASSIVE_LIST,
  PLAYER_BASE_STATS,
  SYNERGIES,
  WEAPON_DEFINITIONS,
  WEAPON_LIST,
  xpRequiredForLevel,
} from "./content";
import { buildMapScene, createSkyTexture, WORLD_TILE, type BuiltMapScene } from "./maps";
import {
  createEnemyRig,
  createOvelheraRig,
  createPickupMesh,
  createStagePortalMesh,
  SharedAssetLibrary,
  type EnemyRig,
  type ObstacleCollider,
  type PlayerRig,
} from "./models";
import { MORANGO_LINES, OVELHERA, RUN_STORY, STAGE_STORY } from "./lore";
import { createSeededRandom, generateRunSeed, type SeededRng } from "./rng";
import { RULES_VERSION, SAVE_VERSION } from "./types";
import type {
  BossHudSnapshot,
  BossSpecialKind,
  DifficultyId,
  DamageNumberSnapshot,
  EliteModifierId,
  EnemyArchetypeId,
  BossProgress,
  CombatSnapshot,
  EquippedSlotSnapshot,
  FloatingBanner,
  GamePhase,
  HudSnapshot,
  MapDefinition,
  MapId,
  MinimapMarker,
  PassiveId,
  PickupKind,
  PortalSnapshot,
  QualityLevel,
  RunSummary,
  SavedRun,
  SynergyId,
  UpgradeChoice,
  WeaponId,
} from "./types";

interface EnemyInstance extends BossProgress {
  readonly id: number;
  readonly archetypeId: EnemyArchetypeId;
  readonly isBoss: boolean;
  readonly isFinalBoss: boolean;
  /** Inimigo de elite da fase: não é chefe, mas rende recompensa própria */
  readonly isMiniboss: boolean;
  readonly isElite?: boolean;
  readonly eliteMod?: EliteModifierId;
  readonly displayName: string;
  readonly displayTitle: string;
  readonly bossTier: number;
  readonly baseScale: number;
  readonly rig: EnemyRig;
  x: number;
  z: number;
  vx: number;
  vz: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  radius: number;
  hitFlash: number;
  isFlashing: boolean;
  hasteRemaining?: number;
  slowTimer: number;
  slowFactor: number;
  rattledTimer?: number;
  markedTimer?: number;
  vampiricTimer?: number;
  animPhase: number;
  squashTimer: number;
  attackCooldown: number;
  telegraphMesh: THREE.Object3D | null;
  cruzTelegraphMesh?: THREE.Object3D | null;
}

type PlayerProjectile = Omit<CombatSnapshot["shots"][number], "hitIds"> & {
  mesh: THREE.Object3D;
  hitIds: Set<number>;
};
type EnemyProjectile = CombatSnapshot["bolts"][number] & { mesh: THREE.Mesh; isBossSpecial?: boolean };
type HazardZone = CombatSnapshot["clouds"][number];
type MeteorStrike = CombatSnapshot["meteors"][number] & { volley?: Volley };

interface BrasaoOrbiter {
  mesh: THREE.Mesh;
  angleOffset: number;
  hitCooldowns: Map<number, number>;
}

interface BotDrone {
  mesh: THREE.Group;
  x: number;
  z: number;
  life: number;
  fireTimer: number;
  damage: number;
  fireInterval: number;
  evolved: boolean;
}

interface ScheduledMapEventStep {
  delay: number;
  run: () => void;
}

interface DangerZone {
  duration: number;
  ice: boolean;
  hitsMobs?: boolean;
  marker: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  fill: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  time: number;
  radius: number;
  damage: number;
  source: string;
}

interface ShockwaveVfx {
  readonly mesh: THREE.Mesh;
  maxRadius: number;
  elapsed: number;
  duration: number;
}

interface ParticleVfx {
  readonly mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface PickupInstance {
  readonly id: number;
  readonly kind: PickupKind;
  readonly mesh: THREE.Group;
  x: number;
  z: number;
  xpValue: number;
  age: number;
  magnetized: boolean;
  landmark?: string;
}

interface FloatingDamageEntry {
  readonly id: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  text: string;
  kind: "normal" | "crit" | "heal" | "player";
  life: number;
  maxLife: number;
}

interface StageObjective {
  readonly ring: THREE.Mesh;
  readonly fill: THREE.Mesh;
  readonly label: string;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  held: number;
  timeLeft: number;
}

interface ActivePortal {
  readonly mesh: THREE.Group;
  readonly x: number;
  readonly z: number;
  readonly nextMapId: MapId;
  readonly nextMapName: string;
  delay: number;
}

const BASE_CAMERA_FOV = 28;
/** Alcance do minimapa-radar (unidades de mundo do centro até a borda do radar). */
const MINIMAP_RANGE = 120;
/** Projéteis inimigos somem quando ficam mais longe que isso do jogador. */
const PROJECTILE_DESPAWN_DIST = 70;
/**
 * As fases ficaram ~3x mais longas (mapa infinito). A dificuldade escala com
 * elapsedSeconds * este fator, pra curva não estourar no meio da corrida.
 */
const DIFFICULTY_TIME_SCALE = 0.5;

/** Posição da cópia de `v` (no bloco que se repete) mais perto de `ref`. */
function nearestTileCopy(v: number, ref: number): number {
  return v + WORLD_TILE * Math.round((ref - v) / WORLD_TILE);
}
/** Intervalo do salvamento automático durante o jogo (segundos reais). */
const AUTOSAVE_INTERVAL = 15;
/** Golpe exclusivo de cada chefe. A Morango percorre todos, na ordem das fases. */
const BOSS_SPECIALS: Partial<Record<EnemyArchetypeId, BossSpecialKind>> = {
  evostt: "cruz",
  lucas_podolski: "reforcos",
  shady: "falta",
  surskity: "overclock",
};
const MORANGO_SPECIAL_ORDER: readonly BossSpecialKind[] = ["cruz", "reforcos", "falta", "overclock"];
const BOSS_SPECIAL_TELEGRAPH: Record<BossSpecialKind, number> = {
  cruz: 1.05,
  reforcos: 1.1,
  falta: 1.0,
  overclock: 0.85,
};
/** Segundos parado até a horda passar a mirar o herói sem trégua. */
const IDLE_GRACE_SECONDS = 8;
/** No infinito, cada chefe derrotado deixa os inimigos seguintes mais fortes. */
const ENDLESS_HP_STEP = 0.045;
const ENDLESS_DAMAGE_STEP = 0.022;
const ENDLESS_STEP_CAP = 30;
const MAX_PARTICLES_HIGH = 95;
const MAX_PARTICLES_LOW = 36;
const MAX_DAMAGE_NUMBERS = 22;
const SPATIAL_CELL_SIZE = 4;

export class IlhaDoAvoEngine {
  private readonly container: HTMLElement;
  private readonly onSnapshot: (snapshot: HudSnapshot) => void;
  /** Recebe o salvamento atual, ou null quando a partida termina e o save deve sumir. */
  private readonly onPersist?: (save: SavedRun | null, reason: "auto" | "checkpoint") => boolean;
  private autosaveAccum = 0;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly lib: SharedAssetLibrary;
  private readonly audio: ProceduralAudio;
  private playerRig: PlayerRig;
  private skin: { id?: string; shirt: number; shorts: number; hair: number | null } = {
    shirt: 0xffffff,
    shorts: 0xffffff,
    hair: null,
  };
  private accessibility: AccessibilitySettings = loadAccessibilitySettings();
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly fillLight = new THREE.DirectionalLight(0xfff4de, 1);
  private readonly reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  private currentMapId: MapId = "ilha_avo_romeno";
  private mapScene!: BuiltMapScene;
  /** 3 cópias do bloco do mapa; junto com o original cobrem a vista do jogador. */
  private mapTileCopies: THREE.Group[] = [];
  /** Pares [original, cópia] dos objetos animados pra espelhar o transform. */
  private animatedCopyPairs: Array<[THREE.Object3D, THREE.Object3D]> = [];
  private activePortal: ActivePortal | null = null;

  private rng: SeededRng;
  private fxRng = createSeededRandom(1);
  private rewards = createSeededRandom(1);
  private combo = 0;
  private comboTime = 0;
  private rafId = 0;
  private lastFrameTime = 0;
  private hudEmitAccum = 0;
  private disposed = false;

  // Estado da run
  private phase: GamePhase = "title";
  private quality: QualityLevel = "high";
  private elapsedSeconds = 0;
  private stageElapsedSeconds = 0;
  private visualTime = 0;
  private wave = 1;
  private score = 0;
  private kills = 0;
  private bossesDefeated = 0;
  private stageBossSpawned = false;
  private endlessMode = false;
  private runId = "";
  private runStartMapId: MapId = "ilha_avo_romeno";
  private endlessBossTimer = 110;
  private bossTierCounter = 0;
  private nextEntityId = 1;
  private nextBannerId = 1;
  private nextDamageId = 1;
  private spawnTimer = 0.5;
  private worldRedBullTimer = 20;

  // Estado do jogador
  private playerX = 0;
  private playerZ = 0;
  private playerFacing = 0;
  private playerHp: number = PLAYER_BASE_STATS.maxHp;
  private playerMaxHp: number = PLAYER_BASE_STATS.maxHp;
  private playerXp = 0;
  private playerLevel = 1;
  private playerXpToNext = xpRequiredForLevel(1);
  private playerInvulnTimer = 0;
  private playerHitFlash = 0;
  private playerRunCycle = 0;
  private redBullBoostTimer = 0;
  private lastDamageSource = "Horda da Cidade";

  // Armas e passivas
  private evolutions = new Set<WeaponId>();
  private surtoEcho = 0;
  private weapons = new Map<WeaponId, number>();
  private passives = new Map<PassiveId, number>();
  private weaponCooldowns = new Map<WeaponId, number>();
  private upgradeChoices: UpgradeChoice[] = [];
  /** Dano causado por habilidade e dano recebido por origem, para a análise pós-partida. */
  private startWeapon: WeaponId = "pedra";
  private idleSeconds = 0;
  private anchorX = 0;
  private anchorZ = 0;
  private campSeconds = 0;
  private bossGuardBrokenShown = false;
  private bossEnrageShown = false;
  private pendingAutoSave: ReturnType<typeof setTimeout> | null = null;
  private activeSkills: SkillNodeId[] = [];
  private skillBonuses: SkillBonuses = computeSkillBonuses([]);
  private activeMutators: MutatorId[] = [];
  private mutatorSet = new Set<MutatorId>();
  private reviveUsed = false;
  private stageMapEventDone = false;
  private elitesDefeated = 0;
  private synergiesTriggered = new Set<SynergyId>();
  private lastTemperoDetonation = -99;
  private surtoCdRefund = 0;
  private brasaoActiveTime = 0;
  private brasaoAngle = 0;
  private brasaoInterceptCd = 0;
  private brasaoOrbiters: BrasaoOrbiter[] = [];
  private brasaoHalo: THREE.Mesh | null = null;
  private bots: BotDrone[] = [];
  private mapEventSteps: ScheduledMapEventStep[] = [];
  private endlessBossKills = 0;
  private difficulty: DifficultyId = "normal";
  private hero: Hero = "ovelhera";
  private previewRotation = 0;
  private preparing = false;
  private talent: Talent = "neutro";
  private bossRush = false;
  private trial: TrialStats | null = null;
  private trialWaves = createTrialWaves();
  private readonly spawnTrialEnemy = (id: EnemyArchetypeId, distance: number, angle: number) =>
    this.spawnCommonEnemy(distance, angle, id);

  private get temporaryRun() {
    return this.bossRush || this.trial !== null;
  }

  private challengeWeek: string | null = null;
  private stageMinibossSpawned = false;
  private stageObjectiveDone = false;
  private objective: StageObjective | null = null;
  /** Vezes que o herói tomou dano desde que o chefe atual apareceu. */
  private hitsDuringBoss = 0;
  private counters = { chests: 0, flawless: 0, minibosses: 0, objectives: 0 };
  private rerollsLeft = REROLLS_PER_RUN;
  private banishesLeft = BANISHES_PER_RUN;
  /** Melhorias banidas nesta partida: não voltam a aparecer nas cartas. */
  private banished = new Set<WeaponId | PassiveId>();
  private damageDealt = new Map<string, number>();
  private damageTaken = new Map<string, number>();
  private summary: RunSummary | null = null;
  private banner: FloatingBanner | null = null;
  private bannerTimer = 0;
  private readingIntro = false;
  private speech: HudSnapshot["speech"] = null;
  private speechTimer = 0;
  private clearShoutTimer = 0;
  private nextSkillShout = 0;
  private said = new Set<string>();

  // Entidades ativas
  private enemies: EnemyInstance[] = [];
  private playerProjectiles: PlayerProjectile[] = [];
  private enemyProjectiles: EnemyProjectile[] = [];
  private zones: HazardZone[] = [];
  private areaEffects?: AreaEffects;
  private meteors: MeteorStrike[] = [];
  private dangers: DangerZone[] = [];
  private nextDanger = 55;
  private chilled = 0;
  private moveVelocity = { x: 0, z: 0 };
  private shockwaves: ShockwaveVfx[] = [];
  private particles: ParticleVfx[] = [];
  private pickups: PickupInstance[] = [];
  private hordeBatches = new Map<string, THREE.InstancedMesh>();
  private readonly visibleArea = new THREE.Frustum();
  private readonly projectionView = new THREE.Matrix4();
  private readonly mobBounds = new THREE.Sphere(new THREE.Vector3(), 3.5);
  private gemBatches = new Map<PickupKind, THREE.InstancedMesh>();
  private damageEntries: FloatingDamageEntry[] = [];

  // Spatial hash reutilizável para separação O(N) de 200+ mobs
  private readonly spatialGrid = new Map<number, EnemyInstance[]>();

  // Game feel
  private hitstopRemaining = 0;
  private timeScale = 1;

  // Input
  private keys = new Set<string>();
  private virtualMoveX = 0;
  private virtualMoveZ = 0;

  private readonly tmpVec = new THREE.Vector3();
  private readonly resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    onSnapshot: (snapshot: HudSnapshot) => void,
    onPersist?: (save: SavedRun | null, reason: "auto" | "checkpoint") => boolean
  ) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.onPersist = onPersist;
    this.rng = createSeededRandom(generateRunSeed());
    this.audio = new ProceduralAudio(() => {
      if (!this.disposed) this.emitSnapshot(true);
    });
    this.lib = new SharedAssetLibrary();
    this.applyAccessibilityMaterials();

    // Evita renderizar um segundo mapa de sombras a cada quadro em dispositivos touch.
    const compactTouch = window.matchMedia("(pointer: coarse) and (hover: none)").matches;
    this.quality = compactTouch ? "low" : "high";
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(compactTouch ? 1 : Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.shadowMap.enabled = !compactTouch;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    this.renderer.domElement.addEventListener("webglcontextlost", this.handleContextLost, false);
    this.renderer.domElement.addEventListener("webglcontextrestored", this.handleContextRestored, false);
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(BASE_CAMERA_FOV, width / height, 0.5, 360);
    this.renderer.setSize(width, height, false);

    this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x92400e, 0.95);
    this.scene.add(this.hemiLight, this.fillLight);
    this.fillLight.position.set(-0.3, 0.16, 1);

    this.sunLight = new THREE.DirectionalLight(0xfff7ed, 1.65);
    this.sunLight.position.set(24, 40, 20);
    this.sunLight.castShadow = !compactTouch;
    this.sunLight.shadow.mapSize.set(1536, 1536);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 125;
    const d = 27;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00023;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.playerRig = createOvelheraRig(this.lib);
    this.scene.add(this.playerRig.root);

    this.loadMap("ilha_avo_romeno");

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    window.addEventListener("keydown", this.handleKeyDown, { passive: false });
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleWindowBlur);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);

    this.initDefaultLoadout();
    if (!document.hidden && !this.audio.isMuted() && this.audio.getVolume("music") > 0) {
      this.audio.unlock();
    }
    this.emitSnapshot(true);

    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  // =========================================================================
  // API Pública
  // =========================================================================

  setReadingIntro(reading: boolean): void {
    this.readingIntro = reading;
    if (reading) {
      this.keys.clear();
      this.setVirtualMove(0, 0);
    }
  }

  selectMap(mapId: MapId): void {
    if (this.phase !== "title" || this.currentMapId === mapId) return;
    this.loadMap(mapId);
    this.emitSnapshot(true);
  }

  private equipHero(hero: Hero, talent: Talent) {
    const next = restoreHero(hero);
    if (next !== this.hero) {
      this.removeObject(this.playerRig.root);
      this.playerRig = createOvelheraRig(this.lib, next);
      this.scene.add(this.playerRig.root);
      this.hero = next;
      this.applySkin();
    }
    this.talent = Object.hasOwn(TALENTS, talent) ? talent : "neutro";
  }

  previewHero(hero: Hero, preparing = false) {
    if (this.phase !== "title") return;
    this.preparing = preparing;
    this.previewRotation = 0;
    this.equipHero(hero, "neutro");
  }

  turnPreview(direction: -1 | 1) {
    if (this.phase === "title" && this.preparing) this.previewRotation += direction * Math.PI / 4;
  }

  startNewRun(
    mapId?: MapId,
    options: {
      seed?: number;
      difficulty?: DifficultyId;
      challengeWeek?: string | null;
      startWeapon?: WeaponId;
      bossRush?: boolean;
      trial?: boolean;
      hero?: Hero;
      talent?: Talent;
      skills?: SkillNodeId[];
      mutators?: MutatorId[];
    } = {}
  ): void {
    if (options.trial) {
      mapId = HERO_TRIAL.map;
      options = { hero: options.hero, startWeapon: options.startWeapon, trial: true, seed: HERO_TRIAL.seed };
    }
    this.trial = options.trial ? { peakCombo: 0, damage: 0, outcome: null } : null;
    this.trialWaves = createTrialWaves();
    this.bossRush = !!options.bossRush;
    const customSeed = this.bossRush ? bossRushRules().seed : options.seed;
    const fixed = this.bossRush || !!options.challengeWeek;
    this.equipHero(fixed ? "ovelhera" : options.hero ?? "ovelhera", fixed ? "neutro" : options.talent ?? "neutro");
    this.startWeapon = fixed ? "pedra" : HEROES[this.hero].weapon ?? options.startWeapon ?? "pedra";
    this.activeSkills = fixed || !!options.trial ? [] : sanitizeSkillNodes(options.skills ?? []);
    this.skillBonuses = computeSkillBonuses(this.activeSkills);
    this.setActiveMutators(fixed || !!options.trial ? [] : options.mutators);
    this.reviveUsed = false;
    this.stageMapEventDone = false;
    this.elitesDefeated = 0;
    this.synergiesTriggered.clear();
    this.lastTemperoDetonation = -99;
    this.surtoCdRefund = 0;
    this.brasaoActiveTime = 0;
    this.brasaoAngle = 0;
    this.brasaoInterceptCd = 0;
    this.idleSeconds = 0;
    this.anchorX = 0;
    this.anchorZ = 0;
    this.campSeconds = 0;
    this.bossGuardBrokenShown = false;
    this.bossEnrageShown = false;
    this.moveVelocity.x = 0;
    this.moveVelocity.z = 0;
    this.endlessBossKills = 0;
    this.difficulty = options.difficulty ?? "normal";
    this.challengeWeek = options.challengeWeek ?? null;
    this.stageMinibossSpawned = false;
    this.stageObjectiveDone = false;
    this.hitsDuringBoss = 0;
    this.counters = { chests: 0, flawless: 0, minibosses: 0, objectives: 0 };
    this.audio.unlock();
    this.clearDynamicEntities();
    this.keys.clear();
    this.setVirtualMove(0, 0);

    if (mapId && mapId !== this.currentMapId) {
      this.loadMap(mapId);
    }

    const mapDef = MAP_DEFINITIONS[this.currentMapId];
    this.rng = createSeededRandom(customSeed ?? generateRunSeed());
    // O ID define o lado da esquiva e a mira dos atiradores. Não herdar a partida anterior.
    this.nextEntityId = 1;
    this.fxRng = createSeededRandom(this.rng.seed ^ 0x64adbe);
    this.rewards = createSeededRandom(this.rng.seed ^ 0x248b9f);
    this.runId = crypto.randomUUID();
    this.runStartMapId = this.currentMapId;
    this.damageDealt.clear();
    this.damageTaken.clear();
    const swap = this.talent === "sorte" ? 1 : this.talent === "filtro" ? -1 : 0;
    this.rerollsLeft = REROLLS_PER_RUN + swap + this.skillBonuses.bonusRerolls;
    this.banishesLeft = BANISHES_PER_RUN - swap + this.skillBonuses.bonusBanishes;
    this.banished.clear();
    this.audio.sync(true, mapDef.order, false, true);
    this.elapsedSeconds = 0;
    this.stageElapsedSeconds = 0;
    this.nextDanger = 55;
    this.wave = 1;
    this.score = 0;
    this.kills = 0;
    this.bossesDefeated = 0;
    this.stageBossSpawned = false;
    this.endlessMode = false;
    this.endlessBossTimer = 110;
    this.bossTierCounter = 0;
    this.spawnTimer = 0.35;
    this.worldRedBullTimer = 18;

    this.playerX = 0;
    this.playerZ = 0;
    this.playerFacing = 0;
    this.playerMaxHp = this.heroBaseMaxHp();
    this.playerHp = this.playerMaxHp;
    this.playerXp = 0;
    this.playerLevel = 1;
    this.playerXpToNext = xpRequiredForLevel(1);
    this.playerInvulnTimer = 0.7;
    this.playerHitFlash = 0;
    this.redBullBoostTimer = 0;
    this.lastDamageSource = `Horda de ${mapDef.name}`;
    this.hitstopRemaining = 0;
    this.timeScale = 1;
    this.summary = null;
    this.upgradeChoices = [];
    this.playerRig.root.position.set(0, 0, 0);
    this.playerRig.body.scale.set(1, 1, 1);

    this.initDefaultLoadout();
    this.phase = "playing";
    this.camera.clearViewOffset();
    this.camera.fov = BASE_CAMERA_FOV;
    this.camera.updateProjectionMatrix();
    this.fillLight.intensity = 1;
    this.updateCameraPlaying();
    this.showBanner(`Fase ${mapDef.order}: ${mapDef.name}. Hater à vista!`, "wave", 3.2);
    this.say("Ovelhera", OVELHERA.start);

    if (this.trial) {
      this.weapons.set(this.startWeapon, HERO_TRIAL.level);
      this.playerLevel = HERO_TRIAL.level;
      this.playerXpToNext = xpRequiredForLevel(this.playerLevel);
      this.showBanner(`Teste · Derrote ${mapDef.bossDisplayName} em ${HERO_TRIAL.duration}s`, "boss", 3);
      this.updateTrialSpawning();
    } else if (this.bossRush) {
      const rules = bossRushRules(this.rng.seed);
      this.weapons.set("pedra", 5);
      this.weapons.set(rules.weapon, 5);
      this.passives.set(rules.passive, 2);
      this.evolutions.add(rules.weapon);
      this.passives.set("hype_live", 3);
      this.playerLevel = 16;
      this.playerXpToNext = xpRequiredForLevel(this.playerLevel);
      this.showBanner(`Maratona de chefes · ${rules.label}`, "boss", 2.8);
    } else {
      this.placeTreasures();
      for (let i = 0; i < 7; i++) this.spawnCommonEnemy(10.5 + i * 1.35, i * 2.4 + 0.35);
    }

    // Modos temporários preservam a partida que já estava salva.
    if (!this.temporaryRun) this.persistNow();
    this.emitSnapshot(true);
  }

  advanceToNextMap(): void {
    const currentDef = MAP_DEFINITIONS[this.currentMapId];
    const nextId = currentDef.nextMapId;
    if (!nextId || !this.activePortal || this.phase !== "playing") return;

    this.audio.unlock();
    const farewell = this.speech?.speaker === currentDef.bossDisplayName ? this.speech : null;
    this.clearDynamicEntities();
    this.loadMap(nextId);

    const nextDef = MAP_DEFINITIONS[nextId];
    this.stageElapsedSeconds = 0;
    this.stageBossSpawned = false;
    this.stageMinibossSpawned = false;
    this.stageObjectiveDone = false;
    this.stageMapEventDone = false;
    this.spawnTimer = 0.5;
    this.worldRedBullTimer = 16;

    // A travessia preserva a build e recupera um quarto da vida máxima.
    this.playerX = 0;
    this.playerZ = 0;
    this.anchorX = 0;
    this.anchorZ = 0;
    this.campSeconds = 0;
    this.bossGuardBrokenShown = false;
    this.bossEnrageShown = false;
    if (!this.hasMutator("sem_cura")) {
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + Math.round(this.playerMaxHp * 0.25));
    }
    this.playerInvulnTimer = 1.4;
    this.updateCameraPlaying();
    this.playerRig.root.position.set(0, 0, 0);
    this.score += 500;

    this.audio.play("powerup");
    this.phase = "playing";
    this.showBanner(`Fase ${nextDef.order}: ${nextDef.name}. Hater à vista!`, nextDef.isFinalStage ? "boss" : "wave", 3.8);
    if (farewell) this.say(farewell.speaker, farewell.line);
    else this.say("Ovelhera", OVELHERA.win);

    if (this.bossRush) {
      this.playerXp += this.playerXpToNext;
      this.checkLevel();
    } else {
      this.placeTreasures();
      for (let i = 0; i < 8; i++) this.spawnCommonEnemy(22 + i * 1.5);
    }

    this.persistNow();
    this.emitSnapshot(true);
  }

  continueEndlessAfterVictory(): void {
    if (this.temporaryRun || this.challengeWeek !== null || this.runStartMapId !== MAP_LIST[0]!.id) return;
    if (this.phase !== "victory") return;
    this.endlessMode = true;
    this.endlessBossTimer = 95;
    this.summary = null;
    this.keys.clear();
    this.setVirtualMove(0, 0);
    this.playerHp = this.playerMaxHp;
    this.playerInvulnTimer = 1.5;
    this.phase = "playing";
    this.lastFrameTime = performance.now();
    this.showBanner(RUN_STORY.endless, "wave", 3.0);
    this.persistNow();
    this.emitSnapshot(true);
  }

  finishRunFromVictory(): void {
    if (this.phase !== "victory") return;
    this.phase = "gameover";
    if (!this.temporaryRun) this.onPersist?.(null, "checkpoint");
    this.emitSnapshot(true);
  }

  setVirtualMove(dx: number, dz: number): void {
    const len = Math.hypot(dx, dz);
    if (len > 1) {
      this.virtualMoveX = dx / len;
      this.virtualMoveZ = dz / len;
    } else {
      this.virtualMoveX = dx;
      this.virtualMoveZ = dz;
    }
  }

  selectUpgrade(index: number): void {
    if (this.phase !== "levelup") return;
    const choice = this.upgradeChoices[index];
    if (!choice) return;

    this.audio.unlock();
    if (choice.kind === "evolution") {
      this.evolutions.add(choice.id as WeaponId);
      this.showBanner(`Evolução · ${choice.name}`, "pickup", 2.3);
      this.spawnShockwave(this.playerX, this.playerZ, 7, 0xffc53b, 0.46);
    } else if (choice.kind === "weapon") {
      const id = choice.id as WeaponId;
      this.weapons.set(id, choice.nextLevel);
      if (!this.weaponCooldowns.has(id)) {
        this.weaponCooldowns.set(id, 0.15);
      }
    } else {
      const id = choice.id as PassiveId;
      this.passives.set(id, choice.nextLevel);
      if (id === "estoque_redbull") {
        this.playerMaxHp = this.heroBaseMaxHp() + choice.nextLevel * 25;
        if (!this.hasMutator("sem_cura")) {
          this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 25);
        }
      }
    }

    this.upgradeChoices = [];
    this.say("Ovelhera", OVELHERA.level);
    this.playerInvulnTimer = Math.max(this.playerInvulnTimer, 0.74);
    this.phase = "playing";
    this.audio.play("powerup");
    this.checkLevel();
    if (this.phase === "playing") this.persistNow();
    this.emitSnapshot(true);
  }

  /** Troca as cartas oferecidas por um novo sorteio. Limitado por partida. */
  rerollUpgrades(): void {
    if (this.phase !== "levelup" || this.rerollsLeft <= 0) return;
    const choices = this.rollUpgradeChoices();
    if (choices.length === 0) return;
    this.rerollsLeft -= 1;
    this.upgradeChoices = choices;
    this.audio.play("powerup");
    this.persistNow();
    this.emitSnapshot(true);
  }

  /**
   * Bane a melhoria da carta: ela não aparece mais nesta partida. A carta dá lugar
   * a outra que ainda não esteja na mesa, se houver. Evoluções não podem ser banidas.
   */
  banishUpgrade(index: number): void {
    if (this.phase !== "levelup" || this.banishesLeft <= 0) return;
    const choice = this.upgradeChoices[index];
    if (!choice || choice.kind === "evolution") return;

    this.banishesLeft -= 1;
    this.banished.add(choice.id);
    const onTable = new Set(this.upgradeChoices.map((c) => c.kind + c.id));
    const replacement = this.rollUpgradeChoices(true).find((c) => !onTable.has(c.kind + c.id));
    const next = [...this.upgradeChoices];
    if (replacement) next[index] = replacement;
    else next.splice(index, 1);
    this.upgradeChoices = next;
    this.audio.play("hit");

    if (next.length === 0) {
      // Nada mais a oferecer: o nível rende o mesmo bônus da build máxima
      if (!this.hasMutator("sem_cura")) {
        this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 25);
      }
      this.score += 250;
      this.phase = "playing";
      this.checkLevel();
    }
    this.persistNow();
    this.emitSnapshot(true);
  }

  togglePause(): void {
    if (this.phase === "playing") {
      this.phase = "paused";
      this.keys.clear();
      this.setVirtualMove(0, 0);
      this.persistNow();
      this.emitSnapshot(true);
    } else if (this.phase === "paused") {
      this.audio.unlock();
      this.phase = "playing";
      this.lastFrameTime = performance.now();
      this.emitSnapshot(true);
    }
  }

  setVolume(channel: AudioChannel, level: number) {
    this.audio.setVolume(channel, level);
    this.emitSnapshot(true);
  }

  toggleChannel(channel: AudioChannel) {
    this.audio.toggleChannel(channel);
    this.emitSnapshot(true);
  }

  previewSound(cue: SoundCue) {
    if (this.phase !== "paused" && this.phase !== "title") return;
    this.audio.unlock();
    this.audio.play(cue);
  }

  enableTitleAudio(): void {
    if (this.phase === "title" && !this.audio.isMuted() && this.audio.needsGesture()) {
      this.audio.unlock();
    }
  }

  toggleMute(): void {
    if (!this.audio.toggleMute()) this.audio.unlock();
    this.emitSnapshot(true);
  }

  setQuality(quality: QualityLevel): void {
    this.quality = quality;
    const isLow = quality === "low";
    this.renderer.setPixelRatio(isLow ? 1 : Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.shadowMap.enabled = !isLow;
    this.sunLight.castShadow = !isLow;
    this.renderer.render(this.scene, this.camera);
    this.emitSnapshot(true);
  }

  /**
   * Resumo da run em andamento (jogando, pausada ou escolhendo upgrade).
   * Usado para salvar o progresso quando o jogador sai da fase antes de morrer/vencer.
   * Retorna null se não há run ativa ou se nada foi feito ainda.
   */
  getInProgressSummary(): RunSummary | null {
    if (this.temporaryRun) return null;
    if (this.phase !== "playing" && this.phase !== "paused" && this.phase !== "levelup") {
      return null;
    }
    if (this.score <= 0 && this.kills <= 0) return null;
    return { ...this.buildSummary(false), outcome: "abandoned", defeatedBy: "Saiu da live" };
  }

  /**
   * "checkpoint" marca um momento que vale sincronizar na conta (pausa, carta, troca de
   * fase). Só devolve a partida se o navegador confirmou a gravação local.
   */
  persistNow(reason: "auto" | "checkpoint" = "checkpoint"): SavedRun | null {
    this.autosaveAccum = 0;
    if (this.pendingAutoSave !== null) {
      clearTimeout(this.pendingAutoSave);
      this.pendingAutoSave = null;
    }
    if (!this.onPersist) return null;
    const save = this.serializeRun();
    return save && this.onPersist(save, reason) ? save : null;
  }

  private scheduleAutoSave(): void {
    if (this.pendingAutoSave !== null || this.disposed || this.temporaryRun) return;
    this.autosaveAccum = 0;
    this.pendingAutoSave = setTimeout(() => {
      this.pendingAutoSave = null;
      if (this.disposed || this.phase !== "playing") return;
      this.persistNow("auto");
    }, 0);
  }

  /** Estado da partida em andamento, ou null se não há partida para salvar. */
  private captureCombat(): CombatSnapshot {
    const obj = this.objective;
    return {
      reviveUsed: this.reviveUsed,
      mapEventDone: this.stageMapEventDone,
      elitesDefeated: this.elitesDefeated,
      synergiesTriggered: Array.from(this.synergiesTriggered),
      nextId: this.nextEntityId,
      invuln: this.playerInvulnTimer,
      idle: this.idleSeconds,
      anchorX: this.anchorX,
      anchorZ: this.anchorZ,
      campSeconds: this.campSeconds,
      hits: this.hitsDuringBoss,
      chilled: this.chilled,
      echo: this.surtoEcho,
      combo: this.combo,
      comboTime: this.comboTime,
      said: [...this.said],
      objective: obj ? {
        x: obj.x, z: obj.z, radius: obj.radius, label: obj.label, held: obj.held, timeLeft: obj.timeLeft,
      } : undefined,
      shots: this.playerProjectiles.map(({ mesh, hitIds, volley, ...shot }) => ({
        ...shot, hitIds: [...hitIds], volley: volley && { id: volley.id, targets: [...volley.targets] },
      })),
      bolts: this.enemyProjectiles.map(({ mesh, ...bolt }) => bolt),
      clouds: this.zones.map(cloud => ({ ...cloud })),
      meteors: this.meteors.map(({ volley: _volley, ...meteor }) => meteor),
      dangers: this.dangers.map(({ marker, fill, ...danger }) => ({
        ...danger, x: marker.position.x, z: marker.position.z,
      })),
    };
  }

  private restoreCombat(state: CombatSnapshot): void {
    this.nextEntityId = state.nextId;
    this.chilled = state.chilled;
    this.surtoEcho = state.echo;
    this.combo = state.combo;
    this.comboTime = state.comboTime;
    this.said = new Set(state.said);
    if (state.objective) {
      const obj = state.objective;
      const meshes = this.objectiveMeshes(obj, obj.radius);
      meshes.fill.scale.setScalar(Math.max(0.01, obj.held / OBJECTIVE_HOLD_SECONDS * obj.radius));
      this.objective = { ...obj, ...meshes };
    }
    const volleys = new Map<number, Volley>();
    for (const shot of state.shots) {
      const group = shot.volley;
      if (group && !volleys.has(group.id)) {
        volleys.set(group.id, { id: group.id, targets: [...group.targets] });
      }
      const mesh = shot.kind === "pedra" ? this.stoneMesh(shot.radius / 0.54)
        : shot.kind === "engrossar_voz" ? this.voiceMesh(shot.radius, Math.atan2(shot.vx, shot.vz))
        : this.orbMesh();
      mesh.position.set(shot.x, shot.y, shot.z);
      this.playerProjectiles.push({ ...shot, mesh, hitIds: new Set(shot.hitIds), volley: group && volleys.get(group.id) });
    }
    for (const p of state.bolts) {
      this.fireEnemyBolt(p.x, p.z, p.vx, p.vz, 1, p.damage, p.color, p.sourceName, p.art);
      this.enemyProjectiles[this.enemyProjectiles.length - 1]!.life = p.life;
    }
    this.zones = state.clouds.map(c => ({ ...c }));
    this.meteors = state.meteors.map(m => ({ ...m }));
    this.syncAreaEffects();
    for (const d of state.dangers) {
      this.markDanger(d.x, d.z, d.radius, d.damage, d.source, d.duration, d.ice);
      const zone = this.dangers[this.dangers.length - 1]!;
      zone.time = d.time;
      zone.fill.scale.setScalar((1 - d.time / d.duration) * d.radius);
    }
  }

  serializeRun(): SavedRun | null {
    if (this.temporaryRun) return null;
    if (
      this.phase !== "playing" &&
      this.phase !== "paused" &&
      this.phase !== "levelup" &&
      this.phase !== "victory"
    ) {
      return null;
    }
    const round = (n: number) => Math.round(n * 100) / 100;
    return {
      version: SAVE_VERSION,
      skills: this.activeSkills,
      mutators: this.activeMutators.length ? [...this.activeMutators] : undefined,
      combat: this.captureCombat(),
      rulesVersion: RULES_VERSION,
      savedAt: Date.now(),
      runId: this.runId,
      seed: this.rng.seed,
      rngState: this.rng.getState(),
      fxRngState: this.fxRng.getState(),
      rewardsState: this.rewards.getState(),
      phase: this.phase === "playing" ? "paused" : this.phase,
      mapId: this.currentMapId,
      startMapId: this.runStartMapId,
      elapsedSeconds: this.elapsedSeconds,
      stageElapsedSeconds: this.stageElapsedSeconds,
      wave: this.wave,
      score: this.score,
      kills: this.kills,
      bossesDefeated: this.bossesDefeated,
      stageBossSpawned: this.stageBossSpawned,
      difficulty: this.difficulty,
      challengeWeek: this.challengeWeek,
      startWeapon: this.startWeapon,
      endlessBossKills: this.endlessBossKills,
      stageMinibossSpawned: this.stageMinibossSpawned,
      stageObjectiveDone: this.stageObjectiveDone,
      counters: { ...this.counters },
      endlessMode: this.endlessMode,
      endlessBossTimer: this.endlessBossTimer,
      bossTierCounter: this.bossTierCounter,
      spawnTimer: this.spawnTimer,
      worldRedBullTimer: this.worldRedBullTimer,
      nextDanger: this.nextDanger,
      player: {
        x: round(this.playerX),
        z: round(this.playerZ),
        facing: round(this.playerFacing),
        hp: this.playerHp,
        maxHp: this.playerMaxHp,
        xp: this.playerXp,
        level: this.playerLevel,
        xpToNext: this.playerXpToNext,
        redBullBoostTimer: this.redBullBoostTimer,
        lastDamageSource: this.lastDamageSource,
      },
      weapons: Array.from(this.weapons.entries()),
      passives: Array.from(this.passives.entries()),
      evolutions: Array.from(this.evolutions),
      weaponCooldowns: Array.from(this.weaponCooldowns.entries()),
      upgradeChoices: this.upgradeChoices,
      damageDealt: Array.from(this.damageDealt.entries()),
      damageTaken: Array.from(this.damageTaken.entries()),
      rerollsLeft: this.rerollsLeft,
      banishesLeft: this.banishesLeft,
      banished: Array.from(this.banished),
      enemies: this.enemies
        .filter((e) => e.hp > 0)
        .map((e) => ({
          entityId: e.id,
          vx: e.vx, vz: e.vz,
          slowTimer: e.slowTimer, slowFactor: e.slowFactor,
          boss: e.isBoss ? {
            bossState: e.bossState,
            bossStateTimer: e.bossStateTimer,
            dashDirX: e.dashDirX,
            dashDirZ: e.dashDirZ,
            bossMoveToggle: e.bossMoveToggle,
            sequenceStep: e.sequenceStep,
            attackCount: e.attackCount,
            specialKind: e.specialKind,
            specialIndex: e.specialIndex,
            overclockTimer: e.overclockTimer,
            overclockShot: e.overclockShot,
            faltaShotsLeft: e.faltaShotsLeft,
            faltaShotTimer: e.faltaShotTimer,
            brickGapOffset: e.brickGapOffset,
            cruzSecondTimer: e.cruzSecondTimer,
            cruzBaseAngle: e.cruzBaseAngle,
          } : undefined,
          archetypeId: e.archetypeId,
          isBoss: e.isBoss,
          isFinalBoss: e.isFinalBoss,
          displayName: e.displayName,
          displayTitle: e.displayTitle,
          bossTier: e.bossTier,
          baseScale: e.baseScale,
          x: round(e.x),
          z: round(e.z),
          hp: e.hp,
          maxHp: e.maxHp,
          speed: e.speed,
          damage: e.damage,
          radius: e.radius,
          attackCooldown: e.attackCooldown,
          isMiniboss: e.isMiniboss,
          isElite: e.isElite,
          eliteMod: e.eliteMod,
          hasteRemaining: e.hasteRemaining,
        })),
      pickups: this.pickups.map((p) => ({
        kind: p.kind,
        x: round(p.x),
        z: round(p.z),
        xpValue: p.xpValue,
        magnetized: p.magnetized,
        landmark: p.landmark,
      })),
      portal: this.activePortal ? { x: this.activePortal.x, z: this.activePortal.z } : null,
      abandonSummary: {
        ...this.buildSummary(false),
        outcome: "abandoned",
        defeatedBy: "Saiu da live",
      },
    };
  }

  /**
   * Retoma uma partida salva. Reabre pausada (ou na escolha de cartas / tela de vitória
   * em que foi salva). Retorna false se o save é de outra versão e não pode ser usado.
   */
  resumeRun(save: SavedRun): boolean {
    if (save.version !== SAVE_VERSION || save.rulesVersion !== RULES_VERSION) return false;
    if (!Object.hasOwn(MAP_DEFINITIONS, save.mapId)) return false;
    this.bossRush = false;
    this.trial = null;

    this.clearDynamicEntities();
    this.keys.clear();
    this.setVirtualMove(0, 0);
    if (save.mapId !== this.currentMapId) this.loadMap(save.mapId);

    this.rng = createSeededRandom(save.seed, save.rngState);
    this.rewards = createSeededRandom(save.seed ^ 0x248b9f, save.rewardsState);
    this.runId = save.runId;
    this.runStartMapId = save.startMapId;
    this.elapsedSeconds = save.elapsedSeconds;
    this.stageElapsedSeconds = save.stageElapsedSeconds;
    this.wave = save.wave;
    this.score = save.score;
    this.kills = save.kills;
    this.bossesDefeated = save.bossesDefeated;
    this.stageBossSpawned = save.stageBossSpawned;
    this.difficulty = save.difficulty ?? "normal";
    this.challengeWeek = save.challengeWeek ?? null;
    this.activeSkills = this.challengeWeek ? [] : sanitizeSkillNodes(save.skills ?? []);
    this.skillBonuses = computeSkillBonuses(this.activeSkills);
    this.setActiveMutators(this.challengeWeek ? [] : save.mutators);
    this.reviveUsed = save.combat?.reviveUsed ?? false;
    this.stageMapEventDone = save.combat?.mapEventDone ?? false;
    this.elitesDefeated = save.combat?.elitesDefeated ?? 0;
    this.synergiesTriggered = new Set(save.combat?.synergiesTriggered ?? []);
    this.lastTemperoDetonation = -99;
    this.surtoCdRefund = 0;
    this.brasaoActiveTime = 0;
    this.brasaoAngle = 0;
    this.brasaoInterceptCd = 0;
    this.equipHero(save.abandonSummary.stats?.hero ?? "ovelhera", save.abandonSummary.stats?.talent ?? "neutro");
    this.startWeapon = save.startWeapon ?? "pedra";
    this.endlessBossKills = save.endlessBossKills ?? 0;
    this.idleSeconds = save.combat?.idle ?? 0;
    this.anchorX = save.combat?.anchorX ?? save.player.x;
    this.anchorZ = save.combat?.anchorZ ?? save.player.z;
    this.campSeconds = save.combat?.campSeconds ?? 0;
    this.moveVelocity.x = 0;
    this.moveVelocity.z = 0;
    this.bossGuardBrokenShown = false;
    this.bossEnrageShown = false;
    this.stageMinibossSpawned = save.stageMinibossSpawned ?? false;
    this.stageObjectiveDone = save.stageObjectiveDone ?? false;
    this.counters = { chests: 0, flawless: 0, minibosses: 0, objectives: 0, ...save.counters };
    this.hitsDuringBoss = save.combat?.hits ?? 1;
    this.endlessMode = save.endlessMode;
    this.endlessBossTimer = save.endlessBossTimer;
    this.bossTierCounter = save.bossTierCounter;
    this.spawnTimer = save.spawnTimer;
    this.worldRedBullTimer = save.worldRedBullTimer;
    this.nextDanger = save.combat ? save.nextDanger : Math.max(save.nextDanger, 3);

    this.playerX = save.player.x;
    this.playerZ = save.player.z;
    this.playerFacing = save.player.facing;
    this.playerMaxHp = save.player.maxHp;
    this.playerHp = Math.min(save.player.hp, save.player.maxHp);
    this.playerXp = save.player.xp;
    this.playerLevel = save.player.level;
    this.playerXpToNext = save.player.xpToNext;
    this.redBullBoostTimer = save.player.redBullBoostTimer;
    this.lastDamageSource = save.player.lastDamageSource;
    // Apenas saves antigos, sem os ataques em andamento, recebem a proteção inicial.
    this.playerInvulnTimer = save.combat?.invuln ?? 2;
    this.playerHitFlash = 0;
    this.hitstopRemaining = 0;
    this.timeScale = 1;

    this.weapons = new Map(save.weapons);
    this.passives = new Map(save.passives);
    this.evolutions = new Set(save.evolutions);
    this.weaponCooldowns = new Map(save.weaponCooldowns);
    // A carta salva mantém o nível e o sorteio, mas usa o nome atual da passiva.
    this.upgradeChoices = save.phase === "levelup" ? save.upgradeChoices.map((choice) => {
      if (choice.kind !== "passive") return choice;
      const passive = PASSIVE_DEFINITIONS[choice.id as PassiveId];
      return passive ? {
        ...choice, name: passive.name, tagline: passive.tagline,
        description: passive.levelDescriptions[choice.nextLevel - 1] ?? passive.tagline,
      } : choice;
    }) : [];
    this.damageDealt = new Map(save.damageDealt ?? []);
    this.damageTaken = new Map(save.damageTaken ?? []);
    this.rerollsLeft = save.rerollsLeft ?? REROLLS_PER_RUN;
    this.banishesLeft = save.banishesLeft ?? BANISHES_PER_RUN;
    this.banished = new Set(save.banished ?? []);

    for (const saved of save.enemies) {
      // Partidas anteriores à mudança de elenco mantêm posição, atributos e progresso.
      const map = MAP_DEFINITIONS[save.mapId];
      const id = saved.isBoss
        ? (save.endlessMode && ENEMY_ARCHETYPES[saved.archetypeId]?.isBoss ? saved.archetypeId : map.bossArchetypeId)
        : HORDE_BY_MAP[save.mapId].includes(saved.archetypeId) ? saved.archetypeId
        : saved.archetypeId === "lucas_podolski" && !map.isFinalStage ? "paraiba" : "fubass";
      const bossMap = saved.isBoss ? MAP_DEFINITIONS[this.bossMapId(id)] : map;
      const def = ENEMY_ARCHETYPES[id];
      if (!def) continue;
      const rig = saved.isBoss
        ? createEnemyRig(def, this.lib, {
            isStageBoss: true,
            isFinalBoss: saved.isFinalBoss,
            scaleOverride: saved.baseScale,
          })
        : createEnemyRig(def, this.lib, { eliteMod: saved.eliteMod });
      if (!saved.isBoss) rig.body.scale.setScalar(saved.baseScale);
      rig.root.position.set(saved.x, 0, saved.z);
      this.scene.add(rig.root);
      this.enemies.push({
        id: saved.entityId ?? this.nextEntityId++,
        archetypeId: id,
        hasteRemaining: saved.hasteRemaining,
        isBoss: saved.isBoss,
        isFinalBoss: saved.isFinalBoss,
        isMiniboss: saved.isMiniboss ?? false,
        isElite: saved.isElite,
        eliteMod: saved.eliteMod,
        vampiricTimer: saved.eliteMod === "vampirico" ? 5.5 : undefined,
        displayName: saved.isBoss ? bossMap.bossDisplayName : def.name + (saved.isMiniboss ? " Enfurecido" : ""),
        displayTitle: saved.isBoss ? bossMap.bossTitle : "",
        bossTier: saved.bossTier,
        baseScale: saved.baseScale,
        rig,
        x: saved.x,
        z: saved.z,
        vx: saved.vx ?? 0,
        vz: saved.vz ?? 0,
        hp: saved.hp,
        maxHp: saved.maxHp,
        speed: saved.speed,
        damage: saved.damage,
        radius: saved.radius,
        hitFlash: 0,
        isFlashing: false,
        slowTimer: saved.slowTimer ?? 0,
        slowFactor: saved.slowFactor ?? 1,
        animPhase: (saved.entityId ?? 0) % 6,
        squashTimer: 0,
        attackCooldown: saved.isBoss && !saved.boss ? Math.max(saved.attackCooldown, 2) : saved.attackCooldown,
        telegraphMesh: null,
        cruzTelegraphMesh: null,
        bossState: saved.boss?.bossState ?? "chase",
        bossStateTimer: saved.boss?.bossStateTimer ?? 0,
        dashDirX: saved.boss?.dashDirX ?? 0,
        dashDirZ: saved.boss?.dashDirZ ?? 0,
        bossMoveToggle: saved.boss?.bossMoveToggle ?? false,
        sequenceStep: saved.boss?.sequenceStep,
        attackCount: saved.boss?.attackCount ?? 0,
        specialKind: saved.boss?.specialKind ?? null,
        specialIndex: saved.boss?.specialIndex ?? 0,
        overclockTimer: saved.boss?.overclockTimer ?? 0,
        overclockShot: saved.boss?.overclockShot ?? 0,
        faltaShotsLeft: saved.boss?.faltaShotsLeft ?? 0,
        faltaShotTimer: saved.boss?.faltaShotTimer ?? 0,
        brickGapOffset: saved.boss?.brickGapOffset,
        cruzSecondTimer: saved.boss?.cruzSecondTimer ?? 0,
        cruzBaseAngle: saved.boss?.cruzBaseAngle,
      });
      const boss = this.enemies[this.enemies.length - 1]!;
      if (boss.isBoss) {
        const guardTotal = guardSpecialsForStage(bossMap.order);
        if (completedSpecials(boss) >= guardTotal) this.bossGuardBrokenShown = true;
        if (boss.hp < boss.maxHp / 2) this.bossEnrageShown = true;
      }
      if (boss.bossState === "telegraph_dash") {
        this.lineUpDash(boss, boss.dashDirX, boss.dashDirZ, boss.bossStateTimer);
      } else if (boss.bossState === "telegraph_special" && boss.specialKind) {
        this.warnSpecial(boss, boss.specialKind);
      } else if (boss.bossState === "telegraph_burst" && !boss.sequenceStep) {
        this.warnVolley(boss, boss.isFinalBoss ? 0xf43f5e : 0xfacc15);
      }
      if (boss.isBoss && boss.cruzSecondTimer && boss.cruzSecondTimer > 0 && boss.cruzBaseAngle !== undefined) {
        this.warnSecondCruz(boss, boss.cruzBaseAngle, boss.isFinalBoss ? 0xf43f5e : 0xfacc15);
      }
    }

    for (const saved of save.pickups) {
      this.spawnPickup(saved.kind, saved.x, saved.z, saved.xpValue, saved.landmark, true);
      this.pickups[this.pickups.length - 1]!.magnetized = saved.magnetized;
    }

    if (save.combat) this.restoreCombat(save.combat);
    this.fxRng = createSeededRandom(save.seed ^ 0x64adbe, save.fxRngState);
    if (save.portal) this.spawnStagePortal(save.portal.x, save.portal.z);

    this.summary = save.phase === "victory" ? this.buildSummary(true) : null;
    this.phase = save.phase;
    this.playerRig.root.position.set(this.playerX, 0, this.playerZ);
    this.playerRig.root.rotation.y = this.playerFacing;
    this.playerRig.body.scale.set(1, 1, 1);
    this.camera.clearViewOffset();
    this.camera.fov = BASE_CAMERA_FOV;
    this.camera.updateProjectionMatrix();
    this.fillLight.intensity = 1;
    this.updateMapTiles();
    this.updateCameraPlaying();
    this.syncHordeBatches();
    this.syncGemBatches();
    this.showBanner("Partida retomada", "info", 3.2);
    this.renderer.render(this.scene, this.camera);
    this.lastFrameTime = performance.now();
    this.emitSnapshot(true);
    return true;
  }

  saveAndExit(): SavedRun | null {
    if (this.phase !== "paused") return null;
    const save = this.persistNow();
    if (save) this.showTitle();
    return save;
  }

  returnToTitle(): void {
    if (!this.temporaryRun) this.onPersist?.(null, "checkpoint");
    this.showTitle();
  }

  private showTitle(): void {
    this.bossRush = false;
    this.trial = null;
    this.clearDynamicEntities();
    this.phase = "title";
    this.summary = null;
    this.upgradeChoices = [];
    this.playerX = 0;
    this.playerZ = 0;
    this.playerRig.root.position.set(0, 0, 0);
    this.playerRig.redBullAura.visible = false;
    this.playerRig.leftLeg.rotation.x = this.playerRig.rightLeg.rotation.x = 0;
    for (const m of this.playerRig.hitMaterials) m.emissiveIntensity = 0;
    this.updateCameraTitle(0);
    this.emitSnapshot(true);
  }

  dispose(): void {
    if (this.disposed) return;
    // Sair da página no meio da partida não a encerra: fica salva para continuar
    this.persistNow();
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();

    if (this.pendingAutoSave !== null) {
      clearTimeout(this.pendingAutoSave);
      this.pendingAutoSave = null;
    }
    this.renderer.domElement.removeEventListener("webglcontextlost", this.handleContextLost, false);
    this.renderer.domElement.removeEventListener("webglcontextrestored", this.handleContextRestored, false);
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleWindowBlur);
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);

    this.clearDynamicEntities();
    this.removeObject(this.playerRig.root);
    this.disposeCurrentMap();
    this.audio.dispose();
    this.areaEffects?.dispose();
    for (const batch of this.gemBatches.values()) batch.dispose();
    this.gemBatches.clear();
    for (const batch of this.hordeBatches.values()) batch.dispose();
    this.hordeBatches.clear();
    this.lib.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  // =========================================================================
  // Carregamento de Mapas
  // =========================================================================

  private disposeCurrentMap(): void {
    if (!this.mapScene) return;
    this.scene.remove(this.mapScene.group);
    for (const copy of this.mapTileCopies) this.scene.remove(copy);
    this.mapTileCopies = [];
    this.animatedCopyPairs = [];
    for (const d of this.mapScene.disposables) {
      d.dispose();
    }
  }

  private loadMap(mapId: MapId): void {
    this.disposeCurrentMap();
    this.currentMapId = mapId;
    const def = MAP_DEFINITIONS[mapId];

    const sky = createSkyTexture(def.skyColor, def.fogColor);
    this.scene.background = sky;
    this.scene.fog = new THREE.FogExp2(def.fogColor, def.fogDensity);
    this.sunLight.color.setHex(def.sunColor);
    this.sunLight.intensity = def.sunIntensity;
    this.hemiLight.intensity = 1.32;
    this.hemiLight.color.setHex(def.hemiSkyColor);
    this.hemiLight.groundColor.setHex(def.hemiGroundColor);

    this.mapScene = buildMapScene(mapId, this.lib, createSeededRandom(42069 + def.order * 1337));
    this.mapScene.disposables.push(sky);
    this.scene.add(this.mapScene.group);

    // Mundo infinito: clones do bloco (geometria/material compartilhados) que
    // seguem o jogador. Os objetos animados são espelhados a cada frame.
    const originalNodes: THREE.Object3D[] = [];
    this.mapScene.group.traverse((n) => originalNodes.push(n));
    const animatedIdx = this.mapScene.animated
      .map((o) => originalNodes.indexOf(o))
      .filter((i) => i >= 0);
    for (let c = 0; c < 3; c++) {
      const copy = this.mapScene.group.clone(true);
      const copyNodes: THREE.Object3D[] = [];
      copy.traverse((n) => copyNodes.push(n));
      for (const idx of animatedIdx) {
        this.animatedCopyPairs.push([originalNodes[idx]!, copyNodes[idx]!]);
      }
      this.scene.add(copy);
      this.mapTileCopies.push(copy);
    }
    this.updateMapTiles();
  }

  /** Posiciona o bloco original + 3 cópias nos blocos mais próximos do jogador. */
  private updateMapTiles(): void {
    if (!this.mapScene) return;
    const ix = Math.round(this.playerX / WORLD_TILE);
    const iz = Math.round(this.playerZ / WORLD_TILE);
    const sx = this.playerX >= ix * WORLD_TILE ? 1 : -1;
    const sz = this.playerZ >= iz * WORLD_TILE ? 1 : -1;
    const groups = [this.mapScene.group, ...this.mapTileCopies];
    const offsets: Array<[number, number]> = [
      [ix, iz],
      [ix + sx, iz],
      [ix, iz + sz],
      [ix + sx, iz + sz],
    ];
    for (let i = 0; i < groups.length; i++) {
      const [tx, tz] = offsets[i]!;
      groups[i]!.position.set(tx * WORLD_TILE, 0, tz * WORLD_TILE);
    }
    for (const [orig, copy] of this.animatedCopyPairs) {
      copy.position.copy(orig.position);
      copy.quaternion.copy(orig.quaternion);
      copy.scale.copy(orig.scale);
    }
  }

  // =========================================================================
  // Setup & Input
  // =========================================================================

  private initDefaultLoadout(): void {
    this.evolutions.clear();
    this.weapons.clear();
    this.passives.clear();
    this.weaponCooldowns.clear();
    this.weapons.set(this.startWeapon, 1);
    this.weaponCooldowns.set(this.startWeapon, 0.45);
  }

  private hasMutator(id: MutatorId): boolean {
    return this.mutatorSet.has(id);
  }

  private setActiveMutators(raw?: readonly string[] | null): void {
    this.activeMutators = sanitizeMutators(raw);
    this.mutatorSet = new Set(this.activeMutators);
  }

  private heroBaseMaxHp(): number {
    const heroPenalty = this.hero === "ovelhera_madrugada" ? -10 : 0;
    return Math.max(80, PLAYER_BASE_STATS.maxHp + heroPenalty + this.skillBonuses.bonusMaxHp);
  }

  private applyAccessibilityMaterials(): void {
    const hc = this.accessibility.highContrastTelegraphs;
    this.lib.warningEdge.color.setHex(hc ? 0xffffff : 0xf32d43);
    this.lib.warningFill.color.setHex(hc ? 0xff006e : 0xe71d40);
    this.lib.warningFill.opacity = hc ? 0.62 : 0.42;
    this.lib.iceEdge.color.setHex(hc ? 0x00f5d4 : 0x00bcff);
    this.lib.iceFill.color.setHex(hc ? 0x00bbf9 : 0x62dcff);
    this.lib.iceFill.opacity = hc ? 0.65 : 0.55;
  }

  setAccessibility(settings: AccessibilitySettings): void {
    this.accessibility = sanitizeAccessibilitySettings(settings);
    this.applyAccessibilityMaterials();
    if (!this.accessibility.showDamageNumbers) {
      this.damageEntries = [];
    }
    if (this.phase !== "playing") this.renderer.render(this.scene, this.camera);
    this.emitSnapshot(true);
  }

  /** Visual cosmético do herói: recolore camiseta, short e cabelo. */
  setSkin(skin: { id?: string; shirt: number; shorts: number; hair: number | null }): void {
    this.skin = skin;
    this.applySkin();
    if (this.phase !== "playing") this.renderer.render(this.scene, this.camera);
  }

  private applySkin(): void {
    const skin = this.skin;
    const { tintable, nightmareTrim } = this.playerRig;
    for (const { mat, base } of tintable.shirt) mat.color.setHex(skin.shirt).multiply(base);
    for (const { mat, base } of tintable.shorts) mat.color.setHex(skin.shorts).multiply(base);
    tintable.hair.color.setHex(skin.hair ?? tintable.hairBaseColor);
    if (nightmareTrim) nightmareTrim.visible = skin.id === "pesadelo_real";
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    if (this.phase === "title") this.updateCameraTitle(0);
    else this.updateCameraPlaying();
    this.renderer.render(this.scene, this.camera);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;

    if (
      this.phase === "playing" &&
      (code === "ArrowUp" ||
        code === "ArrowDown" ||
        code === "ArrowLeft" ||
        code === "ArrowRight" ||
        code === "Space")
    ) {
      e.preventDefault();
    }

    if (e.repeat && (code === "Escape" || code === "KeyP" || code === "KeyE" || this.phase === "levelup")) return;

    if (code === "Escape" || code === "KeyP") {
      if (this.phase === "playing" || this.phase === "paused") {
        e.preventDefault();
        this.togglePause();
      }
      return;
    }

    if (this.phase === "playing" && code === "KeyE" && this.activePortal) {
      e.preventDefault();
      this.advanceToNextMap();
      return;
    }

    if (this.phase === "levelup") {
      if (code === "Digit1" || code === "Numpad1") this.selectUpgrade(0);
      else if (code === "Digit2" || code === "Numpad2") this.selectUpgrade(1);
      else if (code === "Digit3" || code === "Numpad3") this.selectUpgrade(2);
      else if (code === "Digit4" || code === "Numpad4") this.selectUpgrade(3);
      else if (code === "KeyR") this.rerollUpgrades();
      return;
    }

    if (this.phase === "playing") this.keys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleWindowBlur = (): void => {
    this.keys.clear();
    this.virtualMoveX = 0;
    this.virtualMoveZ = 0;
    if (this.phase === "playing") {
      this.phase = "paused";
      this.persistNow();
      this.emitSnapshot(true);
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    if (this.phase === "playing") {
      this.phase = "paused";
      this.keys.clear();
      this.setVirtualMove(0, 0);
      this.persistNow();
      this.showBanner("Contexto 3D pausado · partida salva.", "info", 3.5);
      this.emitSnapshot(true);
    }
  };

  private handleContextRestored = (): void => {
    if (this.disposed) return;
    this.renderer.render(this.scene, this.camera);
    this.showBanner("Gráficos restaurados · pronto para continuar.", "info", 2.5);
    this.emitSnapshot(true);
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) this.handleWindowBlur();
    if (this.phase === "title") {
      if (!document.hidden) this.enableTitleAudio();
      this.emitSnapshot(true);
    }
  };

  // =========================================================================
  // Loop Principal
  // =========================================================================

  private loop = (now: number): void => {
    if (this.disposed) return;
    if (this.phase === "title" && now - this.lastFrameTime < 32) {
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }
    const rawDelta = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    if (this.phase !== "title" && this.phase !== "playing") {
      this.rafId = requestAnimationFrame(this.loop);
      return;
    }
    this.visualTime += rawDelta;
    this.animateEnvironment(rawDelta);

    if (this.phase === "playing") {
      if (this.hitstopRemaining > 0) {
        this.hitstopRemaining -= rawDelta;
        if (this.hitstopRemaining <= 0) {
          this.hitstopRemaining = 0;
          this.timeScale = 1;
        }
      }
      const gameplayDelta = rawDelta * this.timeScale;
      if (!this.readingIntro) this.updateSimulation(gameplayDelta, rawDelta);
      this.updateCameraPlaying();
    } else {
      this.updateCameraTitle(rawDelta);
    }

    this.syncAreaEffects();
    this.syncHordeBatches();
    this.syncGemBatches();
    this.renderer.render(this.scene, this.camera);

    if (this.phase === "playing") {
      this.autosaveAccum += rawDelta;
      if (this.autosaveAccum >= AUTOSAVE_INTERVAL) this.scheduleAutoSave();
    }

    this.hudEmitAccum += rawDelta;
    if (this.phase === "playing" && this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.emitSnapshot(false);
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  /** Agrupa só a horda comum. Os chefes continuam com seus indicadores individuais. */
  private syncHordeBatches(): void {
    if (!this.enemies.length && !this.hordeBatches.size) return;
    this.camera.updateMatrixWorld();
    this.visibleArea.setFromProjectionMatrix(
      this.projectionView.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
    );
    for (const batch of this.hordeBatches.values()) batch.count = 0;
    for (const e of this.enemies) {
      if (e.isBoss || e.isMiniboss || e.eliteMod) continue;
      const root = e.rig.root;
      root.visible = false;
      this.mobBounds.center.set(e.x, 1.3, e.z);
      if (e.hp <= 0 || !this.visibleArea.intersectsSphere(this.mobBounds)) continue;
      root.updateMatrixWorld();
      root.traverse((part) => {
        if (!(part instanceof THREE.Mesh) || !part.visible) return;
        const key = `${part.geometry.id}/${part.material.id}`;
        let batch = this.hordeBatches.get(key);
        if (!batch || batch.count >= batch.instanceMatrix.count) {
          const next = new THREE.InstancedMesh(part.geometry, part.material, batch ? batch.count * 2 : 128);
          next.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          next.frustumCulled = false;
          next.count = batch?.count ?? 0;
          if (batch) {
            next.instanceMatrix.array.set(batch.instanceMatrix.array);
            this.scene.remove(batch);
            batch.dispose();
          }
          this.scene.add(next);
          this.hordeBatches.set(key, next);
          batch = next;
        }
        batch.setMatrixAt(batch.count++, part.matrixWorld);
      });
    }
    for (const batch of this.hordeBatches.values()) {
      batch.visible = batch.count > 0;
      if (batch.visible) batch.instanceMatrix.needsUpdate = true;
    }
  }

  /** Uma chamada por tamanho de gema, mantendo coleta e magnetismo individuais. */
  private syncGemBatches(): void {
    for (const batch of this.gemBatches.values()) batch.count = 0;
    for (const { kind, mesh } of this.pickups) {
      if (!kind.startsWith("xp_")) continue;
      const gem = mesh.children[0] as THREE.Mesh;
      let batch = this.gemBatches.get(kind);
      if (!batch || batch.count === batch.instanceMatrix.count) {
        const next = new THREE.InstancedMesh(gem.geometry, gem.material, batch ? batch.count * 2 : 192);
        next.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        next.frustumCulled = false;
        next.count = batch?.count ?? 0;
        if (batch) {
          next.instanceMatrix.array.set(batch.instanceMatrix.array);
          this.scene.remove(batch);
          batch.dispose();
        }
        this.scene.add(next);
        this.gemBatches.set(kind, next);
        batch = next;
      }
      mesh.updateMatrixWorld();
      batch.setMatrixAt(batch.count++, gem.matrixWorld);
    }
    for (const batch of this.gemBatches.values()) {
      batch.visible = batch.count > 0;
      if (batch.visible) batch.instanceMatrix.needsUpdate = true;
    }
  }

  private animateEnvironment(delta: number): void {
    this.mapScene.update(this.visualTime, delta);
    this.updateMapTiles();

    if (this.activePortal) {
      this.activePortal.mesh.rotation.y += delta * 1.6;
      const pulse = 1 + Math.sin(this.visualTime * 4) * 0.06;
      this.activePortal.mesh.scale.setScalar(pulse);
    }

    if (this.phase === "title") {
      const t = this.reducedMotion.matches ? 0 : this.visualTime;
      this.playerRig.body.position.y = Math.sin(t * 2.6) * 0.024;
      this.playerRig.body.rotation.x = 0;
      this.playerRig.root.rotation.y = this.preparing ? this.previewRotation : -0.38 + Math.sin(t * 0.8) * 0.095;
      this.playerRig.leftArm.rotation.x = -0.27 + Math.sin(t * 2.6) * 0.055;
      this.playerRig.rightArm.rotation.x = 0.26;
      this.playerRig.rightLeg.rotation.x = -0.22;
    } else if (this.playerRig.redBullAura.visible) {
      this.playerRig.redBullAura.rotation.z += delta * 3.5;
      const pulse = 1.15 + Math.sin(this.visualTime * 10) * 0.1;
      this.playerRig.redBullAura.scale.setScalar(pulse);
    }
  }

  private updateCameraTitle(_delta: number): void {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    const narrow = w < 690;
    this.fillLight.intensity = 1.85;
    if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.density = 0.023;
    this.sunLight.position.set(14, 21, 12);
    this.sunLight.target.position.set(0, 0, 0);
    this.camera.fov = 42;
    this.camera.position.set(0, narrow ? 3.6 : 2.65, narrow ? (this.preparing ? 10.1 : 11.7) : 6.45);
    this.camera.lookAt(0, 1.52, 0);
    this.camera.setViewOffset(w, h, narrow ? 0 : -w * 0.202, h * (narrow ? 0.285 : this.preparing ? 0.024 : 0.079), w, h);
  }

  private updateCameraPlaying(): void {
    // Lente mais longa para manter proporções perto das bordas. Em retrato,
    // preserva espaço nas laterais para desviar dos inimigos.
    const distance = 46.5 * Math.max(1, Math.min(1.55, 0.8 / this.camera.aspect));
    if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.density = MAP_DEFINITIONS[this.currentMapId].fogDensity;
    // A câmera se desloca junto com o jogador, sem inclinar nas curvas.
    const height = distance * 0.805;
    const back = distance * 0.593;
    this.camera.position.set(this.playerX, 0.98 + height, this.playerZ + back);
    this.camera.rotation.set(-Math.atan2(height, back), 0, 0);

    this.sunLight.position.set(this.playerX + 24, 38, this.playerZ + 18);
    this.sunLight.target.position.set(this.playerX, 0, this.playerZ);
    this.sunLight.target.updateMatrixWorld();
  }

  private triggerHitstop(durationMs: number, scale = 0.06): void {
    if (this.accessibility.reduceShake) return;
    this.hitstopRemaining = Math.max(this.hitstopRemaining, durationMs / 1000);
    this.timeScale = scale;
  }

  // =========================================================================
  // Simulação de Gameplay
  // =========================================================================

  private updateSimulation(dt: number, realDelta: number): void {
    this.elapsedSeconds += dt;
    this.stageElapsedSeconds += dt;
    if (this.trial && this.elapsedSeconds >= HERO_TRIAL.duration) {
      this.finishTrial("timeout");
      return;
    }
    // Ficar parado não rende pontos de sobrevivência
    if (this.idleSeconds < IDLE_GRACE_SECONDS) this.score += dt * 1.8;

    this.comboTime = Math.max(0, this.comboTime - dt);
    if (!this.comboTime) this.combo = 0;

    const newWave = Math.floor(this.elapsedSeconds / WAVE_SECONDS) + 1;
    if (newWave > this.wave) {
      this.wave = newWave;
      if (!this.temporaryRun && !this.activePortal && !this.enemies.some((e) => e.isBoss)) this.startWave();
    }

    if (this.clearShoutTimer > 0) {
      this.clearShoutTimer -= realDelta;
    } else if (this.speechTimer > 0) {
      this.speechTimer -= realDelta;
      if (this.speechTimer <= 0) this.speech = null;
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer -= realDelta;
      if (this.bannerTimer <= 0) {
        this.banner = null;
      }
    }

    this.updatePlayer(dt, realDelta);
    this.updatePortalCheck(dt);
    this.updateSpawning(dt);
    this.updateMapEventSteps(dt);
    this.updateWeapons(dt);
    this.updateBrasao(dt);
    this.updateBots(dt);
    this.updatePlayerProjectiles(dt);
    this.updateZones(dt);
    this.updateMeteors(dt);
    this.updateDangers(dt);
    this.updateEnemies(dt, realDelta);
    this.updateEnemyProjectiles(dt);
    this.updatePickups(dt);
    this.updateVfx(realDelta);
    this.updateDamageNumbers(realDelta);
    if (!this.temporaryRun) this.updateObjective(dt);
  }

  // Objetivo secundário opcional: segurar uma área da fase por alguns segundos.
  // Vale um nível e pontos; ignorar não tem custo além de perder a recompensa.
  private updateObjective(dt: number): void {
    if (this.phase !== "playing") return;
    const mapDef = MAP_DEFINITIONS[this.currentMapId];

    if (!this.objective) {
      if (
        this.stageObjectiveDone ||
        this.endlessMode ||
        this.activePortal ||
        this.stageElapsedSeconds < OBJECTIVE_START_SECOND ||
        this.enemies.some((e) => e.isBoss)
      ) {
        return;
      }
      const landmarks = this.mapScene.landmarks;
      const label = landmarks.length ? this.rng.pick(landmarks).label : mapDef.name;
      const angle = this.rng.range(0, Math.PI * 2);
      const pos = this.resolveArenaBounds(
        this.playerX + Math.cos(angle) * 22,
        this.playerZ + Math.sin(angle) * 22,
        2,
        this.mapScene.obstacles
      );
      const radius = 5.5;
      const { ring, fill } = this.objectiveMeshes(pos, radius);

      this.objective = { ring, fill, label, x: pos.x, z: pos.z, radius, held: 0, timeLeft: OBJECTIVE_TIME_LIMIT };
      this.showBanner(`Objetivo: segure ${label} por ${OBJECTIVE_HOLD_SECONDS}s`, "info", 3.2);
      this.audio.play("powerup");
      this.emitSnapshot(true);
      return;
    }

    const obj = this.objective;
    obj.timeLeft -= dt;
    const inside = Math.hypot(this.playerX - obj.x, this.playerZ - obj.z) <= obj.radius;
    if (inside) obj.held += dt;
    obj.fill.scale.setScalar(Math.max(0.01, (obj.held / OBJECTIVE_HOLD_SECONDS) * obj.radius));
    (obj.ring.material as THREE.MeshBasicMaterial).opacity = inside ? 1 : 0.6;

    if (obj.held >= OBJECTIVE_HOLD_SECONDS) {
      const bonus = 300 * mapDef.order;
      this.clearObjective(true);
      this.counters.objectives += 1;
      this.score += bonus;
      this.playerXp += this.playerXpToNext;
      this.spawnShockwave(obj.x, obj.z, obj.radius * 1.6, 0x34d399, 0.45);
      this.showBanner(`${obj.label} seguro! +1 nível e +${bonus} pts`, "pickup", 2.8);
      this.audio.play("combo");
      this.checkLevel();
      this.emitSnapshot(true);
    } else if (obj.timeLeft <= 0) {
      this.clearObjective(true);
      this.showBanner(`Objetivo perdido: ${obj.label}`, "info", 2.2);
      this.emitSnapshot(true);
    }
  }

  private clearObjective(done: boolean): void {
    if (this.objective) {
      this.removeObject(this.objective.ring);
      this.removeObject(this.objective.fill);
      this.objective = null;
    }
    if (done) this.stageObjectiveDone = true;
  }

  /** Inimigo de elite no meio da fase: mais vida e dano, recompensa garantida. */
  private spawnMiniboss(): void {
    const mapDef = MAP_DEFINITIONS[this.currentMapId];
    const diff = DIFFICULTIES[this.difficulty];
    const archetypeId = ELITES[this.currentMapId].id;
    const def = ENEMY_ARCHETYPES[archetypeId];
    const angle = this.rng.range(0, Math.PI * 2);
    const pos = this.resolveArenaBounds(
      this.playerX + Math.cos(angle) * 24,
      this.playerZ + Math.sin(angle) * 24,
      def.radius * 1.7,
      this.mapScene.obstacles
    );
    const rig = createEnemyRig(def, this.lib);
    rig.body.scale.multiplyScalar(1.7);
    rig.root.position.set(pos.x, 0, pos.z);
    this.scene.add(rig.root);
    const stageMult = mapDef.order >= 2 ? 2.2 + (mapDef.order - 2) * 0.1 : 1;
    const hp = Math.round(900 * mapDef.difficultyMultiplier * stageMult * diff.enemyHp * (1 + buildPressure(this.elapsedSeconds)));
    const name = `${def.name} Enfurecido`;
    this.enemies.push({
      id: this.nextEntityId++,
      archetypeId,
      isBoss: false,
      isFinalBoss: false,
      isMiniboss: true,
      displayName: name,
      displayTitle: "",
      bossTier: 0,
      baseScale: rig.body.scale.x,
      rig,
      x: pos.x,
      z: pos.z,
      vx: 0,
      vz: 0,
      hp,
      maxHp: hp,
      speed: def.speed * 1.12 * diff.enemySpeed * (this.hasMutator("horda_turbo") ? 1.15 : 1),
      damage: Math.round(def.damage * 1.5 * Math.sqrt(mapDef.difficultyMultiplier) * diff.enemyDamage),
      radius: def.radius * 1.7,
      hitFlash: 0,
      isFlashing: false,
      slowTimer: 0,
      slowFactor: 1,
      animPhase: 0,
      squashTimer: 0,
      attackCooldown: 1.4,
      bossState: "chase",
      bossStateTimer: 0,
      dashDirX: 0,
      dashDirZ: 0,
      bossMoveToggle: false,
      telegraphMesh: null,
      attackCount: 0,
      specialKind: null,
      specialIndex: 0,
      overclockTimer: 0,
      overclockShot: 0,
    });
    this.audio.play("boss_warn");
    this.showBanner(`${name} · ${ELITES[this.currentMapId].hint}`, "boss", 3);
  }

  private updateElite(e: EnemyInstance, dt: number, dx: number, dz: number, dist: number): void {
    if (e.bossState === "telegraph_burst") {
      e.bossStateTimer -= dt;
      if (e.telegraphMesh) {
        e.telegraphMesh.position.set(e.x, 0.09, e.z);
        e.telegraphMesh.scale.setScalar(1.8 + (1 - Math.max(0, e.bossStateTimer) / 0.7) * 1.4);
      }
      if (e.bossStateTimer > 0) return;
      if (e.telegraphMesh) {
        this.removeObject(e.telegraphMesh);
        e.telegraphMesh = null;
      }
      e.bossState = "chase";
      e.attackCooldown = 4.5;
      const damage = Math.round(e.damage * 0.75);
      const angle = Math.atan2(dx, dz);
      const bolt = (offset: number, speed: number) => {
        this.fireEnemyBolt(e.x, e.z, Math.sin(angle + offset), Math.cos(angle + offset),
          speed, damage, 0xffc456, e.displayName, e.archetypeId);
      };
      switch (e.archetypeId) {
        case "marcao":
          for (let i = -1; i <= 1; i++) {
            this.markDanger(this.playerX + dz * 4 * i, this.playerZ - dx * 4 * i, 2.15, damage, e.displayName, 1.4);
          }
          break;
        case "evangelion":
          this.markDanger(this.playerX, this.playerZ, 4, damage, e.displayName, 1.6, true);
          break;
        case "zkug":
          for (const speed of [8, 12, 16]) bolt(0, speed);
          break;
        case "tecladista":
          this.supportHorde(e);
          for (const offset of [-0.45, 0, 0.45]) bolt(offset, 10);
          break;
        default:
          for (let i = 0; i < 8; i++) bolt(i * Math.PI / 4, 9);
      }
      return;
    }
    if (dist > 22) return;
    e.attackCooldown -= dt;
    if (e.attackCooldown > 0) return;
    e.bossState = "telegraph_burst";
    e.bossStateTimer = 0.7;
    const ring = new THREE.Mesh(this.lib.ringUnit, this.telegraphMaterial(0xfb923c, 0.72));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(e.x, 0.09, e.z);
    ring.scale.setScalar(1.8);
    this.scene.add(ring);
    e.telegraphMesh = ring;
    this.audio.play("boss_charge");
  }

  private updatePortalCheck(dt: number): void {
    if (!this.activePortal) return;
    if (this.activePortal.delay > 0) {
      this.activePortal.delay = Math.max(0, this.activePortal.delay - dt);
      return;
    }
    const dist = Math.hypot(this.playerX - this.activePortal.x, this.playerZ - this.activePortal.z);
    if (dist <= 3.1) {
      this.advanceToNextMap();
    }
  }

  private updatePlayer(dt: number, realDelta: number): void {
    const redBullLevel = this.passives.get("estoque_redbull") ?? 0;
    if (redBullLevel > 0 && !this.activePortal && !this.hasMutator("sem_cura") && this.playerHp < this.playerMaxHp) {
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + redBullLevel * RED_BOY_REGEN * dt);
    }

    if (this.playerInvulnTimer > 0) {
      this.playerInvulnTimer = Math.max(0, this.playerInvulnTimer - dt);
    }

    if (this.redBullBoostTimer > 0) {
      this.redBullBoostTimer = Math.max(0, this.redBullBoostTimer - dt);
    }
    this.playerRig.redBullAura.visible = this.redBullBoostTimer > 0;

    let moveX = this.virtualMoveX;
    let moveZ = this.virtualMoveZ;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) moveZ -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) moveZ += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) moveX -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) moveX += 1;

    const mag = Math.hypot(moveX, moveZ);
    const speedBonus = 1 + (this.passives.get("velocidade_rasta") ?? 0) * 0.12;
    const redBullMult = this.redBullBoostTimer > 0 ? 1.28 : 1;
    this.chilled = Math.max(0, this.chilled - dt);
    const stride = this.talent === "corrida" ? 1.08 : this.talent === "coleta" ? 0.94 : 1;
    const heroSpeed = this.hero === "ovelhera_carioca" && this.combo >= 15 ? 1.08 : 1;
    const moveSpeed = PLAYER_BASE_STATS.speed * stride * heroSpeed * speedBonus * this.skillBonuses.moveSpeedMult * redBullMult * (this.chilled > 0 ? 0.55 : 1);

    this.moveVelocity.x = moveX * moveSpeed / Math.max(1, mag);
    this.moveVelocity.z = moveZ * moveSpeed / Math.max(1, mag);
    const wasCamping = this.campSeconds >= 6;
    this.idleSeconds = mag > 0.05 ? 0 : this.idleSeconds + dt;
    if (mag > 0.05) {
      this.playerX += this.moveVelocity.x * dt;
      this.playerZ += this.moveVelocity.z * dt;

      const targetAngle = Math.atan2(moveX, moveZ);
      let diff = targetAngle - this.playerFacing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.playerFacing += diff * Math.min(1, dt * 14);

      this.playerRunCycle += dt * 13 * redBullMult;
      const swing = Math.sin(this.playerRunCycle) * 0.62;
      this.playerRig.leftLeg.rotation.x = swing;
      this.playerRig.rightLeg.rotation.x = -swing;
      this.playerRig.leftArm.rotation.x = -swing * 0.75;
      this.playerRig.rightArm.rotation.x = swing * 0.75;
      this.playerRig.body.position.y = Math.abs(Math.sin(this.playerRunCycle)) * 0.11;
    } else {
      this.playerRig.leftLeg.rotation.x *= 0.82;
      this.playerRig.rightLeg.rotation.x *= 0.82;
      this.playerRig.leftArm.rotation.x *= 0.82;
      this.playerRig.rightArm.rotation.x *= 0.82;
      this.playerRig.body.position.y = Math.sin(this.visualTime * 3) * 0.04;
    }

    const resolved = this.resolveArenaBounds(
      this.playerX,
      this.playerZ,
      PLAYER_BASE_STATS.radius,
      this.mapScene.obstacles
    );
    this.playerX = resolved.x;
    this.playerZ = resolved.z;

    if (Math.hypot(this.playerX - this.anchorX, this.playerZ - this.anchorZ) > 6) {
      this.anchorX = this.playerX;
      this.anchorZ = this.playerZ;
      this.campSeconds = 0;
    } else if (!this.activePortal) {
      this.campSeconds += dt;
      if (!wasCamping && this.campSeconds >= 6) {
        this.showBanner("Parado demais: o cerco apertou. Mude de área!", "boss", 2.6);
      }
    }

    this.playerRig.root.position.set(this.playerX, 0, this.playerZ);
    this.playerRig.root.rotation.y = this.playerFacing;
    this.playerRig.body.rotation.x = -0.13 * Math.cos(this.playerFacing);

    if (this.playerHitFlash > 0) {
      this.playerHitFlash = Math.max(0, this.playerHitFlash - realDelta * 4.5);
      const flashMult = this.accessibility.reduceFlash ? 0.35 : 1.4;
      for (const mat of this.playerRig.hitMaterials) {
        mat.emissive.setHex(0xff2222);
        mat.emissiveIntensity = this.playerHitFlash * flashMult;
      }
    } else {
      for (const mat of this.playerRig.hitMaterials) {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
    }
  }

  private resolveArenaBounds(
    x: number,
    z: number,
    radius: number,
    obstacles: readonly ObstacleCollider[]
  ): { x: number; z: number } {
    let rx = x;
    let rz = z;

    // Mundo infinito: sem borda. Cada obstáculo existe em todos os blocos,
    // então testamos contra a cópia mais próxima.
    for (const obs of obstacles) {
      const minDist = radius + obs.radius;
      const dx = rx - nearestTileCopy(obs.x, rx);
      if (dx > minDist || dx < -minDist) continue;
      const dz = rz - nearestTileCopy(obs.z, rz);
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const push = minDist - dist;
        rx += (dx / dist) * push;
        rz += (dz / dist) * push;
      }
    }

    return { x: rx, z: rz };
  }

  // =========================================================================
  // Spawning Estilo Vampire Survivors (Hordas Grandes + Boss da Fase / Morango Final)
  // =========================================================================

  // A horda mira um ponto à frente do jogador. O alvo fica fixo por um segundo,
  // dando tempo de mudar de direção. Círculo cheio coincide com o instante do golpe.
  private markDanger(x: number, z: number, radius: number, damage: number, source: string, duration = 1, ice = false, hitsMobs = false) {
    const marker = new THREE.Mesh(this.lib.warningRing, ice ? this.lib.iceEdge : this.lib.warningEdge);
    const fill = new THREE.Mesh(this.lib.shadowCircle, ice ? this.lib.iceFill : this.lib.warningFill);
    marker.rotation.x = fill.rotation.x = -Math.PI / 2;
    marker.position.set(x, 0.21, z);
    fill.position.set(x, 0.2, z);
    marker.scale.setScalar(radius);
    fill.scale.setScalar(0.01);
    this.scene.add(marker, fill);
    this.dangers.push({ marker, fill, time: duration, duration, radius, damage, source, ice, hitsMobs });
  }

  private updateDangers(dt: number) {
    if (this.phase !== "playing" || this.activePortal) return;
    const stage = MAP_DEFINITIONS[this.currentMapId];
    const boss = this.enemies.find((e) => e.isBoss && e.hp > 0);
    const camping = this.campSeconds >= 6;
    const campOver = Math.max(0, this.campSeconds - 6);
    // Quem fica parado ou preso numa área pequena vira alvo fixo com pressão crescente.
    if (camping) {
      const cap = Math.max(1.5, 2.8 - campOver * 0.14);
      if (this.nextDanger > cap) this.nextDanger = cap;
    }
    this.nextDanger -= dt;
    // Os próprios golpes dos chefes ocupam a arena. Só empilha o cerco se o herói acampar.
    if (this.nextDanger <= 0 && (!boss || camping)) {
      const stageTight = stage.order >= 2 ? 1.5 : 0;
      this.nextDanger = boss
        ? (camping ? Math.max(1.6, 3.2 - campOver * 0.12) : 4.7)
        : Math.max(4.6, 13.5 - stageTight - this.elapsedSeconds / 140);
      const count = (boss ? 3 : this.elapsedSeconds > 240 ? 2 : 1) + (camping ? 1 : 0);
      const vx = this.moveVelocity.x;
      const vz = this.moveVelocity.z;
      const heading = Math.atan2(vx, vz);
      const radius = 2.8 + Math.min(0.8, stage.order * 0.15) + (camping ? Math.min(0.9, campOver * 0.08) : 0);
      const campMult = camping ? 1 + Math.min(1.0, campOver * 0.1) : 1;
      const baseDmg = Math.round((12 + stage.order * 4) * DIFFICULTIES[this.difficulty].enemyDamage * campMult);
      for (let i = 0; i < count; i++) {
        if (camping && i === count - 1) {
          this.markDanger(this.playerX, this.playerZ, radius * 1.05, baseDmg, boss?.displayName ?? "Cerco da horda", 0.9);
          continue;
        }
        const offset = i === 0 ? 0 : (i === 1 ? 1 : -1) * (this.wave % 2 ? -1 : 1) * radius * 1.75;
        const x = this.playerX + vx * 0.87 + offset * Math.cos(heading);
        const z = this.playerZ + vz * 0.87 - offset * Math.sin(heading);
        this.markDanger(x, z, radius, baseDmg, boss?.displayName ?? "Cerco da horda");
      }
      this.audio.play("boss_charge");
    }
    for (let i = this.dangers.length - 1; i >= 0; i--) {
      const zone = this.dangers[i]!;
      zone.time -= dt;
      zone.fill.scale.setScalar((1 - zone.time / zone.duration) * zone.radius);
      if (zone.time > 0) continue;
      const { x, z } = zone.marker.position;
      if (Math.hypot(this.playerX - x, this.playerZ - z) < zone.radius) {
        if (zone.ice && this.playerInvulnTimer <= 0) this.chilled = 1.65;
        this.damagePlayer(zone.damage, zone.source);
      }
      if (zone.hitsMobs) {
        for (const e of this.enemies) {
          if (e.hp <= 0 || e.isBoss) continue;
          if (Math.hypot(e.x - x, e.z - z) <= zone.radius + e.radius) {
            e.slowTimer = Math.max(e.slowTimer, 1.4);
            e.slowFactor = Math.min(e.slowFactor, 0.35);
            e.hp -= Math.round(e.maxHp * 0.45 + 140);
            if (e.hp <= 0) this.onEnemyKilled(e);
          }
        }
      }
      this.spawnBurstParticles(x, 0.3, z, zone.ice ? 0x59cdff : 0xff3c42, 9);
      this.spawnShockwave(x, z, zone.radius, zone.ice ? 0x59cdff : 0xfe4234, 0.23);
      this.scene.remove(zone.marker, zone.fill);
      this.dangers.splice(i, 1);
    }
  }

  // Alterna uma frente concentrada com um cerco que deixa uma rota de fuga.
  private startWave() {
    const surge = wavePace(this.elapsedSeconds) > 1;
    const arc = !surge && this.wave % 2 === 0;
    // No cerco, deixe a saída do lado oposto ao avanço do jogador.
    const spread = arc ? 1.35 : Math.PI * 1.68;
    const start = surge
      ? Math.atan2(this.moveVelocity.z, this.moveVelocity.x) - spread / 2
      : this.rng.range(0, Math.PI * 2);
    // Os primeiros cercos dão tempo para completar as escolhas iniciais.
    const count = Math.min(34, 4 + this.wave * 2) + (surge ? Math.min(18, this.wave) : 0);
    const cap = MAP_DEFINITIONS[this.currentMapId].maxEnemiesBase;
    for (let i = 0; i < count && this.enemies.length < cap; i++) {
      const theta = start + (i / count) * spread;
      this.spawnCommonEnemy((surge ? 15 : 18) + (i % 2) * 1.3, theta);
    }
    this.showBanner(surge ? "Cerco do Muro · saia pela brecha!" : `Onda ${this.wave}: o Muro mandou reforço.`, "wave", 2.1);
  }

  private updateTrialSpawning(): void {
    this.trialWaves(this.elapsedSeconds, this.spawnTrialEnemy);
    if (!this.stageBossSpawned && this.elapsedSeconds >= HERO_TRIAL.bossAt) {
      this.stageBossSpawned = true;
      this.spawnStageBoss(1);
    }
  }

  private updateSpawning(dt: number): void {
    if (this.trial) return this.updateTrialSpawning();
    if (this.bossRush) {
      if (!this.stageBossSpawned && this.stageElapsedSeconds >= 3 && this.phase === "playing") {
        this.stageBossSpawned = true;
        this.spawnStageBoss(++this.bossTierCounter);
      }
      return;
    }
    const mapDef = MAP_DEFINITIONS[this.currentMapId];
    const maxEnemies = mapDef.maxEnemiesBase;

    // Atração local antes do miniboss, separada do sorteio comum.
    const localTime = Math.floor(mapDef.bossSpawnSecond * 0.32) + 5;
    if (!this.endlessMode && this.stageElapsedSeconds >= localTime && this.stageElapsedSeconds - dt < localTime) {
      const x = this.playerX, z = this.playerZ;
      const damage = Math.round((10 + mapDef.order * 3) * DIFFICULTIES[this.difficulty].enemyDamage);
      switch (this.currentMapId) {
        case "ilha_avo_romeno":
          for (const item of this.pickups) if (item.kind.startsWith("xp_")) item.magnetized = true;
          this.showBanner("Maré do Naque · a correnteza trouxe as gemas", "pickup", 3);
          break;
        case "coronel_fabriciano":
          for (let i = -2; i <= 2; i++) this.markDanger(x + i * 4, z, 2.2, damage, "Obra em Fabriciano", 1.6 + i * 0.18);
          this.spawnPickup("redbull", x, z - 7, 0);
          this.showBanner("Obra em Fabriciano · saia da faixa e pegue o Red Boy", "wave", 3);
          break;
        case "rio_de_janeiro":
          for (const side of [-1, 1]) for (let i = 0; i < 8 && this.enemies.length < maxEnemies; i++) {
            this.spawnCommonEnemy(16, side * Math.PI / 2 + (i - 3.5) * 0.14);
          }
          this.spawnPickup("magnet", x, z + 8, 0);
          this.showBanner("Torcida do Rio · escape pelas pontas e pegue o ímã", "wave", 3);
          break;
        case "curitiba":
          for (let i = 0; i < 8; i++) this.markDanger(x + Math.sin(i * Math.PI / 4) * 7,
            z + Math.cos(i * Math.PI / 4) * 7, 2.4, damage, "Geada de Curitiba", 2.2, true);
          this.showBanner("Geada de Curitiba · fique no centro ou saia do círculo", "wave", 3);
          break;
        case "sao_luis":
          for (let i = 0; i < 4; i++) this.markDanger(x, z + 4 * i, 2.6, damage, "Batida de São Luís", 1.5 + i * 0.55);
          this.spawnPickup("fechar_live", x, z + 12, 0);
          this.showBanner("Batida de São Luís · siga o ritmo até o orbe", "wave", 3);
          break;
      }
    }

    // Evento exclusivo da cidade aos 58% do tempo até o chefe (uma vez por fase).
    const exclusiveTime = Math.floor(mapDef.bossSpawnSecond * 0.58);
    if (!this.endlessMode && !this.stageMapEventDone && !this.activePortal && this.stageElapsedSeconds >= exclusiveTime) {
      this.stageMapEventDone = true;
      this.triggerMapExclusiveEvent(mapDef);
    }

    // Um evento sorteado por fase, depois do miniboss. Cruzar o instante dispara uma vez,
    // inclusive ao retomar um save, sem um novo contador no arquivo.
    const eventTime = Math.floor(mapDef.bossSpawnSecond * 0.7) + 7;
    if (!this.endlessMode && this.stageElapsedSeconds >= eventTime && this.stageElapsedSeconds - dt < eventTime) {
      const event = stageEvent(this.rng.seed, mapDef.order);
      if (event === "ima") {
        for (const item of this.pickups) if (item.kind.startsWith("xp_")) item.magnetized = true;
        this.showBanner("Mutirão do chat · todas as gemas vêm até você", "pickup", 3);
      } else if (event === "intervalo") {
        for (const x of [-7, 7]) this.spawnPickup("redbull", this.playerX + x, this.playerZ, 0);
        this.showBanner("Intervalo da live · duas latas de Red Boy", "pickup", 3);
      } else {
        for (let i = 0; i < 16 && this.enemies.length < maxEnemies; i++) this.spawnCommonEnemy(22, i * Math.PI / 8);
        this.spawnPickup("fechar_live", this.playerX, this.playerZ - 9, 0);
        this.showBanner("Invasão do Muro · pegue o orbe vermelho", "wave", 3);
      }
    }

    // Latas de Red Boy espalhadas pelo mapa grande para incentivar exploração
    this.worldRedBullTimer -= dt;
    if (this.worldRedBullTimer <= 0) {
      // Raros: ~20% da frequência anterior (antes 18-26s, até 5 por perto)
      this.worldRedBullTimer = this.rng.range(90, 130);
      // Só conta as latas próximas para as distantes não bloquearem novas aparições.
      const activeRedBulls = this.pickups.filter(
        (p) =>
          p.kind === "redbull" && Math.hypot(p.x - this.playerX, p.z - this.playerZ) < 90
      ).length;
      if (activeRedBulls < 2) {
        const angle = this.rng.range(0, Math.PI * 2);
        const dist = this.rng.range(18, 42);
        const pos = this.resolveArenaBounds(
          this.playerX + Math.cos(angle) * dist,
          this.playerZ + Math.sin(angle) * dist,
          1.2,
          this.mapScene.obstacles
        );
        this.spawnPickup("redbull", pos.x, pos.z, 0);
      }
    }

    // Spawn do Boss da fase (Fases 1-4: Guardião da Fase | Fase 5 São Luís: BOSS FINAL MORANGO!)
    const hasBoss = this.enemies.some((e) => e.isBoss);
    if (!this.stageBossSpawned && !hasBoss && this.stageElapsedSeconds >= mapDef.bossSpawnSecond) {
      this.stageBossSpawned = true;
      this.bossTierCounter += 1;
      this.spawnStageBoss(this.bossTierCounter);
    } else if (this.endlessMode && !hasBoss) {
      this.endlessBossTimer -= dt;
      if (this.endlessBossTimer <= 0) {
        this.endlessBossTimer = endlessBossDelay(this.endlessBossKills);
        this.bossTierCounter += 1;
        this.spawnStageBoss(this.bossTierCounter);
      }
    }

    if (
      !this.stageMinibossSpawned &&
      !this.endlessMode &&
      !hasBoss &&
      !this.stageBossSpawned &&
      this.stageElapsedSeconds >= mapDef.bossSpawnSecond * MINIBOSS_TIME_FRACTION
    ) {
      this.stageMinibossSpawned = true;
      this.spawnMiniboss();
    }

    // Horda estilo Vampire Survivors (lotes crescentes de 2 a 6 inimigos por ciclo!)
    if (this.activePortal) return;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.enemies.length < maxEnemies) {
      const rampSeconds = this.elapsedSeconds * DIFFICULTY_TIME_SCALE;
      const baseInterval = spawnInterval(this.elapsedSeconds, mapDef.difficultyMultiplier, DIFFICULTIES[this.difficulty], hasBoss);
      this.spawnTimer = this.hasMutator("horda_turbo") ? baseInterval / 1.25 : baseInterval;

      const batchSize =
        rampSeconds > 210
          ? 6
          : rampSeconds > 120
            ? 4
            : rampSeconds > 52
              ? 3
              : 2;

      for (let i = 0; i < batchSize; i++) {
        if (this.enemies.length >= maxEnemies) break;
        this.spawnCommonEnemy();
      }
    }
  }

  private pickEnemyArchetype(): EnemyArchetypeId {
    const mapDef = MAP_DEFINITIONS[this.currentMapId];
    // Nas fases 2+, os inimigos comuns já podem aparecer mais cedo!
    const effectiveTime = this.elapsedSeconds * DIFFICULTY_TIME_SCALE * (1 + (mapDef.order - 1) * 0.28);
    const eligible = HORDE_BY_MAP[this.currentMapId].filter(
      (id) => effectiveTime >= ENEMY_ARCHETYPES[id].minSpawnSecond
    );
    let totalWeight = 0;
    for (const id of eligible) totalWeight += ENEMY_ARCHETYPES[id].spawnWeight;
    let roll = this.rng.next() * totalWeight;
    for (const id of eligible) {
      roll -= ENEMY_ARCHETYPES[id].spawnWeight;
      if (roll <= 0) return id;
    }
    return eligible[0] ?? "fubass";
  }

  private spawnCommonEnemy(fixedDist?: number, heading?: number, forcedId?: EnemyArchetypeId): void {
    const mapDef = MAP_DEFINITIONS[this.currentMapId];
    const archetypeId = forcedId ?? this.pickEnemyArchetype();
    const def = ENEMY_ARCHETYPES[archetypeId];
    const angle = heading ?? this.rng.range(0, Math.PI * 2);
    const dist = fixedDist ?? this.rng.range(24, 34);

    let sx = this.playerX + Math.cos(angle) * dist;
    let sz = this.playerZ + Math.sin(angle) * dist;
    const clamped = this.resolveArenaBounds(sx, sz, def.radius, this.mapScene.obstacles);
    sx = clamped.x;
    sz = clamped.z;

    if (Math.hypot(sx - this.playerX, sz - this.playerZ) < 8) {
      const oppAngle = Math.atan2(-this.playerZ, -this.playerX) + this.rng.range(-0.6, 0.6);
      sx = this.playerX + Math.cos(oppAngle) * 24;
      sz = this.playerZ + Math.sin(oppAngle) * 24;
    }

    // Depois da campanha, o infinito usa crescimento sem teto via combatBalance.
    const rampSeconds = Math.min(this.elapsedSeconds, 1900) * DIFFICULTY_TIME_SCALE;
    // Quem começa em uma cidade avançada ainda entra com Pedra no nível 1.
    const stageScale = 1 + (mapDef.difficultyMultiplier - 1) * Math.min(1, this.elapsedSeconds / 120);
    const elite = heading !== undefined && this.elapsedSeconds >= 50 && this.enemies.length % 4 === 0;
    let eliteMod: EliteModifierId | undefined;
    if (elite && this.elapsedSeconds >= 90 && !this.trial && !this.bossRush) {
      if (this.rng.chance(eliteModifierChance(mapDef.order, this.endlessMode))) {
        eliteMod = this.rng.pick(eligibleEliteModifiers(this.endlessMode ? 5 : mapDef.order));
      }
    }
    const rig = createEnemyRig(def, this.lib, { eliteMod });
    rig.root.position.set(sx, 0, sz);
    this.scene.add(rig.root);

    const diff = DIFFICULTIES[this.difficulty];
    const endlessHp = this.endlessMode ? endlessHpMult(this.endlessBossKills) : 1;
    const endlessDmg = this.endlessMode ? endlessDamageMult(this.endlessBossKills) : 1;
    const endlessSpd = this.endlessMode ? endlessSpeedMult(this.endlessBossKills) : 1;
    const hpScale = hordeHealth(this.elapsedSeconds, mapDef.difficultyMultiplier, diff);
    const damageScale = THREE.MathUtils.lerp(1, diff.enemyDamage, Math.min(1, this.elapsedSeconds / 75));
    // Os atiradores das formações precisam disparar antes de serem varridos
    // pelas evoluções. O disparo ainda exige entrar no alcance da arma.
    const firstShot = heading !== undefined && def.role === "skirmisher"
      ? 1 - 0.6 * buildPressure(this.elapsedSeconds)
      : 1;
    const modHpMult = eliteMod === "blindado" ? 1.55 : eliteMod === "frenetico" ? 0.85 : 1;
    const modSpdMult = eliteMod === "frenetico" ? 1.35 : 1;
    const modCdMult = eliteMod === "frenetico" ? 0.7 : 1;
    const hp = Math.round(def.baseHp * (elite ? 3.5 : 1) * modHpMult * hpScale * endlessHp);
    if (elite) rig.body.scale.multiplyScalar(1.23);
    this.enemies.push({
      id: this.nextEntityId++,
      archetypeId,
      isBoss: false,
      isFinalBoss: false,
      isMiniboss: false,
      isElite: elite,
      eliteMod,
      vampiricTimer: eliteMod === "vampirico" ? 5.5 : undefined,
      displayName: def.name,
      displayTitle: "",
      bossTier: 0,
      baseScale: rig.body.scale.x,
      rig,
      x: sx,
      z: sz,
      vx: 0,
      vz: 0,
      hp,
      maxHp: hp,
      speed: def.speed * (1 + Math.min(0.72, rampSeconds / 400)) * (elite ? 1.45 : 1) * modSpdMult * endlessSpd * diff.enemySpeed * (this.hasMutator("horda_turbo") ? 1.15 : 1),
      damage: Math.round(
        def.damage *
          (1 + rampSeconds / 630) *
          Math.sqrt(stageScale) *
          damageScale *
          endlessDmg
      ),
      radius: def.radius * (elite ? 1.23 : 1),
      hitFlash: 0,
      isFlashing: false,
      slowTimer: 0,
      slowFactor: 1,
      animPhase: this.fxRng.range(0, Math.PI * 2),
      squashTimer: 0,
      attackCooldown: def.rangedCooldown ? this.rng.range(1.2, def.rangedCooldown) * firstShot * modCdMult : 0,
      bossState: "chase",
      bossStateTimer: 0,
      dashDirX: 0,
      dashDirZ: 0,
      bossMoveToggle: false,
      telegraphMesh: null,
      attackCount: 0,
      specialKind: null,
      specialIndex: 0,
      overclockTimer: 0,
      overclockShot: 0,
    });
  }

  private updateMapEventSteps(dt: number): void {
    for (let i = this.mapEventSteps.length - 1; i >= 0; i--) {
      const step = this.mapEventSteps[i]!;
      step.delay -= dt;
      if (step.delay <= 0) {
        this.mapEventSteps.splice(i, 1);
        if (this.phase === "playing" && !this.activePortal) step.run();
      }
    }
  }

  private triggerMapExclusiveEvent(mapDef: MapDefinition): void {
    const meta = MAP_EXCLUSIVE_EVENTS[mapDef.id];
    const diff = DIFFICULTIES[this.difficulty];
    const maxEnemies = mapDef.maxEnemiesBase;
    const baseDmg = Math.round((14 + mapDef.order * 4) * diff.enemyDamage);
    this.audio.play("boss_warn");
    this.showBanner(meta.banner, "wave", 3.4);

    switch (meta.id) {
      case "feixe_anunnaki": {
        for (let i = 0; i < 3; i++) {
          this.mapEventSteps.push({
            delay: i * 2.1,
            run: () => {
              const tx = this.playerX + this.moveVelocity.x * 0.45;
              const tz = this.playerZ + this.moveVelocity.z * 0.45;
              this.markDanger(tx, tz, 3.2, baseDmg, meta.name, 1.3, true);
              if (i === 2) {
                this.mapEventSteps.push({
                  delay: 1.4,
                  run: () => {
                    this.spawnPickup("redbull", tx, tz, 0);
                    for (let g = 0; g < 3; g++) {
                      const a = (g / 3) * Math.PI * 2;
                      this.spawnPickup("xp_big", tx + Math.cos(a) * 1.8, tz + Math.sin(a) * 1.8, 14);
                    }
                  },
                });
              }
            },
          });
        }
        break;
      }
      case "migracao_muro": {
        const heading = Math.atan2(this.moveVelocity.z, this.moveVelocity.x);
        for (let i = 0; i < 10 && this.enemies.length < maxEnemies; i++) {
          const theta = heading - Math.PI * 0.65 + (i / 9) * Math.PI * 1.3;
          this.spawnCommonEnemy(14, theta, i % 3 === 0 ? "evangelion" : "paraiba");
        }
        for (const side of [-0.55, 0.55]) {
          if (this.enemies.length < maxEnemies) this.spawnCommonEnemy(14.5, heading + side, "marcao");
        }
        this.mapEventSteps.push({
          delay: 5.5,
          run: () => this.spawnPickup("magnet", this.playerX + Math.cos(heading) * 6, this.playerZ + Math.sin(heading) * 6, 0),
        });
        break;
      }
      case "arrastao_orla": {
        const sweep = () => {
          for (const side of [-1, 1]) {
            for (let i = 0; i < 8 && this.enemies.length < maxEnemies; i++) {
              this.spawnCommonEnemy(17, side * Math.PI / 2 + (i - 3.5) * 0.14, i % 3 === 0 ? "zkug" : "fubass");
            }
          }
        };
        this.mapEventSteps.push({ delay: 1.2, run: sweep });
        this.mapEventSteps.push({
          delay: 3.6,
          run: () => {
            sweep();
            this.spawnPickup("redbull", this.playerX, this.playerZ + 6, 0);
          },
        });
        break;
      }
      case "biarticulado_expresso": {
        const dir = Math.atan2(this.moveVelocity.x, this.moveVelocity.z);
        const dx = Math.sin(dir), dz = Math.cos(dir);
        const ox = this.playerX, oz = this.playerZ;
        const busDmg = Math.round(35 * diff.enemyDamage);
        for (let i = -2; i <= 3; i++) {
          this.markDanger(ox + dx * i * 3.8, oz + dz * i * 3.8, 2.4, busDmg, meta.name, 1.6 + (i + 2) * 0.12, false, true);
        }
        this.mapEventSteps.push({
          delay: 2.4,
          run: () => {
            for (let g = 0; g < 4; g++) {
              this.spawnPickup("xp_big", ox + dx * (g - 1.5) * 2.4, oz + dz * (g - 1.5) * 2.4, 14);
            }
          },
        });
        break;
      }
      case "caranguejada": {
        const boil = () => {
          for (let i = 0; i < 4; i++) {
            const a = (i / 4) * Math.PI * 2 + this.rng.range(-0.25, 0.25);
            this.markDanger(this.playerX + Math.cos(a) * 5.2, this.playerZ + Math.sin(a) * 5.2, 2.6, baseDmg, meta.name, 1.2);
          }
          for (let i = 0; i < 3 && this.enemies.length < maxEnemies; i++) {
            this.spawnCommonEnemy(16, (i / 3) * Math.PI * 2, i % 2 === 0 ? "pastor_binaldo" : "tecladista");
          }
        };
        boil();
        this.mapEventSteps.push({ delay: 2.6, run: boil });
        this.mapEventSteps.push({
          delay: 5.2,
          run: () => this.spawnPickup("fechar_live", this.playerX, this.playerZ + 7, 0),
        });
        break;
      }
    }
  }

  private bossMapId(archetypeId: EnemyArchetypeId): MapId {
    switch (archetypeId) {
      case "evostt": return "ilha_avo_romeno";
      case "lucas_podolski": return "coronel_fabriciano";
      case "shady": return "rio_de_janeiro";
      case "surskity": return "curitiba";
      case "morango": return "sao_luis";
      default: return this.currentMapId;
    }
  }

  private spawnStageBoss(tier: number): void {
    const mapDef = this.endlessMode
      ? MAP_DEFINITIONS[endlessBossMap(this.endlessBossKills)]
      : MAP_DEFINITIONS[this.currentMapId];
    const archetypeId = mapDef.bossArchetypeId;
    const def = ENEMY_ARCHETYPES[archetypeId];
    const isFinalBoss = mapDef.isFinalStage;

    const scaleOverride = isFinalBoss ? def.scale : def.scale * 1.65;
    const radius = isFinalBoss ? def.radius : def.radius * 1.55;

    const angle = this.trial ? -Math.PI / 2 : this.rng.range(0, Math.PI * 2);
    const distance = this.trial ? 10 : 25;
    const pos = this.resolveArenaBounds(
      this.playerX + Math.cos(angle) * distance,
      this.playerZ + Math.sin(angle) * distance,
      radius,
      this.mapScene.obstacles
    );

    const rig = createEnemyRig(def, this.lib, {
      isStageBoss: true,
      isFinalBoss,
      scaleOverride,
    });
    rig.root.position.set(pos.x, 0, pos.z);
    this.scene.add(rig.root);

    const diff = DIFFICULTIES[this.difficulty];
    const tierGrowth = this.endlessMode ? Math.min(tier - 1, 4) + Math.sqrt(Math.max(0, tier - 5)) : tier - 1;
    let hp = bossHealth(tier, diff);
    if (this.endlessMode && isFinalBoss) hp = Math.round(hp * 1.25);
    if (this.trial) hp = HERO_TRIAL.bossHp;
    if (this.bossRush) hp = bossRushHealth(tier, diff);
    this.hitsDuringBoss = 0;
    this.bossGuardBrokenShown = false;
    this.bossEnrageShown = false;
    const bossSpeedScale = (1 + (diff.enemySpeed - 1) * 0.6) * (this.endlessMode ? endlessSpeedMult(this.endlessBossKills) : 1);
    const endlessDmg = this.endlessMode ? endlessDamageMult(this.endlessBossKills) : 1;

    this.enemies.push({
      id: this.nextEntityId++,
      archetypeId,
      isBoss: true,
      isFinalBoss,
      isMiniboss: false,
      displayName: mapDef.bossDisplayName,
      displayTitle: mapDef.bossTitle,
      bossTier: tier,
      baseScale: scaleOverride,
      rig,
      x: pos.x,
      z: pos.z,
      vx: 0,
      vz: 0,
      hp,
      maxHp: hp,
      speed: ((isFinalBoss ? def.speed : def.speed * 1.05) + tierGrowth * 0.2) * bossSpeedScale * (this.hasMutator("horda_turbo") ? 1.15 : 1),
      damage: Math.round(((isFinalBoss ? def.damage : 18 * mapDef.difficultyMultiplier) + tierGrowth * 4) * diff.enemyDamage * endlessDmg),
      radius,
      hitFlash: 0,
      isFlashing: false,
      slowTimer: 0,
      slowFactor: 1,
      animPhase: 0,
      squashTimer: 0,
      attackCooldown: 1.6,
      bossState: "chase",
      bossStateTimer: 0,
      dashDirX: 0,
      dashDirZ: 0,
      bossMoveToggle: false,
      telegraphMesh: null,
      cruzTelegraphMesh: null,
      attackCount: 0,
      specialKind: null,
      specialIndex: 0,
      overclockTimer: 0,
      overclockShot: 0,
    });

    this.nextDanger = 3.5;
    this.audio.play("boss_warn");
    this.say(mapDef.bossDisplayName, STAGE_STORY[mapDef.id].bossAppear);
    this.emitSnapshot(true);
  }

  private spawnStagePortal(x: number, z: number): void {
    const mapDef = MAP_DEFINITIONS[this.currentMapId];
    if (!mapDef.nextMapId) return;
    const nextDef = MAP_DEFINITIONS[mapDef.nextMapId];

    if (this.activePortal) {
      this.removeObject(this.activePortal.mesh);
      this.activePortal = null;
    }

    // Se o chefe morreu colado no jogador, afasta um pouco o portal e espera 1,5 s para coletar os drops.
    let px = x;
    let pz = z;
    const dx = x - this.playerX;
    const dz = z - this.playerZ;
    const d = Math.hypot(dx, dz);
    if (d < 5) {
      const a = d > 0.01 ? Math.atan2(dz, dx) : this.playerFacing + Math.PI;
      px = this.playerX + Math.cos(a) * 5;
      pz = this.playerZ + Math.sin(a) * 5;
    }
    const pos = this.resolveArenaBounds(px, pz, 2.5, this.mapScene.obstacles);
    const mesh = createStagePortalMesh(this.lib);
    mesh.position.set(pos.x, 0, pos.z);
    this.scene.add(mesh);

    this.activePortal = {
      mesh,
      x: pos.x,
      z: pos.z,
      nextMapId: nextDef.id,
      nextMapName: nextDef.name,
      delay: 1.5,
    };

    this.showBanner(`Portal aberto pra ${nextDef.name}! Entra ou aperta E, boi.`, "pickup", 4.5);
  }

  // =========================================================================
  // Armas da Lore
  // =========================================================================

  private getCooldownMultiplier(): number {
    const hypeLevel = this.passives.get("hype_live") ?? 0;
    const tempo = this.hero === "ovelhera_raid" ? (this.combo >= 10 ? 0.9 : 1.04) : 1;
    return [1, 0.93, 0.87, 0.81, 0.76, 0.72][hypeLevel]! * tempo * this.skillBonuses.cooldownMult;
  }

  private getAreaMultiplier(): number {
    return 1 + (this.passives.get("pano") ?? 0) * 0.08 + (this.hero === "ovelhera_carioca" ? 0.15 : 0);
  }

  private getActiveSynergies(): SynergyId[] {
    return SYNERGIES.filter((s) => this.weapons.has(s.weapons[0]) && this.weapons.has(s.weapons[1])).map((s) => s.id);
  }

  private updateWeapons(dt: number): void {
    const cdMult = this.getCooldownMultiplier();
    if (this.surtoEcho > 0) {
      this.surtoEcho -= dt;
      if (this.surtoEcho <= 0) this.fireSurto(5, true);
    }

    for (const [weaponId, level] of this.weapons.entries()) {
      const remaining = (this.weaponCooldowns.get(weaponId) ?? 0) - dt;
      if (remaining > 0) {
        this.weaponCooldowns.set(weaponId, remaining);
        continue;
      }

      this.surtoCdRefund = 0;
      switch (weaponId) {
        case "cadeira":
        case "muro":
        case "raid":
        case "bilu":
          this.fireLiveSkill(weaponId, level);
          break;
        case "pedra":
          this.firePedra(level);
          break;
        case "surto":
          this.fireSurto(level);
          break;
        case "engrossar_voz":
          this.fireEngrossarVoz(level);
          break;
        case "professor_maconha":
          this.fireProfessorMaconha(level);
          break;
        case "chuva_tempero":
          this.fireChuvaTempero(level);
          break;
        case "esculacho":
          this.fireEsculacho(level);
          break;
        case "brasao":
          this.fireBrasao(level);
          break;
        case "bot_live":
          this.fireBotLive(level);
          break;
      }

      // Cada arma e evolução ganha uma chamada por fase, sem narrar cada tiro.
      if (!this.speech && this.clearShoutTimer <= 0 && this.elapsedSeconds >= this.nextSkillShout && this.enemies.length) {
        const name = this.evolutions.has(weaponId) ? EVOLUTIONS[weaponId].name : WEAPON_DEFINITIONS[weaponId].name;
        if (!this.said.has(name)) {
          this.said.add(name);
          this.speech = { speaker: "Ovelhera", line: name + "!", kind: "skill" };
          this.speechTimer = 1.45;
          this.nextSkillShout = this.elapsedSeconds + 10;
        }
      }
      const nextCd = Math.max(0.25, weaponCooldown(weaponId, level) * cdMult - (weaponId === "surto" ? this.surtoCdRefund : 0));
      this.weaponCooldowns.set(weaponId, nextCd);
    }
  }

  private strikeLine(x: number, z: number, tx: number, tz: number, color: number, width = 0.15): void {
    const mesh = new THREE.Mesh(this.lib.boxUnit, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.82, depthWrite: false,
    }));
    mesh.position.set((x + tx) / 2, width > 1 ? 0.15 : 1.05, (z + tz) / 2);
    mesh.rotation.y = Math.atan2(tx - x, tz - z);
    mesh.scale.set(width, 0.11, Math.hypot(tx - x, tz - z));
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, maxRadius: 0, elapsed: 0, duration: 0.22 });
  }

  private fireLiveSkill(id: "cadeira" | "muro" | "raid" | "bilu", level: number): void {
    const x = this.playerX, z = this.playerZ;
    const nearest = this.findNearestEnemy(x, z);
    if (!nearest) return;
    const color = WEAPON_DEFINITIONS[id].accentHex;
    const evolved = this.evolutions.has(id);
    this.audio.play(id);
    const area = this.getAreaMultiplier();
    if (id === "bilu") {
      const hit = new Set<number>();
      let from = { x, z };
      let target: EnemyInstance | null = nearest;
      while (target && hit.size < (evolved ? 12 : level + 3)) {
        if (hit.size && Math.hypot(target.x - from.x, target.z - from.z) > (evolved ? 14 : 10)) break;
        hit.add(target.id);
        this.strikeLine(from.x, from.z, target.x, target.z, color);
        const charged = this.weapons.has("professor_maconha") && target.slowTimer > 0;
        if (charged) this.synergiesTriggered.add("frequencia_alien");
        const firstMult = evolved && hit.size === 1 ? 1.25 : 1;
        this.damageEnemy(target, (22 + 9 * level) * firstMult, 0, 0, charged, id, charged);
        from = target;
        target = this.findNearestEnemy(from.x, from.z, hit);
      }
      return;
    }
    if (id === "raid") {
      // Prioriza chefe/miniboss no alcance para não desperdiçar disparos em mobs feridos.
      let target: EnemyInstance | null = null;
      for (const e of this.enemies) {
        if (e.hp > 0 && (e.isBoss || e.isMiniboss) && Math.hypot(e.x - x, e.z - z) < 22) {
          target = e;
          break;
        }
      }
      if (!target) {
        target = nearest;
        for (const e of this.enemies) {
          if (e.hp > 0 && e.hp / e.maxHp < target.hp / target.maxHp && Math.hypot(e.x - x, e.z - z) < 22) target = e;
        }
      }
      const radius = (3.5 + level * 0.6) * area;
      this.spawnShockwave(target.x, target.z, radius, color, 0.32);
      const evoMult = evolved ? 1.25 : 1;
      for (const e of this.enemies) {
        const d = Math.hypot(e.x - target.x, e.z - target.z);
        if (d > radius + e.radius) continue;
        e.markedTimer = Math.max(e.markedTimer ?? 0, 2.5);
        const kb = evolved ? 7 : 0;
        const nx = d > 0.01 ? (e.x - target.x) / d : 0;
        const nz = d > 0.01 ? (e.z - target.z) / d : 0;
        this.damageEnemy(e, (37 + 17 * level) * evoMult * (target === e || evolved ? 1 : 0.5), nx * kb, nz * kb, false, id);
      }
      return;
    }
    const angle = Math.atan2(nearest.x - x, nearest.z - z);
    const dx = Math.sin(angle), dz = Math.cos(angle);
    if (id === "muro") {
      const back = evolved ? 18 : 0;
      const width = (4 + level) * area;
      this.strikeLine(x - dx * back, z - dz * back, x + dx * 18, z + dz * 18, color, width);
      for (const e of this.enemies) {
        const along = (e.x - x) * dx + (e.z - z) * dz;
        const side = (e.x - x) * dz - (e.z - z) * dx;
        if (along < -back || along > 18 || Math.abs(side) > width / 2 + e.radius) continue;
        e.slowTimer = Math.max(e.slowTimer, evolved ? 1.6 : 1);
        e.slowFactor = Math.min(e.slowFactor, 0.55);
        this.damageEnemy(e, (28 + level * 14) * (evolved ? 1.25 : 1), dx * 6, dz * 6, false, id);
      }
      return;
    }
    const radius = (5 + level) * area;
    if (evolved) this.spawnShockwave(x, z, radius, color, 0.28);
    else for (const a of [angle - 1.15, angle, angle + 1.15]) {
      this.strikeLine(x, z, x + radius * Math.sin(a), z + radius * Math.cos(a), color, 0.35);
    }
    for (const e of this.enemies) {
      const dist = Math.hypot(e.x - x, e.z - z) || 0.01;
      if (dist > radius + e.radius) continue;
      const nx = (e.x - x) / dist, nz = (e.z - z) / dist;
      if (!evolved && nx * dx + nz * dz < Math.cos(1.15)) continue;
      const cornered = this.weapons.has("muro") && e.slowTimer > 0;
      if (cornered) this.synergiesTriggered.add("cantinho_fechado");
      this.damageEnemy(e, (26 + level * 14) * (evolved ? 1.2 : 1), nx * 15, nz * 15, cornered, id, cornered);
    }
  }

  private findNearestEnemy(fromX: number, fromZ: number, exclude?: Set<number>): EnemyInstance | null {
    let best: EnemyInstance | null = null;
    let bestDistSq = Infinity;
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      if (exclude?.has(e.id)) continue;
      const dx = e.x - fromX;
      const dz = e.z - fromZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = e;
      }
    }
    return best;
  }

  private syncAreaEffects(): void {
    if (this.zones.length || this.meteors.length) this.areaEffects ??= new AreaEffects(this.scene);
    this.areaEffects?.sync(
      this.zones, this.meteors, this.elapsedSeconds,
      this.quality === "low" || this.accessibility.particleDensity === "low",
      this.reducedMotion.matches || this.accessibility.reduceShake
    );
  }

  private stoneMesh(scale: number) {
    const mesh = new THREE.Mesh(
      this.lib.dodecahedron,
      new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        roughness: 0.85,
        emissive: 0x475569,
        emissiveIntensity: 0.25,
      })
    );
    mesh.scale.setScalar(scale);
    mesh.position.set(this.playerX, 1.1, this.playerZ);
    this.scene.add(mesh);
    return mesh;
  }

  private voiceMesh(radius: number, angle: number) {
    const waveMesh = new THREE.Mesh(
      this.lib.torusUnit,
      new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0.92,
      })
    );
    waveMesh.scale.set(radius * 1.35, radius * 0.65, 1);
    waveMesh.rotation.x = Math.PI / 2;
    waveMesh.rotation.z = -angle;
    waveMesh.position.set(this.playerX, 0.85, this.playerZ);
    this.scene.add(waveMesh);
    return waveMesh;
  }

  private orbMesh() {
    const orb = new THREE.Mesh(
      this.lib.octahedron,
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xf43f5e,
        emissiveIntensity: 0.9,
        roughness: 0.2,
      })
    );
    orb.scale.setScalar(1.1);
    orb.position.set(this.playerX, 1.15, this.playerZ);
    this.scene.add(orb);
    return orb;
  }

  private objectiveMeshes(pos: {x: number; z: number}, radius: number) {
    const ring = new THREE.Mesh(
      this.lib.ringUnit,
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
    );
    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(1, 40),
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.16, depthWrite: false })
    );
    ring.rotation.x = fill.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, 0.12, pos.z);
    fill.position.set(pos.x, 0.11, pos.z);
    ring.scale.setScalar(radius);
    fill.scale.setScalar(0.01);
    this.scene.add(ring, fill);
    return { ring, fill };
  }

  private firePedra(level: number): void {
    const target = this.findNearestEnemy(this.playerX, this.playerZ);
    const baseAngle = target
      ? Math.atan2(target.x - this.playerX, target.z - this.playerZ)
      : this.playerFacing;

    const evolved = this.evolutions.has("pedra");
    const count = evolved ? 6 : level >= 5 ? 4 : level >= 4 ? 3 : level >= 2 ? 2 : 1;
    const damage = (28 + (level - 1) * 7) * (evolved ? 1.15 : 1);
    const pierce = evolved ? 4 : level >= 5 ? 2 : level >= 4 ? 1 : 0;
    const scale = 0.85 + (level - 1) * 0.14;
    const speed = 19 + level * 1.2;

    const volley: Volley = { id: this.nextEntityId++, targets: [] };
    for (let i = 0; i < count; i++) {
      // Uma pedra sempre segue a mira, inclusive nos níveis com quantidade par.
      const spread = Math.ceil(i / 2) * (i % 2 ? 0.22 : -0.22);
      const angle = baseAngle + spread;

      const mesh = this.stoneMesh(scale);

      this.playerProjectiles.push({
        kind: "pedra",
        mesh,
        x: this.playerX,
        y: 1.1,
        z: this.playerZ,
        vx: Math.sin(angle) * speed,
        vz: Math.cos(angle) * speed,
        damage,
        radius: 0.54 * scale,
        knockback: 5.8 + level * 1.1,
        life: 1.5,
        pierceLeft: pierce,
        bouncesLeft: 0,
        hitIds: new Set(),
        volley,
        targetEnemyId: null,
        speed,
      });
    }

    this.audio.play("pedra");
  }

  private fireSurto(level: number, echo = false): void {
    if (!echo && this.evolutions.has("surto")) this.surtoEcho = 0.45;
    const radius = (level === 5 ? 10.6 : 5 + (level - 1) * 1.2) * this.getAreaMultiplier();
    const sazonBoost = !echo && this.weapons.has("chuva_tempero") && (this.elapsedSeconds - this.lastTemperoDetonation <= 1.2);
    if (sazonBoost) {
      this.synergiesTriggered.add("sazon_explosivo");
      this.surtoCdRefund = 0.25;
    }
    const damage = (34 + (level - 1) * 10) * (echo ? 0.5 : 1) * (sazonBoost ? 1.2 : 1);
    const knockback = 7.2 + level * 1.3;

    this.spawnShockwave(this.playerX, this.playerZ, radius, sazonBoost ? 0xfacc15 : 0xf97316, 0.34);
    this.spawnBurstParticles(this.playerX, 0.9, this.playerZ, 0xfb923c, 10);
    this.audio.play("surto");

    for (const enemy of this.enemies) {
      const dx = enemy.x - this.playerX;
      const dz = enemy.z - this.playerZ;
      const dist = Math.hypot(dx, dz);
      if (dist <= radius + enemy.radius) {
        const nx = dist > 0.01 ? dx / dist : 1;
        const nz = dist > 0.01 ? dz / dist : 0;
        this.damageEnemy(enemy, damage, nx * knockback, nz * knockback, level >= 4 && this.rng.chance(0.25), "surto", sazonBoost);
      }
    }
  }

  private fireEngrossarVoz(level: number): void {
    const target = this.findNearestEnemy(this.playerX, this.playerZ);
    const baseAngle = target
      ? Math.atan2(target.x - this.playerX, target.z - this.playerZ)
      : this.playerFacing;

    const evolved = this.evolutions.has("engrossar_voz");
    const directions = level >= 4 ? [baseAngle, baseAngle + Math.PI] : [baseAngle];
    const damage = (30 + (level - 1) * 12) * (evolved ? 1.2 : 1);
    const radius = (1.7 + (level - 1) * 0.35) * this.getAreaMultiplier();
    const speed = 16;

    if (evolved) directions.push(baseAngle + Math.PI / 2, baseAngle - Math.PI / 2);
    const volley: Volley = { id: this.nextEntityId++, targets: [] };
    for (const angle of directions) {
      const waveMesh = this.voiceMesh(radius, angle);

      this.playerProjectiles.push({
        kind: "engrossar_voz",
        mesh: waveMesh,
        x: this.playerX,
        y: 0.85,
        z: this.playerZ,
        vx: Math.sin(angle) * speed,
        vz: Math.cos(angle) * speed,
        damage,
        radius,
        knockback: 11.5 + level * 1.8,
        life: 0.85 + level * 0.08,
        pierceLeft: 99,
        bouncesLeft: 0,
        hitIds: new Set(),
        volley,
        targetEnemyId: null,
        speed,
      });
    }

    this.audio.play("engrossar_voz");
  }

  private fireProfessorMaconha(level: number): void {
    const evolved = this.evolutions.has("professor_maconha");
    const count = level >= 5 ? 3 : level >= 3 ? 2 : 1;
    const radius = (3.5 + (level - 1) * 0.6) * this.getAreaMultiplier();
    const duration = 4.8 + (level - 1) * 0.7;
    const damagePerTick = (8 + (level - 1) * 3.8) * (evolved ? 1.2 : 1);
    const slowFactor = level >= 4 ? 0.45 : 0.6;

    const pushCloud = (cx: number, cz: number, followsPlayer: boolean) => {
      if (followsPlayer) {
        for (let j = this.zones.length - 1; j >= 0; j--) {
          if (this.zones[j]!.followsPlayer) {
            this.zones.splice(j, 1);
          }
        }
      }
      while (this.zones.length >= 6) {
        const oldest = this.zones.findIndex((z) => !z.followsPlayer);
        const dropIdx = oldest >= 0 ? oldest : 0;
        this.zones.splice(dropIdx, 1);
      }
      this.zones.push({
        kind: "professor_maconha",
        followsPlayer,
        x: cx,
        z: cz,
        radius,
        damagePerTick,
        slowFactor,
        tickTimer: 0.1,
        life: duration,
        maxLife: duration,
      });
    };

    for (let i = 0; i < count; i++) {
      let cx = this.playerX + this.rng.range(-7, 7);
      let cz = this.playerZ + this.rng.range(-7, 7);
      if (i === 0 && this.enemies.length > 0) {
        const pick = this.findNearestEnemy(this.playerX, this.playerZ);
        if (pick) {
          cx = pick.x;
          cz = pick.z;
        }
      }
      pushCloud(cx, cz, false);
    }
    if (evolved) {
      pushCloud(this.playerX, this.playerZ, true);
    }

    this.audio.play("professor_maconha");
  }

  private fireChuvaTempero(level: number): void {
    const evolved = this.evolutions.has("chuva_tempero");
    const count = evolved ? 9 : level >= 5 ? 6 : level >= 4 ? 4 : level >= 2 ? 3 : 2;
    const radius = (2.8 + (level - 1) * 0.4) * (evolved ? 1.25 : 1) * this.getAreaMultiplier();
    const damage = 30 + (level - 1) * 12;
    const volley: Volley = { id: this.nextEntityId++, targets: [] };

    for (let i = 0; i < count; i++) {
      let tx = this.playerX + this.rng.range(-12, 12);
      let tz = this.playerZ + this.rng.range(-12, 12);
      if (this.enemies.length > 0 && i < this.enemies.length && (i === 0 || this.rng.chance(0.75))) {
        const target = this.enemies[Math.floor(this.rng.next() * this.enemies.length)]!;
        tx = target.x + this.rng.range(-1.4, 1.4);
        tz = target.z + this.rng.range(-1.4, 1.4);
      }

      this.meteors.push({
        x: tx,
        z: tz,
        radius,
        damage,
        delay: 0.48 + i * 0.09,
        elapsed: 0,
        volley,
      });
    }
  }

  private fireEsculacho(level: number): void {
    const count = level >= 5 ? 4 : level >= 4 ? 3 : level >= 2 ? 2 : 1;
    const evolved = this.evolutions.has("esculacho");
    const bounces = evolved ? 7 : level >= 5 ? 4 : level >= 3 ? 3 : 1;
    const damage = (24 + (level - 1) * 6) * (evolved ? 1.2 : 1);
    const speed = (17 + level * 1.4) * (evolved ? 1.4 : 1);

    const picked = new Set<number>();
    const volley: Volley = { id: this.nextEntityId++, targets: [] };
    for (let i = 0; i < count; i++) {
      const target = this.findNearestEnemy(this.playerX, this.playerZ, picked);
      if (target) picked.add(target.id);

      const angle = target
        ? Math.atan2(target.x - this.playerX, target.z - this.playerZ)
        : this.playerFacing + (i - (count - 1) / 2) * 0.4;

      const orb = this.orbMesh();

      this.playerProjectiles.push({
        kind: "esculacho",
        mesh: orb,
        x: this.playerX,
        y: 1.15,
        z: this.playerZ,
        vx: Math.sin(angle) * speed,
        vz: Math.cos(angle) * speed,
        damage,
        radius: 0.65,
        knockback: 3.5,
        life: 2.3,
        pierceLeft: 0,
        bouncesLeft: bounces,
        hitIds: new Set(),
        volley,
        targetEnemyId: target?.id ?? null,
        speed,
      });
    }

    this.audio.play("esculacho");
  }

  private ensureBrasaoOrbiters(count: number, evolved: boolean): void {
    const mat = evolved ? this.lib.brasaoEvoMat : this.lib.brasaoMat;
    if (!this.brasaoHalo) {
      const halo = new THREE.Mesh(this.lib.ringUnit, this.lib.brasaoHaloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.set(this.playerX, 0.14, this.playerZ);
      this.scene.add(halo);
      this.brasaoHalo = halo;
    }
    while (this.brasaoOrbiters.length > count) {
      const old = this.brasaoOrbiters.pop()!;
      this.scene.remove(old.mesh);
    }
    while (this.brasaoOrbiters.length < count) {
      const mesh = new THREE.Mesh(this.lib.dodecahedron, mat);
      mesh.scale.set(1.1, 0.55, 1.1);
      this.scene.add(mesh);
      this.brasaoOrbiters.push({ mesh, angleOffset: 0, hitCooldowns: new Map() });
    }
    for (let i = 0; i < this.brasaoOrbiters.length; i++) {
      const orb = this.brasaoOrbiters[i]!;
      orb.angleOffset = (i / count) * Math.PI * 2;
      if (orb.mesh.material !== mat) orb.mesh.material = mat;
    }
  }

  private fireBrasao(level: number): void {
    const evolved = this.evolutions.has("brasao");
    const count = evolved ? 6 : [2, 2, 3, 3, 4][level - 1]!;
    const duration = evolved ? Infinity : [2.8, 3.2, 3.6, 4.0, 4.4][level - 1]!;
    this.brasaoActiveTime = Math.max(this.brasaoActiveTime, duration);
    this.ensureBrasaoOrbiters(count, evolved);
    this.audio.play("brasao");
  }

  private updateBrasao(dt: number): void {
    const level = this.weapons.get("brasao") ?? 0;
    if (level <= 0) return;
    const evolved = this.evolutions.has("brasao");
    if (evolved) {
      this.brasaoActiveTime = Infinity;
      if (this.brasaoOrbiters.length !== 6) this.ensureBrasaoOrbiters(6, true);
    }
    if (this.brasaoActiveTime <= 0) {
      for (const orb of this.brasaoOrbiters) orb.mesh.visible = false;
      if (this.brasaoHalo) this.brasaoHalo.visible = false;
      return;
    }
    if (Number.isFinite(this.brasaoActiveTime)) {
      this.brasaoActiveTime = Math.max(0, this.brasaoActiveTime - dt);
    }
    const hasNearBot = this.weapons.has("bot_live") &&
      this.bots.some((b) => Math.hypot(b.x - this.playerX, b.z - this.playerZ) <= 12);
    if (hasNearBot) this.synergiesTriggered.add("tropa_nobre");

    const radius = (4.2 + (level - 1) * 0.3) * this.getAreaMultiplier();
    const angSpeed = (3.2 + level * 0.25) * (evolved ? 1.35 : 1) * (hasNearBot ? 1.25 : 1);
    const damage = [26, 34, 42, 52, 62][level - 1]! * (evolved ? 1.25 : 1);
    this.brasaoAngle += angSpeed * dt;

    if (this.brasaoHalo) {
      this.brasaoHalo.visible = true;
      this.brasaoHalo.position.set(this.playerX, 0.14, this.playerZ);
      this.brasaoHalo.scale.setScalar(radius);
    }
    for (const orb of this.brasaoOrbiters) {
      orb.mesh.visible = true;
      const a = this.brasaoAngle + orb.angleOffset;
      const ox = this.playerX + Math.cos(a) * radius;
      const oz = this.playerZ + Math.sin(a) * radius;
      orb.mesh.position.set(ox, 1.05, oz);
      orb.mesh.rotation.y = -a;
      orb.mesh.rotation.z += dt * 4;

      for (const [id, cd] of orb.hitCooldowns.entries()) {
        if (cd - dt <= 0) orb.hitCooldowns.delete(id);
        else orb.hitCooldowns.set(id, cd - dt);
      }

      for (const e of this.enemies) {
        if (e.hp <= 0 || orb.hitCooldowns.has(e.id)) continue;
        const dx = e.x - ox, dz = e.z - oz;
        const hitDist = 0.85 + e.radius;
        if (dx * dx + dz * dz <= hitDist * hitDist) {
          orb.hitCooldowns.set(e.id, 0.38);
          const pdx = e.x - this.playerX, pdz = e.z - this.playerZ;
          const pd = Math.hypot(pdx, pdz) || 1;
          this.damageEnemy(e, damage, (pdx / pd) * 4.5, (pdz / pd) * 4.5, false, "brasao", hasNearBot);
        }
      }
    }

    if (evolved) {
      this.brasaoInterceptCd = Math.max(0, this.brasaoInterceptCd - dt);
      if (this.brasaoInterceptCd <= 0) {
        for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
          const b = this.enemyProjectiles[i]!;
          if (b.isBossSpecial) continue;
          const d = Math.hypot(b.x - this.playerX, b.z - this.playerZ);
          if (d <= radius + 1.1 && d >= Math.max(0.5, radius - 1.4)) {
            this.spawnBurstParticles(b.x, 1.0, b.z, 0x38bdf8, 5);
            this.removeObject(b.mesh);
            this.enemyProjectiles.splice(i, 1);
            this.brasaoInterceptCd = 0.9;
            break;
          }
        }
      }
    }
  }

  private detonateBot(bot: BotDrone): void {
    if (bot.evolved) {
      const r = 5 * this.getAreaMultiplier();
      this.spawnShockwave(bot.x, bot.z, r, 0x34d399, 0.32);
      this.spawnBurstParticles(bot.x, 1.2, bot.z, 0x34d399, 8);
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const d = Math.hypot(e.x - bot.x, e.z - bot.z);
        if (d <= r + e.radius) {
          const nx = d > 0.01 ? (e.x - bot.x) / d : 1;
          const nz = d > 0.01 ? (e.z - bot.z) / d : 0;
          this.damageEnemy(e, 90, nx * 6, nz * 6, false, "bot_live");
        }
      }
    }
    this.scene.remove(bot.mesh);
  }

  private fireBotLive(level: number): void {
    const evolved = this.evolutions.has("bot_live");
    const maxBots = evolved ? 4 : [1, 1, 2, 2, 3][level - 1]!;
    const duration = [7.0, 7.8, 8.5, 9.2, 10.0][level - 1]!;
    const damage = [22, 29, 36, 44, 52][level - 1]! * (evolved ? 1.25 : 1);
    const fireInterval = [0.82, 0.76, 0.70, 0.64, 0.58][level - 1]!;

    while (this.bots.length >= maxBots) {
      const oldest = this.bots.shift()!;
      this.detonateBot(oldest);
    }

    const angle = this.rng.range(0, Math.PI * 2);
    const bx = this.playerX + Math.cos(angle) * 4.5;
    const bz = this.playerZ + Math.sin(angle) * 4.5;

    const group = new THREE.Group();
    const body = new THREE.Mesh(this.lib.softBox, evolved ? this.lib.botEvoMat : this.lib.botBodyMat);
    body.scale.set(0.75, 0.58, 0.75);
    body.position.y = 1.4;
    const antenna = new THREE.Mesh(this.lib.cylinderUnit, this.lib.botAccentMat);
    antenna.scale.set(0.1, 0.45, 0.1);
    antenna.position.y = 1.85;
    const shadow = new THREE.Mesh(this.lib.ringUnit, this.lib.shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.06;
    shadow.scale.setScalar(0.65);
    group.add(body, antenna, shadow);
    group.position.set(bx, 0, bz);
    this.scene.add(group);

    this.bots.push({
      mesh: group,
      x: bx,
      z: bz,
      life: duration,
      fireTimer: 0.25,
      damage,
      fireInterval,
      evolved,
    });
    this.audio.play("bot_live");
  }

  private updateBots(dt: number): void {
    const area = this.getAreaMultiplier();
    const hasBrasao = this.weapons.has("brasao");
    for (let i = this.bots.length - 1; i >= 0; i--) {
      const bot = this.bots[i]!;
      bot.life -= dt;
      if (bot.life <= 0) {
        this.bots.splice(i, 1);
        this.detonateBot(bot);
        continue;
      }
      const distP = Math.hypot(this.playerX - bot.x, this.playerZ - bot.z);
      if (distP > 14) {
        const pull = 8.5 * dt;
        bot.x += ((this.playerX - bot.x) / distP) * pull;
        bot.z += ((this.playerZ - bot.z) / distP) * pull;
      }
      bot.mesh.position.set(bot.x, Math.sin(this.visualTime * 5 + i) * 0.14, bot.z);
      bot.mesh.rotation.y += dt * 1.8;

      const tropa = hasBrasao && distP <= 12;
      if (tropa) this.synergiesTriggered.add("tropa_nobre");

      bot.fireTimer -= dt;
      if (bot.fireTimer > 0) continue;
      bot.fireTimer = bot.fireInterval * (tropa ? 0.8 : 1);

      let target: EnemyInstance | null = null;
      let bestDist = Infinity;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const d = Math.hypot(e.x - bot.x, e.z - bot.z);
        if ((e.isBoss || e.isMiniboss) && d <= 16) { target = e; break; }
        if (d <= 18 && d < bestDist) { bestDist = d; target = e; }
      }
      if (!target) continue;

      const fireBeam = (dx: number, dz: number, sideOffset: number) => {
        const sx = bot.x - dz * sideOffset;
        const sz = bot.z + dx * sideOffset;
        this.strikeLine(sx, sz, sx + dx * 18, sz + dz * 18, bot.evolved ? 0x2dd4bf : 0x34d399, 0.18);
        let hits = 0;
        const halfW = 0.75 * area;
        for (const e of this.enemies) {
          if (e.hp <= 0) continue;
          const along = (e.x - sx) * dx + (e.z - sz) * dz;
          const side = Math.abs((e.x - sx) * dz - (e.z - sz) * dx);
          if (along >= -0.5 && along <= 18 && side <= halfW + e.radius) {
            this.damageEnemy(e, bot.damage, 0, 0, false, "bot_live", tropa);
            if (++hits >= 3) break;
          }
        }
      };

      const d = Math.hypot(target.x - bot.x, target.z - bot.z) || 1;
      const dx = (target.x - bot.x) / d;
      const dz = (target.z - bot.z) / d;
      if (bot.evolved) {
        fireBeam(dx, dz, -0.45);
        fireBeam(dx, dz, 0.45);
      } else {
        fireBeam(dx, dz, 0);
      }
    }
  }

  // =========================================================================
  // Updates de Projéteis, Zonas, Meteoros
  // =========================================================================

  private updatePlayerProjectiles(dt: number): void {
    for (let i = this.playerProjectiles.length - 1; i >= 0; i--) {
      const p = this.playerProjectiles[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        this.removeObject(p.mesh);
        this.playerProjectiles.splice(i, 1);
        continue;
      }

      if (p.kind === "esculacho") {
        let target = this.enemies.find((e) => e.id === p.targetEnemyId && e.hp > 0);
        if (!target) {
          target = this.findNearestEnemy(p.x, p.z, p.hitIds) ?? undefined;
          p.targetEnemyId = target?.id ?? null;
        }
        if (target) {
          const dx = target.x - p.x;
          const dz = target.z - p.z;
          const d = Math.hypot(dx, dz) || 1;
          const desiredVx = (dx / d) * p.speed;
          const desiredVz = (dz / d) * p.speed;
          const steer = Math.min(1, dt * 11);
          p.vx += (desiredVx - p.vx) * steer;
          p.vz += (desiredVz - p.vz) * steer;
        }
        p.mesh.rotation.y += dt * 10;
        p.mesh.rotation.x += dt * 7;
      } else if (p.kind === "pedra") {
        p.mesh.rotation.x += dt * 9;
        p.mesh.rotation.z += dt * 7;
      } else if (p.kind === "engrossar_voz") {
        p.mesh.scale.x += dt * 3.4;
        p.radius += dt * 1.4;
      }

      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);

      let destroyed = false;
      for (const enemy of this.enemies) {
        if (enemy.hp <= 0 || p.hitIds.has(enemy.id)) continue;
        const dx = enemy.x - p.x;
        const dz = enemy.z - p.z;
        const hitDist = p.radius + enemy.radius;
        if (dx * dx + dz * dz <= hitDist * hitDist) {
          p.hitIds.add(enemy.id);
          const vLen = Math.hypot(p.vx, p.vz) || 1;
          let hitDmg = enemy.isBoss || enemy.isMiniboss ? eliteHit(p.kind, p.damage, enemy.id, p.volley) : p.damage;
          let synHit = false;
          if (p.kind === "engrossar_voz") {
            enemy.rattledTimer = Math.max(enemy.rattledTimer ?? 0, 2.2);
          } else if (p.kind === "esculacho" && this.weapons.has("raid") && (enemy.markedTimer ?? 0) > 0) {
            this.synergiesTriggered.add("esculacho_viral");
            hitDmg *= 1.25;
            synHit = true;
            if (!p.viral) {
              p.viral = true;
              p.bouncesLeft += 1;
            }
          }
          this.damageEnemy(
            enemy,
            hitDmg,
            (p.vx / vLen) * p.knockback,
            (p.vz / vLen) * p.knockback,
            false,
            p.kind,
            synHit
          );
          if (p.kind === "pedra" && this.weapons.has("engrossar_voz") && (enemy.rattledTimer ?? 0) > 0) {
            const shattered = p.volley?.shattered ?? (p.volley ? (p.volley.shattered = []) : undefined);
            const bossAlready = (enemy.isBoss || enemy.isMiniboss) && shattered?.includes(enemy.id);
            if (!bossAlready) {
              if (shattered) shattered.push(enemy.id);
              this.synergiesTriggered.add("pedrada_sonica");
              const shatterR = 2.8 * this.getAreaMultiplier();
              this.spawnShockwave(enemy.x, enemy.z, shatterR, 0xa855f7, 0.24);
              for (const other of this.enemies) {
                if (other.hp <= 0) continue;
                if (Math.hypot(other.x - enemy.x, other.z - enemy.z) <= shatterR + other.radius) {
                  this.damageEnemy(other, p.damage * 0.45, 0, 0, false, "pedra", true);
                }
              }
            }
          }

          if (p.bouncesLeft > 0) {
            p.bouncesLeft -= 1;
            const next = this.findNearestEnemy(p.x, p.z, p.hitIds);
            if (next) {
              p.targetEnemyId = next.id;
              const ndx = next.x - p.x;
              const ndz = next.z - p.z;
              const nd = Math.hypot(ndx, ndz) || 1;
              p.vx = (ndx / nd) * p.speed;
              p.vz = (ndz / nd) * p.speed;
              this.spawnBurstParticles(p.x, 1.0, p.z, 0xf43f5e, 4);
              continue;
            }
          }

          if (p.pierceLeft > 0) {
            p.pierceLeft -= 1;
          } else {
            destroyed = true;
            break;
          }
        }
      }

      if (destroyed) {
        this.removeObject(p.mesh);
        this.playerProjectiles.splice(i, 1);
      }
    }
  }

  private updateZones(dt: number): void {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const zone = this.zones[i]!;
      zone.life -= dt;
      if (zone.life <= 0) {
        this.zones.splice(i, 1);
        continue;
      }

      if (zone.followsPlayer) {
        zone.x = this.playerX;
        zone.z = this.playerZ;
      }

      zone.tickTimer -= dt;
      const shouldTick = zone.tickTimer <= 0;
      if (shouldTick) zone.tickTimer = 0.42;

      for (const enemy of this.enemies) {
        if (enemy.hp <= 0) continue;
        const dx = enemy.x - zone.x;
        const dz = enemy.z - zone.z;
        const r = zone.radius + enemy.radius;
        if (dx * dx + dz * dz <= r * r) {
          enemy.slowTimer = Math.max(enemy.slowTimer, 0.5);
          enemy.slowFactor = Math.min(enemy.slowFactor, zone.slowFactor);
          if (shouldTick) {
            const damage = enemy.isBoss || enemy.isMiniboss ? Math.min(18, zone.damagePerTick) : zone.damagePerTick;
            this.damageEnemy(enemy, damage, 0, 0, false, "professor_maconha");
          }
        }
      }
    }
  }

  private updateMeteors(dt: number): void {
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i]!;
      m.elapsed += dt;
      if (m.elapsed >= m.delay) {
        this.areaEffects?.impact(m, this.elapsedSeconds);
        this.lastTemperoDetonation = this.elapsedSeconds;
        this.spawnShockwave(m.x, m.z, m.radius, 0xfacc15, 0.28);
        this.spawnBurstParticles(m.x, 0.6, m.z, 0xfacc15, 9);
        this.audio.play("chuva_tempero");

        const critChance = this.evolutions.has("chuva_tempero") ? 0.35 : 0.2;
        for (const enemy of this.enemies) {
          if (enemy.hp <= 0) continue;
          const dx = enemy.x - m.x;
          const dz = enemy.z - m.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= m.radius + enemy.radius) {
            const nx = dist > 0.01 ? dx / dist : 1;
            const nz = dist > 0.01 ? dz / dist : 0;
            const dmg = enemy.isBoss || enemy.isMiniboss
              ? eliteHit("chuva_tempero", m.damage, enemy.id, m.volley)
              : m.damage;
            this.damageEnemy(enemy, dmg, nx * 5, nz * 5, this.rng.chance(critChance), "chuva_tempero");
          }
        }

        this.meteors.splice(i, 1);
      }
    }
  }

  // =========================================================================
  // IA dos Inimigos + Spatial Hash O(N) + Bosses
  // =========================================================================

  private gridKey(cx: number, cz: number): number {
    return ((cx & 0xffff) << 16) | (cz & 0xffff);
  }

  private updateEnemies(dt: number, realDelta: number): void {
    // 1. Limpa mortos e monta spatial hash grid O(N)
    this.spatialGrid.clear();
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]!;
      if (e.hp <= 0) {
        this.cleanupEnemy(e);
        this.enemies.splice(i, 1);
        continue;
      }
      const cx = Math.floor(e.x / SPATIAL_CELL_SIZE);
      const cz = Math.floor(e.z / SPATIAL_CELL_SIZE);
      const key = this.gridKey(cx, cz);
      let bucket = this.spatialGrid.get(key);
      if (!bucket) {
        bucket = [];
        this.spatialGrid.set(key, bucket);
      }
      bucket.push(e);
    }

    // 2. Atualiza movimento, separação local, animações e colisões
    for (const e of this.enemies) {
      if (e.slowTimer > 0) {
        e.slowTimer -= dt;
        if (e.slowTimer <= 0) e.slowFactor = 1;
      }
      if (e.rattledTimer && e.rattledTimer > 0) e.rattledTimer = Math.max(0, e.rattledTimer - dt);
      if (e.markedTimer && e.markedTimer > 0) e.markedTimer = Math.max(0, e.markedTimer - dt);
      if (e.eliteMod === "vampirico") {
        e.vampiricTimer = (e.vampiricTimer ?? 5.5) - dt;
        if (e.vampiricTimer <= 0) {
          e.vampiricTimer = 5.5;
          for (const ally of this.enemies) {
            if (ally.hp <= 0 || ally.isBoss || ally.isMiniboss) continue;
            if ((ally.x - e.x) ** 2 + (ally.z - e.z) ** 2 <= 16) {
              ally.hp = Math.min(ally.maxHp, ally.hp + Math.ceil(ally.maxHp * 0.1));
            }
          }
          this.spawnShockwave(e.x, e.z, 4, 0xc026d3, 0.35);
        }
      }

      const dx = this.playerX - e.x;
      const dz = this.playerZ - e.z;
      const dist = Math.hypot(dx, dz) || 0.001;

      // Reposicionamento estilo Vampire Survivors quando um mob comum fica longe demais no mapa grande
      // Boss não pode ser deixado pra trás no mundo infinito: reaparece na borda da tela sem dessincronizar avisos
      if (e.isBoss && dist > 70) {
        if (e.telegraphMesh) {
          this.removeObject(e.telegraphMesh);
          e.telegraphMesh = null;
        }
        if (e.cruzTelegraphMesh) {
          this.removeObject(e.cruzTelegraphMesh);
          e.cruzTelegraphMesh = null;
        }
        e.bossState = "chase";
        e.bossStateTimer = 0;
        e.specialKind = null;
        e.faltaShotsLeft = 0;
        e.cruzSecondTimer = 0;
        e.attackCooldown = 1.2;
        const a = this.rng.range(0, Math.PI * 2);
        const pos = this.resolveArenaBounds(
          this.playerX + Math.cos(a) * 18,
          this.playerZ + Math.sin(a) * 18,
          e.radius,
          this.mapScene.obstacles
        );
        e.x = pos.x;
        e.z = pos.z;
        e.rig.root.position.set(e.x, 0, e.z);
        continue;
      }

      if (!e.isBoss && dist > 56) {
        const a = this.rng.range(0, Math.PI * 2);
        const r = this.rng.range(26, 36);
        const pos = this.resolveArenaBounds(
          this.playerX + Math.cos(a) * r,
          this.playerZ + Math.sin(a) * r,
          e.radius,
          this.mapScene.obstacles
        );
        e.x = pos.x;
        e.z = pos.z;
        e.rig.root.position.set(e.x, 0, e.z);
        continue;
      }

      const dirX = dx / dist;
      const dirZ = dz / dist;
      if (e.hasteRemaining) e.hasteRemaining = Math.max(0, e.hasteRemaining - dt);
      const defRole = ENEMY_ARCHETYPES[e.archetypeId].role;
      const endlessFloor = this.endlessMode && (e.isElite || defRole === "tank" || defRole === "bruiser")
        ? endlessSlowFloor(this.endlessBossKills)
        : 0;
      const slowCap = e.isBoss
        ? Math.max(0.75, e.slowFactor)
        : e.isMiniboss
          ? Math.max(0.7, e.slowFactor)
          : Math.max(endlessFloor, e.slowFactor);
      const effectiveSpeed = e.speed * slowCap * (e.hasteRemaining ? 1.23 : 1);
      const prevX = e.x;
      const prevZ = e.z;

      if (e.isBoss) {
        this.updateBossAI(e, dt, dirX, dirZ, effectiveSpeed, dist);
      } else {
        const def = ENEMY_ARCHETYPES[e.archetypeId];
        if (e.isMiniboss) this.updateElite(e, dt, dirX, dirZ, dist);
        else if (def.role === "support") {
          e.attackCooldown -= dt;
          if (e.attackCooldown <= 0) {
            e.attackCooldown = def.rangedCooldown ?? 5;
            this.supportHorde(e);
          }
        }
        if (!e.isMiniboss && def.role === "skirmisher" && def.rangedDistance && dist < def.rangedDistance) {
          const strafeSign = e.id % 2 === 0 ? 1 : -1;
          e.x += -dirZ * strafeSign * effectiveSpeed * 0.6 * dt;
          e.z += dirX * strafeSign * effectiveSpeed * 0.6 * dt;

          e.attackCooldown -= dt;
          if (e.attackCooldown <= 0) {
            e.attackCooldown = (def.rangedCooldown ?? 3.1) * (e.eliteMod === "frenetico" ? 0.7 : 1);
            const lead = e.id % 3 === 0 ? Math.min(0.64, dist / 17) : 0;
            const tx = dx + this.moveVelocity.x * lead;
            const tz = dz + this.moveVelocity.z * lead;
            const length = Math.hypot(tx, tz) || 1;
            this.fireEnemyBolt(e.x, e.z, tx / length, tz / length, 12, e.damage, 0x38bdf8, e.displayName, e.archetypeId);
          }
        } else {
          const approachMult = e.isMiniboss && dist > 22 ? 1.25 : 1;
          e.x += dirX * effectiveSpeed * approachMult * dt;
          e.z += dirZ * effectiveSpeed * approachMult * dt;
        }
      }

      if (Math.abs(e.vx) > 0.05 || Math.abs(e.vz) > 0.05) {
        e.x += e.vx * dt;
        e.z += e.vz * dt;
        const drag = Math.exp(-dt * 9);
        e.vx *= drag;
        e.vz *= drag;
      }

      // Separação O(1) via vizinhos nas 9 células do spatial hash
      if (!e.isBoss) {
        const cx = Math.floor(e.x / SPATIAL_CELL_SIZE);
        const cz = Math.floor(e.z / SPATIAL_CELL_SIZE);
        for (let ox = -1; ox <= 1; ox++) {
          for (let oz = -1; oz <= 1; oz++) {
            const bucket = this.spatialGrid.get(this.gridKey(cx + ox, cz + oz));
            if (!bucket) continue;
            for (const other of bucket) {
              if (other.id <= e.id) continue;
              const sdx = e.x - other.x;
              const sdz = e.z - other.z;
              const minSep = (e.radius + other.radius) * 0.8;
              const dSq = sdx * sdx + sdz * sdz;
              if (dSq < minSep * minSep && dSq > 0.0001) {
                const d = Math.sqrt(dSq);
                const push = (minSep - d) * 0.35;
                const px = (sdx / d) * push;
                const pz = (sdz / d) * push;
                e.x += px;
                e.z += pz;
                if (!other.isBoss) {
                  other.x -= px;
                  other.z -= pz;
                }
              }
            }
          }
        }
      }

      const preClampX = e.x;
      const preClampZ = e.z;
      const clamped = this.resolveArenaBounds(e.x, e.z, e.radius, this.mapScene.obstacles);
      e.x = clamped.x;
      e.z = clamped.z;
      // Evita que o chefe fique travado atrás de marcos grandes ou deslize para fora da linha da investida.
      if (e.isBoss) {
        const pushX = clamped.x - preClampX;
        const pushZ = clamped.z - preClampZ;
        const pushLen = Math.hypot(pushX, pushZ);
        if (pushLen > 0.02) {
          if (e.bossState === "chase") {
            const nx = pushX / pushLen;
            const nz = pushZ / pushLen;
            const tx1 = -nz, tz1 = nx;
            const side = tx1 * dirX + tz1 * dirZ >= 0 ? 1 : -1;
            const slide = effectiveSpeed * 0.9 * dt;
            const steered = this.resolveArenaBounds(
              e.x + tx1 * side * slide,
              e.z + tz1 * side * slide,
              e.radius,
              this.mapScene.obstacles
            );
            e.x = steered.x;
            e.z = steered.z;
          } else if (e.bossState === "dash") {
            const actualMove = Math.hypot(e.x - prevX, e.z - prevZ);
            if (actualMove < this.dashSpeed(e) * dt * 0.4) {
              e.bossState = "recovery";
              e.bossStateTimer = 0.55;
            }
          }
        }
      }

      e.rig.root.position.set(e.x, 0, e.z);
      e.rig.root.rotation.y = e.archetypeId === "paraiba"
        ? 0.12 * Math.sin(e.animPhase * 0.5)
        : Math.atan2(dirX, dirZ);

      e.animPhase += dt * (e.bossState === "dash" ? 18 : 9);
      if (e.archetypeId === "evostt") e.rig.body.position.y = 0.12 * Math.sin(this.visualTime * 3);
      const legSwing = Math.sin(e.animPhase) * 0.45;
      e.rig.leftLeg.rotation.x = legSwing;
      e.rig.rightLeg.rotation.x = -legSwing;

      // Hit-flash leve via swap para hitFlashMat compartilhado (zero clonagem de material!)
      if (e.hitFlash > 0) {
        e.hitFlash = Math.max(0, e.hitFlash - realDelta * 8.5);
        if (!e.isFlashing) {
          e.isFlashing = true;
          for (const t of e.rig.flashTargets) {
            t.mesh.material = this.lib.hitFlashMat;
          }
        }
      } else if (e.isFlashing) {
        e.isFlashing = false;
        for (const t of e.rig.flashTargets) {
          t.mesh.material = t.baseMaterial;
        }
      }

      if (e.squashTimer > 0) {
        if (this.accessibility.reduceShake) {
          e.squashTimer = 0;
          e.rig.body.scale.setScalar(e.baseScale);
        } else {
          e.squashTimer = Math.max(0, e.squashTimer - realDelta * 7);
          const s = 1 - e.squashTimer * 0.2;
          const xz = 1 / Math.sqrt(s);
          e.rig.body.scale.set(e.baseScale * xz, e.baseScale * s, e.baseScale * xz);
        }
      }

      if (e.rig.bossAura) {
        const enraged = !this.trial && e.hp < e.maxHp / 2;
        e.rig.bossAura.rotation.z += realDelta * (enraged ? 3.2 : 1.8);
        if (enraged) {
          if (e.rig.bossAura.material !== this.lib.bossEnrageMat) {
            e.rig.bossAura.material = this.lib.bossEnrageMat;
          }
          const baseAura = e.isFinalBoss ? 2.2 : 1.75;
          const pulse = this.reducedMotion.matches || this.accessibility.reduceShake
            ? 1.08
            : 1.06 + Math.sin(this.visualTime * 10) * 0.1;
          e.rig.bossAura.scale.setScalar(baseAura * pulse);
          if (!this.bossEnrageShown) {
            this.bossEnrageShown = true;
            this.spawnShockwave(e.x, e.z, 7.5, 0xff2244, 0.45);
            this.audio.play("boss_warn");
            this.showBanner(`${e.displayName} entrou em FÚRIA!`, "boss", 2.4);
          }
        }
      }
      if (e.rig.bossGuard) {
        const guardTotal = guardSpecialsForStage(MAP_DEFINITIONS[this.bossMapId(e.archetypeId)].order);
        const guarded = !this.temporaryRun && completedSpecials(e) < guardTotal;
        if (!guarded && !this.temporaryRun && !this.bossGuardBrokenShown && completedSpecials(e) >= guardTotal) {
          this.bossGuardBrokenShown = true;
          this.spawnShockwave(e.x, e.z, 8.5, 0x38bdf8, 0.48);
          this.audio.play("combo");
          this.showBanner(`Guarda de ${e.displayName} quebrada!`, "pickup", 2.4);
        }
        e.rig.bossGuard.visible = guarded;
        if (guarded) {
          e.rig.bossGuard.rotation.z -= realDelta * 1.4;
        }
      }

      if (e.rig.eliteHalo) {
        e.rig.eliteHalo.rotation.z += realDelta * 1.6;
      }

      const pDist = Math.hypot(this.playerX - e.x, this.playerZ - e.z);
      if (pDist < e.radius + PLAYER_BASE_STATS.radius) {
        this.damagePlayer(e.damage, e.displayName, e);
      }
    }
  }

  private supportHorde(caster: EnemyInstance) {
    const healing = caster.archetypeId === "pastor_binaldo";
    const radius = 6;
    const color = healing ? 0x49f7a8 : 0xf4b2ff;
    let count = 0;
    for (const ally of this.enemies) {
      if (ally === caster || ally.hp <= 0 || ally.isBoss || ally.isMiniboss) continue;
      if ((ally.x - caster.x) ** 2 + (ally.z - caster.z) ** 2 > radius ** 2) continue;
      if (healing) {
        if (ally.hp === ally.maxHp) continue;
        ally.hp = Math.min(ally.maxHp, ally.hp + Math.ceil(ally.maxHp * 0.16));
      } else {
        ally.hasteRemaining = 2.6;
      }
      this.spawnBurstParticles(ally.x, 1.4, ally.z, color, 2);
      if (++count === 8) break;
    }
    if (count) this.spawnShockwave(caster.x, caster.z, radius, color, 0.5);
  }

  private dashSpeed(boss: EnemyInstance) {
    return (boss.isFinalBoss ? 27 : 23) + Math.min(boss.bossTier, 7) * 1.8;
  }

  private lineUpDash(boss: EnemyInstance, dx: number, dz: number, delay: number) {
    boss.bossState = "telegraph_dash";
    boss.bossStateTimer = delay;
    boss.dashDirX = dx;
    boss.dashDirZ = dz;
    const length = this.dashSpeed(boss) * 0.58;
    const bar = new THREE.Mesh(
      new THREE.PlaneGeometry((boss.radius + PLAYER_BASE_STATS.radius) * 2, length),
      this.telegraphMaterial(0xfacc15, 0.45)
    );
    bar.rotation.x = -Math.PI / 2;
    bar.rotation.z = Math.atan2(dx, dz);
    bar.position.set(boss.x + dx * length / 2, 0.08, boss.z + dz * length / 2);
    this.scene.add(bar);
    boss.telegraphMesh = bar;
  }

  private startPrimary(boss: EnemyInstance, dx: number, dz: number) {
    const kind = PATTERNS[this.bossMapId(boss.archetypeId)].primary;
    if (kind === "flyby" || kind === "double") {
      this.lineUpDash(boss, dx, dz, 0.85);
      return;
    }
    boss.bossState = "casting";
    if (kind === "ice") {
      // A faixa de gelo corta o caminho atual. Na fúria, cruza uma linha radial junto.
      boss.bossStateTimer = 1.25;
      const iceDmg = Math.round(boss.damage * 0.65);
      for (let i = -2; i <= 2; i++) {
        this.markDanger(this.playerX + dz * i * 4.5, this.playerZ - dx * i * 4.5, 2.8,
          iceDmg, boss.displayName, 1.25, true);
      }
      if (!this.trial && boss.hp < boss.maxHp / 2) {
        for (const k of [-1, 1]) {
          this.markDanger(this.playerX + dx * k * 4.5, this.playerZ + dz * k * 4.5, 2.8,
            iceDmg, boss.displayName, 1.35, true);
        }
      }
    } else if (kind === "kiss") {
      boss.bossStateTimer = 1.65;
      this.markDanger(boss.x, boss.z, 6.4, Math.round(boss.damage * 1.2), boss.displayName, 1.65);
      const suction = new THREE.Mesh(this.lib.ringUnit, this.telegraphMaterial(0xf43f5e, 0.52));
      suction.rotation.x = -Math.PI / 2;
      suction.position.set(boss.x, 0.09, boss.z);
      suction.scale.setScalar(17);
      this.scene.add(suction);
      boss.telegraphMesh = suction;
    } else {
      boss.bossStateTimer = 3.4;
    }
  }

  private warnVolley(boss: EnemyInstance, color: number) {
    const bMap = this.bossMapId(boss.archetypeId);
    const primary = PATTERNS[bMap].primary;
    const enraged = !this.trial && boss.hp < boss.maxHp / 2;
    const warning = new THREE.Group();
    if (primary === "ice" || primary === "double" || primary === "record") {
      // Mesmos eixos do disparo, inclusive o corredor livre entre os tijolos.
      const length = 19;
      const aim = Math.atan2(boss.dashDirX, boss.dashDirZ);
      const addLanes = (waveIdx: number, laneColor: number, opacity: number) => {
        for (const shot of volley(bMap, waveIdx, boss.bossTier, { gapOffset: boss.brickGapOffset, enraged })) {
          const a = aim + shot.angle;
          const lane = new THREE.Mesh(
            new THREE.PlaneGeometry(primary === "ice" ? 1.78 : 0.88, length),
            this.telegraphMaterial(laneColor, opacity)
          );
          lane.rotation.x = -Math.PI / 2;
          lane.rotation.z = a;
          lane.position.set(Math.cos(aim) * shot.offset + Math.sin(a) * length / 2, 0,
            -Math.sin(aim) * shot.offset + Math.cos(a) * length / 2);
          warning.add(lane);
        }
      };
      addLanes(0, primary === "ice" ? 0xff6c36 : 0xffba29, 0.37);
      if (primary === "double") addLanes(1, 0xf472b6, 0.2);
    } else {
      const ring = new THREE.Mesh(this.lib.ringUnit, this.telegraphMaterial(color, 0.65));
      ring.rotation.x = -Math.PI / 2;
      warning.add(ring);
      warning.scale.setScalar(2.8);
    }
    warning.position.set(boss.x, 0.09, boss.z);
    this.scene.add(warning);
    boss.telegraphMesh = warning;
  }

  private updateBossAI(
    boss: EnemyInstance,
    dt: number,
    dirX: number,
    dirZ: number,
    baseSpeed: number,
    distToPlayer: number
  ): void {
    const telegraphColor = boss.isFinalBoss ? 0xf43f5e : 0xfacc15;
    const bMap = this.bossMapId(boss.archetypeId);
    const pattern = PATTERNS[bMap];
    const enraged = !this.trial && boss.hp < boss.maxHp / 2;
    let speed = baseSpeed * (enraged ? 1.2 : 1);

    // Disparos sequenciais da Cobrança de Falta saem da posição do chefe (nunca atrás dele).
    if (boss.faltaShotsLeft && boss.faltaShotsLeft > 0) {
      boss.faltaShotTimer = (boss.faltaShotTimer ?? 0) - dt;
      if (boss.faltaShotTimer <= 0) {
        boss.faltaShotsLeft -= 1;
        boss.faltaShotTimer = 0.14;
        this.fireEnemyBolt(
          boss.x,
          boss.z,
          boss.dashDirX,
          boss.dashDirZ,
          25,
          Math.round(boss.damage * 0.9),
          0xffffff,
          boss.displayName,
          boss.archetypeId,
          1.25,
          true
        );
      }
    }

    // Segunda cruz diagonal (×) da fúria do Evostt / Morango, com aviso no chão por 0,7 s.
    if (boss.cruzSecondTimer && boss.cruzSecondTimer > 0) {
      boss.cruzSecondTimer -= dt;
      if (boss.cruzTelegraphMesh) {
        boss.cruzTelegraphMesh.position.set(boss.x, 0.08, boss.z);
      }
      if (boss.cruzSecondTimer <= 0) {
        if (boss.cruzTelegraphMesh) {
          this.removeObject(boss.cruzTelegraphMesh);
          boss.cruzTelegraphMesh = null;
        }
        const base = boss.cruzBaseAngle ?? 0;
        for (let arm = 0; arm < 4; arm++) {
          const a = base + (arm * Math.PI) / 2;
          for (let shot = 0; shot < 4; shot++) {
            const spd = 8.5 + shot * 2.6;
            this.fireEnemyBolt(
              boss.x,
              boss.z,
              Math.sin(a),
              Math.cos(a),
              spd,
              Math.round(boss.damage * 0.7),
              telegraphColor,
              boss.displayName,
              boss.archetypeId,
              22 / spd,
              true
            );
          }
        }
        this.spawnShockwave(boss.x, boss.z, 4.5, telegraphColor, 0.3);
      }
    }

    // Overclock: consome duração somente durante perseguição e antecipa leve movimento do herói.
    if (boss.overclockTimer > 0 && boss.bossState === "chase") {
      boss.overclockTimer -= dt;
      speed *= 1.55;
      boss.overclockShot -= dt;
      if (boss.overclockShot <= 0) {
        boss.overclockShot = 0.58;
        const lead = 0.35;
        const tx = this.playerX + this.moveVelocity.x * lead - boss.x;
        const tz = this.playerZ + this.moveVelocity.z * lead - boss.z;
        const len = Math.hypot(tx, tz) || 1;
        this.fireEnemyBolt(boss.x, boss.z, tx / len, tz / len, 15, Math.round(boss.damage * 0.6), 0x38bdf8, boss.displayName, boss.archetypeId, 3.6, true);
      }
      if (this.fxRng.chance(0.3)) this.spawnBurstParticles(boss.x, 0.6, boss.z, 0x38bdf8, 1);
    }

    if (boss.bossState === "chase") {
      // Se o chefe estiver fora da tela (>20u), acelera para entrar no quadro antes de disparar.
      const approaching = distToPlayer > 20;
      const moveSpeed = speed * (approaching ? 1.45 : 1);
      boss.x += dirX * moveSpeed * dt;
      boss.z += dirZ * moveSpeed * dt;
      boss.attackCooldown -= dt;

      if (approaching && boss.attackCooldown > -3) return;

      const nextPrimary = !boss.bossMoveToggle && (boss.attackCount + 1) % 3 !== 2;
      const reach = pattern.primary === "kiss" ? 18 : pattern.primary === "flyby" || pattern.primary === "double" ? 20 : Infinity;
      if (nextPrimary && distToPlayer > reach) {
        if (boss.attackCooldown > -1.5) return;
        boss.bossMoveToggle = true; // Se o herói mantiver distância, responda com disparos.
      }
      if (boss.attackCooldown <= 0) {
        this.audio.play("boss_charge");
        boss.attackCount += 1;
        if (boss.attackCount % 3 === 2) {
          this.startBossSpecial(boss, dirX, dirZ);
          return;
        }
        boss.bossMoveToggle = !boss.bossMoveToggle;
        const attacks = STAGE_STORY[bMap];
        this.announceBossAttack(boss, boss.bossMoveToggle ? attacks.dash : attacks.burst);
        boss.sequenceStep = 0;
        if (boss.bossMoveToggle) {
          this.startPrimary(boss, dirX, dirZ);
        } else {
          boss.dashDirX = dirX;
          boss.dashDirZ = dirZ;
          if (pattern.primary === "ice") {
            boss.brickGapOffset = this.rng.int(-4, 3);
          }
          boss.bossState = "telegraph_burst";
          boss.bossStateTimer = 0.9;

          this.warnVolley(boss, telegraphColor);
        }
      }
    } else if (boss.bossState === "casting") {
      boss.bossStateTimer -= dt;
      const step = boss.sequenceStep ?? 0;
      if (pattern.primary === "record" && step < 5 && boss.bossStateTimer <= 3.4 - step * 0.68) {
        this.markDanger(this.playerX, this.playerZ, 2.65, Math.round(boss.damage * 0.72), boss.displayName, 1.6);
        this.spawnShockwave(boss.x, boss.z, 3.2, 0x38bdf8, 0.22);
        boss.sequenceStep = step + 1;
      } else if (pattern.primary === "kiss") {
        if (boss.telegraphMesh) {
          boss.telegraphMesh.position.set(boss.x, 0.09, boss.z);
          boss.telegraphMesh.scale.setScalar(Math.max(4, 17 * (boss.bossStateTimer / 1.65)));
        }
        const distance = Math.hypot(this.playerX - boss.x, this.playerZ - boss.z);
        if (distance < 17 && distance > boss.radius) {
          const pull = 5.0 * dt;
          const pos = this.resolveArenaBounds(this.playerX - dirX * pull, this.playerZ - dirZ * pull,
            PLAYER_BASE_STATS.radius, this.mapScene.obstacles);
          this.playerX = pos.x;
          this.playerZ = pos.z;
          this.playerRig.root.position.set(pos.x, 0, pos.z);
        }
      }
      if (boss.bossStateTimer <= 0) {
        if (boss.telegraphMesh) {
          this.removeObject(boss.telegraphMesh);
          boss.telegraphMesh = null;
        }
        boss.bossState = "recovery";
        boss.bossStateTimer = 0.85;
      }
    } else if (boss.bossState === "telegraph_dash") {
      boss.bossStateTimer -= dt;
      if (boss.telegraphMesh) {
        ((boss.telegraphMesh as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity =
          this.reducedMotion.matches ? 0.55 : 0.48 + Math.sin(this.visualTime * 12) * 0.18;
      }
      if (boss.bossStateTimer <= 0) {
        if (boss.telegraphMesh) {
          this.removeObject(boss.telegraphMesh);
          boss.telegraphMesh = null;
        }
        boss.bossState = "dash";
        boss.bossStateTimer = 0.58;
        this.audio.play("boss_dash");
      }
    } else if (boss.bossState === "dash") {
      const step = this.dashSpeed(boss) * Math.min(dt, boss.bossStateTimer);
      boss.bossStateTimer -= dt;
      boss.x += boss.dashDirX * step;
      boss.z += boss.dashDirZ * step;
      const index = boss.sequenceStep ?? 0;
      if (pattern.primary === "flyby" && index < 4 && boss.bossStateTimer <= 0.58 - index * 0.16) {
        this.markDanger(boss.x, boss.z, 2.2, Math.round(boss.damage * 0.65), boss.displayName, 3.2);
        boss.sequenceStep = index + 1;
      }
      if (this.fxRng.chance(0.45)) {
        this.spawnBurstParticles(boss.x, 0.5, boss.z, telegraphColor, 1);
      }
      if (boss.bossStateTimer <= 0) {
        const maxExtraDashes = enraged ? 2 : 1;
        if (pattern.primary === "double" && index < maxExtraDashes) {
          boss.sequenceStep = index + 1;
          // Antecipa levemente o movimento na arrancada seguinte para quebrar círculos automáticos.
          const lead = 0.25;
          const dx = this.playerX + this.moveVelocity.x * lead - boss.x;
          const dz = this.playerZ + this.moveVelocity.z * lead - boss.z;
          const dist = Math.hypot(dx, dz) || 1;
          this.lineUpDash(boss, dx / dist, dz / dist, 0.66);
          this.audio.play("boss_charge");
        } else {
          boss.bossState = "recovery";
          boss.bossStateTimer = 0.68;
        }
      }
    } else if (boss.bossState === "telegraph_burst") {
      boss.bossStateTimer -= dt;
      if (boss.telegraphMesh) {
        boss.telegraphMesh.position.set(boss.x, 0.09, boss.z);
        if (pattern.primary === "flyby" || pattern.primary === "kiss") {
          boss.telegraphMesh.scale.setScalar(2.8 + (1 - boss.bossStateTimer / 0.9) * 2.8);
        } else if (pattern.primary === "record") {
          boss.telegraphMesh.rotation.y = Math.atan2(dirX, dirZ) - Math.atan2(boss.dashDirX, boss.dashDirZ);
        }
      }
      if (boss.bossStateTimer <= 0) {
        if (boss.telegraphMesh) {
          this.removeObject(boss.telegraphMesh);
          boss.telegraphMesh = null;
        }
        const wave = boss.sequenceStep ?? 0;
        const aim = pattern.primary === "record" ? Math.atan2(dirX, dirZ) : Math.atan2(boss.dashDirX, boss.dashDirZ);
        for (const shot of volley(bMap, wave, boss.bossTier, { gapOffset: boss.brickGapOffset, enraged })) {
          this.fireEnemyBolt(
            boss.x + Math.cos(aim) * shot.offset, boss.z - Math.sin(aim) * shot.offset,
            Math.sin(aim + shot.angle), Math.cos(aim + shot.angle),
            shot.speed, Math.round(boss.damage * 0.75), telegraphColor, boss.displayName, boss.archetypeId
          );
        }
        if (wave === 0) {
          this.spawnShockwave(boss.x, boss.z, 5.2, telegraphColor, 0.35);
          this.audio.play("boss_dash");
        }
        boss.sequenceStep = wave + 1;
        if (wave + 1 < pattern.waves) {
          boss.bossStateTimer = pattern.interval;
        } else {
          boss.bossState = "recovery";
          boss.bossStateTimer = 0.82;
        }
      }
    } else if (boss.bossState === "telegraph_special") {
      const prevTimer = boss.bossStateTimer;
      boss.bossStateTimer -= dt;
      const kind = boss.specialKind;
      if (boss.telegraphMesh) {
        if (kind === "falta") {
          // A mira acompanha o jogador e trava em 0,45 s com flash branco + áudio.
          if (boss.bossStateTimer > 0.45) {
            boss.dashDirX = dirX;
            boss.dashDirZ = dirZ;
          } else if (prevTimer > 0.45) {
            const mat = (boss.telegraphMesh as THREE.Mesh).material as THREE.MeshBasicMaterial;
            if (this.accessibility.reduceFlash) {
              mat.color.setHex(this.accessibility.highContrastTelegraphs ? 0xffbe0b : 0xf59e0b);
              mat.opacity = 0.72;
            } else {
              mat.color.setHex(0xffffff);
              mat.opacity = 0.85;
            }
            this.audio.play("hit");
          }
          const length = 30;
          boss.telegraphMesh.rotation.z = Math.atan2(boss.dashDirX, boss.dashDirZ);
          boss.telegraphMesh.position.set(
            boss.x + (boss.dashDirX * length) / 2,
            0.08,
            boss.z + (boss.dashDirZ * length) / 2
          );
        } else if (kind === "cruz") {
          boss.telegraphMesh.position.set(boss.x, 0.08, boss.z);
        } else {
          boss.telegraphMesh.position.set(boss.x, 0.09, boss.z);
          const pulse = this.reducedMotion.matches || this.accessibility.reduceShake
            ? 1
            : 1 + Math.sin(this.visualTime * 14) * 0.08;
          boss.telegraphMesh.scale.setScalar((kind === "reforcos" ? 5.5 : 3.4) * pulse);
        }
      }
      if (boss.bossStateTimer <= 0) {
        if (boss.telegraphMesh) {
          this.removeObject(boss.telegraphMesh);
          boss.telegraphMesh = null;
        }
        if (kind) this.executeBossSpecial(boss, kind, dirX, dirZ);
        boss.specialKind = null;
        boss.bossState = "recovery";
        boss.bossStateTimer = 0.9;
      }
    } else if (boss.bossState === "recovery") {
      boss.bossStateTimer -= dt;
      if (boss.bossStateTimer <= 0) {
        boss.bossState = "chase";
        boss.attackCooldown = boss.hp < boss.maxHp / 2
          ? (enraged ? 1.05 : 1.35)
          : Math.max(2, (boss.isFinalBoss ? 2.9 : 3.5) - boss.bossTier * 0.2);
      }
    }
  }

  private telegraphMaterial(color: number, opacity: number): THREE.MeshBasicMaterial {
    const hc = this.accessibility.highContrastTelegraphs;
    const finalColor = hc
      ? (color === 0x38bdf8 ? 0xffffff : color === 0xf43f5e ? 0xff006e : 0xffbe0b)
      : color;
    const finalOpacity = hc ? Math.max(opacity, 0.72) : opacity;
    return new THREE.MeshBasicMaterial({
      color: finalColor,
      transparent: true,
      opacity: finalOpacity,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
  }

  /** Anuncia o golpe exclusivo do chefe no chão, antes de ele acontecer. */
  private startBossSpecial(boss: EnemyInstance, dirX: number, dirZ: number): void {
    let kind = BOSS_SPECIALS[boss.archetypeId];
    if (!kind) {
      kind = MORANGO_SPECIAL_ORDER[boss.specialIndex % MORANGO_SPECIAL_ORDER.length]!;
      boss.specialIndex += 1;
    }
    boss.specialKind = kind;
    boss.bossState = "telegraph_special";
    boss.bossStateTimer = BOSS_SPECIAL_TELEGRAPH[kind];
    boss.dashDirX = dirX;
    boss.dashDirZ = dirZ;
    this.warnSpecial(boss, kind);
    this.announceBossAttack(boss, MAP_LIST[MORANGO_SPECIAL_ORDER.indexOf(kind)]!.bossSignature.name);
  }

  private warnSpecial(boss: EnemyInstance, kind: BossSpecialKind) {
    const { dashDirX: dirX, dashDirZ: dirZ } = boss;
    const color = boss.isFinalBoss ? 0xf43f5e : 0xfacc15;

    if (kind === "cruz") {
      const cross = new THREE.Group();
      for (let arm = 0; arm < 2; arm++) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(2.28, 44), this.telegraphMaterial(color, 0.42));
        bar.rotation.x = -Math.PI / 2;
        bar.rotation.z = Math.atan2(dirX, dirZ) + (arm * Math.PI) / 2;
        cross.add(bar);
      }
      cross.position.set(boss.x, 0.08, boss.z);
      this.scene.add(cross);
      boss.telegraphMesh = cross;
    } else if (kind === "falta") {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(2.28, 30), this.telegraphMaterial(color, 0.5));
      line.rotation.x = -Math.PI / 2;
      line.rotation.z = Math.atan2(dirX, dirZ);
      line.position.set(boss.x + dirX * 15, 0.08, boss.z + dirZ * 15);
      this.scene.add(line);
      boss.telegraphMesh = line;
    } else {
      const ring = new THREE.Mesh(
        this.lib.ringUnit,
        this.telegraphMaterial(kind === "overclock" ? 0x38bdf8 : color, 0.7)
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(boss.x, 0.09, boss.z);
      this.scene.add(ring);
      boss.telegraphMesh = ring;
      if (kind === "reforcos") {
        this.spawnShockwave(this.playerX, this.playerZ, 14, color, 1.1);
      }
    }

  }

  private warnSecondCruz(boss: EnemyInstance, baseAngle: number, color: number): void {
    if (boss.cruzTelegraphMesh) {
      this.removeObject(boss.cruzTelegraphMesh);
      boss.cruzTelegraphMesh = null;
    }
    const cross = new THREE.Group();
    for (let arm = 0; arm < 2; arm++) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(2.28, 44), this.telegraphMaterial(color, 0.45));
      bar.rotation.x = -Math.PI / 2;
      bar.rotation.z = baseAngle + (arm * Math.PI) / 2;
      cross.add(bar);
    }
    cross.position.set(boss.x, 0.08, boss.z);
    this.scene.add(cross);
    boss.cruzTelegraphMesh = cross;
  }

  private executeBossSpecial(boss: EnemyInstance, kind: BossSpecialKind, dirX: number, dirZ: number): void {
    const color = boss.isFinalBoss ? 0xf43f5e : 0xfacc15;
    const enraged = !this.trial && boss.hp < boss.maxHp / 2;
    this.audio.play("boss_dash");

    if (kind === "cruz") {
      // Quatro rajadas nos braços da cruz anunciada, limitadas ao alcance da faixa (22u).
      const base = Math.atan2(boss.dashDirX, boss.dashDirZ);
      for (let arm = 0; arm < 4; arm++) {
        const a = base + (arm * Math.PI) / 2;
        for (let shot = 0; shot < 4; shot++) {
          const spd = 8.5 + shot * 2.6;
          this.fireEnemyBolt(
            boss.x,
            boss.z,
            Math.sin(a),
            Math.cos(a),
            spd,
            Math.round(boss.damage * 0.7),
            color,
            boss.displayName,
            boss.archetypeId,
            22 / spd,
            true
          );
        }
      }
      if (enraged) {
        boss.cruzSecondTimer = 0.7;
        boss.cruzBaseAngle = base + Math.PI / 4;
        this.warnSecondCruz(boss, boss.cruzBaseAngle, color);
      }
      this.spawnShockwave(boss.x, boss.z, 4.5, color, 0.3);
    } else if (kind === "reforcos") {
      // Cerco de reforços fora do raio instantâneo de Surto/Cadeira, deixando brecha oposta ao chefe.
      const cap = MAP_DEFINITIONS[this.currentMapId].maxEnemiesBase + 8;
      const gap = Math.atan2(dirZ, dirX);
      const count = 7 + Math.min(4, boss.bossTier);
      for (let i = 0; i < count && this.enemies.length < cap; i++) {
        const theta = gap + Math.PI * 0.3 + (i / (count - 1)) * Math.PI * 1.4;
        this.spawnCommonEnemy(14, theta);
      }
      this.spawnShockwave(boss.x, boss.z, 7, color, 0.4);
    } else if (kind === "falta") {
      // Três chutes rápidos sequenciais saindo do chefe na linha travada (sem nascer atrás).
      this.fireEnemyBolt(
        boss.x,
        boss.z,
        boss.dashDirX,
        boss.dashDirZ,
        25,
        Math.round(boss.damage * 0.9),
        0xffffff,
        boss.displayName,
        boss.archetypeId,
        1.25,
        true
      );
      boss.faltaShotsLeft = 2;
      boss.faltaShotTimer = 0.14;
    } else {
      boss.overclockTimer = 4.5 + Math.min(2, boss.bossTier * 0.3);
      boss.overclockShot = 0.35;
      this.spawnShockwave(boss.x, boss.z, 5, 0x38bdf8, 0.35);
    }
  }

  private fireEnemyBolt(
    x: number,
    z: number,
    dirX: number,
    dirZ: number,
    speed: number,
    damage: number,
    color: number,
    sourceName: string,
    art?: EnemyArchetypeId,
    life = 3.6,
    isBossSpecial = false
  ): void {
    const mesh = art
      ? this.lib.enemyBolt(art)
      : new THREE.Mesh(this.lib.sphereLow, new THREE.MeshBasicMaterial({ color }));
    if (!art) mesh.scale.setScalar(0.65);
    mesh.position.set(x, 1.0, z);
    this.scene.add(mesh);

    this.enemyProjectiles.push({
      mesh, color, art,
      x,
      z,
      vx: dirX * speed,
      vz: dirZ * speed,
      damage,
      radius: 0.42,
      life,
      sourceName,
      isBossSpecial,
    });
  }

  private updateEnemyProjectiles(dt: number): void {
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const p = this.enemyProjectiles[i]!;
      p.life -= dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, 1.0, p.z);

      const distToPlayer = Math.hypot(this.playerX - p.x, this.playerZ - p.z);
      if (distToPlayer <= p.radius + PLAYER_BASE_STATS.radius) {
        this.damagePlayer(p.damage, p.sourceName);
        this.removeObject(p.mesh);
        this.enemyProjectiles.splice(i, 1);
        continue;
      }

      if (p.life <= 0 || distToPlayer > PROJECTILE_DESPAWN_DIST) {
        this.removeObject(p.mesh);
        this.enemyProjectiles.splice(i, 1);
      }
    }
  }

  // =========================================================================
  // Combate, Dano, Drops, Portal e Vitória em São Luís
  // =========================================================================

  private damageEnemy(
    enemy: EnemyInstance,
    rawDamage: number,
    kbX: number,
    kbZ: number,
    isCrit: boolean,
    source: string,
    isSynergy = false
  ): void {
    if (enemy.hp <= 0 || this.phase !== "playing") return;

    const tecladoLvl = this.passives.get("teclado") ?? 0;
    const heroCrit = this.hero === "ovelhera_madrugada" ? 0.12 : 0;
    const globalCrit = tecladoLvl * 0.06 + this.skillBonuses.critChance + heroCrit;
    const synergyCrit = isCrit && isSynergy;
    if (!isCrit && globalCrit > 0 && this.rng.chance(globalCrit)) isCrit = true;

    const elite = enemy.isBoss || enemy.isMiniboss;
    const priorityTarget = elite || Boolean(enemy.isElite);
    const knowledge = elite ? (this.passives.get("conhecimento") ?? 0) * 0.08 : 0;
    const audience = this.combo >= 10 ? (this.passives.get("plateia") ?? 0) * 0.05 : 0;
    const mastery = this.endlessMode ? Math.min(0.36, Math.max(0, this.playerLevel - 60) * 0.015) : 0;
    const isEvoOrSynergy = isSynergy || this.evolutions.has(source as WeaponId);
    const heroBonus =
      (this.hero === "ovelhera_rasta" && enemy.isBoss ? 1.12 : 1) *
      (this.hero === "ovelhera_madrugada" && isEvoOrSynergy ? 1.15 : 1);
    const mutatorDmgMult =
      (this.hasMutator("uma_arma") && source !== "fechar_live" ? 1.25 : 1) *
      (this.hasMutator("canhao_vidro") ? 1.35 : 1);
    const guardTotal = guardSpecialsForStage(MAP_DEFINITIONS[enemy.isBoss ? this.bossMapId(enemy.archetypeId) : this.currentMapId].order);
    const vulnerability = enemy.isBoss && !this.temporaryRun ? bossVulnerability(completedSpecials(enemy), guardTotal) : 1;
    const cut = this.passives.get("corte") ?? 0;
    const bossExecute = elite && cut > 0 && enemy.hp <= enemy.maxHp * 0.3 ? 1 + cut * 0.08 : 1;
    const critMult = isCrit ? (synergyCrit && tecladoLvl > 0 ? 1.75 : 1.5) : 1;
    const skillMult =
      this.skillBonuses.damageMult *
      (priorityTarget ? this.skillBonuses.bossDamageMult : 1) *
      (isEvoOrSynergy ? this.skillBonuses.synergyEvoMult : 1);
    const armorMult = enemy.eliteMod === "blindado" && !isCrit ? 0.65 : 1;
    let shieldMult = 1;
    if (!elite && !enemy.eliteMod) {
      for (const other of this.enemies) {
        if (other.eliteMod === "escudo_aura" && other.hp > 0 && (other.x - enemy.x) ** 2 + (other.z - enemy.z) ** 2 <= 30.25) {
          shieldMult = 0.75;
          break;
        }
      }
    }
    let damage = Math.round(
      rawDamage * vulnerability * heroBonus * mutatorDmgMult * bossExecute * skillMult * armorMult * shieldMult *
      (this.talent === "risco" ? 1.08 : 1) * critMult * (1 + knowledge + audience + mastery)
    );
    if (!elite && cut && enemy.hp - damage <= enemy.maxHp * cut * 0.04) damage = Math.max(enemy.hp, damage);
    // Conta só o dano que de fato tirou vida (o excesso no golpe final não entra)
    const dealt = Math.min(damage, enemy.hp);
    this.damageDealt.set(source, (this.damageDealt.get(source) ?? 0) + dealt);
    if (this.trial) this.trial.damage += dealt;
    enemy.hp -= damage;
    enemy.hitFlash = 1;
    if (!this.accessibility.reduceShake) enemy.squashTimer = 1;

    const role = ENEMY_ARCHETYPES[enemy.archetypeId].role;
    let kbResist = knockbackFactor(
      MAP_DEFINITIONS[this.currentMapId].order,
      enemy.isBoss,
      enemy.isMiniboss,
      Boolean(enemy.isElite),
      role
    );
    if (enemy.eliteMod === "blindado") kbResist = Math.max(0, kbResist - 0.15);
    if (this.endlessMode && !enemy.isBoss && (enemy.isElite || role === "tank" || role === "bruiser")) {
      kbResist *= Math.max(0.15, 1 - endlessCcResist(this.endlessBossKills));
    }
    enemy.vx += kbX * kbResist;
    enemy.vz += kbZ * kbResist;

    this.pushDamageNumber(
      enemy.x,
      enemy.isBoss ? 3.2 : 1.7,
      enemy.z,
      `${damage}`,
      isCrit ? "crit" : "normal"
    );

    if (enemy.isFinalBoss && enemy.hp > 0 && !this.endlessMode) {
      const fraction = enemy.hp / enemy.maxHp;
      if (fraction <= 0.33) this.say(enemy.displayName, MORANGO_LINES[1]!);
      else if (fraction <= 0.68 && !this.speech) this.say(enemy.displayName, MORANGO_LINES[0]!);
    }
    if (enemy.hp <= 0) {
      this.onEnemyKilled(enemy);
    } else {
      this.audio.play("hit");
    }
  }

  private onEnemyKilled(enemy: EnemyInstance): void {
    const def = ENEMY_ARCHETYPES[enemy.archetypeId];
    const mapDef = MAP_DEFINITIONS[this.currentMapId];
    this.kills += 1;
    this.combo++;
    if (this.trial) this.trial.peakCombo = Math.max(this.trial.peakCombo, this.combo);
    this.comboTime = 2.4;
    if (this.combo % 10 === 0) {
      const bonus = Math.min(250, this.combo * 5);
      this.score += bonus;
      this.audio.play("combo");
      this.pushDamageNumber(this.playerX, 3.3, this.playerZ, this.trial ? `${this.combo}×` : `+${bonus} pts`, "crit");
    }
    this.score += enemy.isFinalBoss
      ? 5000
      : enemy.isBoss
        ? 1200 * mapDef.order
        : def.scoreValue;

    this.spawnBurstParticles(enemy.x, 1.0, enemy.z, def.primaryColor, enemy.isBoss ? 26 : 5);

    if (enemy.isBoss) {
      this.bossesDefeated += 1;
      if (this.endlessMode) this.endlessBossKills += 1;
      if (this.hitsDuringBoss === 0) {
        this.counters.flawless += 1;
        this.showBanner(`${enemy.displayName} derrotado sem tomar dano!`, "pickup", 3);
      }
      this.clearDangers();
      for (const bolt of this.enemyProjectiles) this.removeObject(bolt.mesh);
      this.enemyProjectiles = [];
      this.triggerHitstop(90, 0.05);
      this.audio.play("boss_down");
      this.spawnShockwave(enemy.x, enemy.z, 12, enemy.isFinalBoss ? 0xf43f5e : 0xfacc15, 0.55);

      if (this.trial) return this.finishTrial("victory");

      // Recompensas garantidas (gemas já vêm magnetizadas para não se perderem no portal)
      this.spawnPickup("redbull", enemy.x + 1.4, enemy.z, 0);
      for (let g = 0; g < 6; g++) {
        const a = (g / 6) * Math.PI * 2;
        this.spawnPickup("xp_big", enemy.x + Math.cos(a) * 2.0, enemy.z + Math.sin(a) * 2.0, 14);
        this.pickups[this.pickups.length - 1]!.magnetized = true;
      }

      const defeatLine = STAGE_STORY[this.bossMapId(enemy.archetypeId)].bossDefeat;
      if (enemy.isFinalBoss && !this.endlessMode) {
        this.triggerCampaignVictory();
      } else if (!this.endlessMode && mapDef.nextMapId) {
        this.spawnStagePortal(enemy.x, enemy.z);
        // A fala do chefe derrotado vem antes do aviso do portal, que segue no minimapa
        this.say(enemy.displayName, defeatLine);
      } else {
        this.showBanner(`${enemy.displayName.toUpperCase()} DERROTADO NO INFINITO!`, "pickup", 3.5);
      }
      this.emitSnapshot(true);
    } else if (enemy.isMiniboss) {
      const bonus = 400 * mapDef.order;
      this.counters.minibosses += 1;
      this.score += bonus;
      this.triggerHitstop(70, 0.06);
      this.audio.play("boss_down");
      this.spawnShockwave(enemy.x, enemy.z, 8, 0xfb923c, 0.45);
      this.spawnPickup("redbull", enemy.x + 1.2, enemy.z, 0);
      for (let g = 0; g < 5; g++) {
        const a = (g / 5) * Math.PI * 2;
        this.spawnPickup("xp_big", enemy.x + Math.cos(a) * 1.8, enemy.z + Math.sin(a) * 1.8, 14);
      }
      this.showBanner(`${enemy.displayName} caiu! +${bonus} pts`, "pickup", 2.6);
      this.emitSnapshot(true);
    } else {
      this.audio.play("kill");
      if (enemy.eliteMod) {
        this.elitesDefeated += 1;
        if (enemy.eliteMod === "explosivo") {
          this.markDanger(enemy.x, enemy.z, 3.4, Math.round(enemy.damage * 1.1), `${enemy.displayName} Explosivo`, 1.0);
        }
      }
      if (this.trial || this.bossRush) return;
      const bonusXp = enemy.eliteMod === "vampirico" ? 2 : 0;
      const xpVal = def.xpValue + bonusXp;
      const xpKind: PickupKind =
        xpVal >= 6 ? "xp_big" : xpVal >= 3 ? "xp_medium" : "xp_small";
      this.spawnPickup(xpKind, enemy.x, enemy.z, xpVal);

      const roll = this.rewards.next();
      // Menos cura gratuita no fim da campanha, onde os abates são mais frequentes.
      const healChance = this.elapsedSeconds < 300 ? 0.004 : 0.0025;
      if (roll < healChance) {
        this.spawnPickup("redbull", enemy.x + 0.6, enemy.z - 0.5, 0);
      } else if (roll < healChance + 0.004) {
        this.spawnPickup("magnet", enemy.x - 0.5, enemy.z + 0.5, 0);
      } else if (roll < healChance + 0.0055 && this.elapsedSeconds > 35) {
        this.spawnPickup("fechar_live", enemy.x, enemy.z + 0.6, 0);
      }
    }
  }

  private damagePlayer(amount: number, sourceName: string, attacker?: EnemyInstance): void {
    if (this.playerInvulnTimer > 0 || this.phase !== "playing") return;

    amount = Math.max(
      1,
      Math.round(
        amount *
          (this.talent === "risco" ? 1.12 : 1) *
          (1 - 0.05 * (this.passives.get("capacete") ?? 0)) *
          this.skillBonuses.damageTakenMult *
          (this.hasMutator("canhao_vidro") ? 1.6 : 1)
      )
    );
    if (attacker && attacker.eliteMod === "vampirico" && attacker.hp > 0) {
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + Math.round(attacker.maxHp * 0.25));
    }
    this.damageTaken.set(sourceName, (this.damageTaken.get(sourceName) ?? 0) + Math.min(amount, this.playerHp));
    this.playerHp = Math.max(0, this.playerHp - amount);
    this.hitsDuringBoss += 1;
    this.playerInvulnTimer = PLAYER_BASE_STATS.invulnerabilitySec + this.skillBonuses.bonusInvuln;
    this.playerHitFlash = 1;
    this.lastDamageSource = sourceName;

    this.triggerHitstop(55, 0.08);
    this.audio.play("player_hit");
    if (this.playerHp > 0) this.say("Ovelhera", OVELHERA.hurt);
    this.pushDamageNumber(this.playerX, 2.4, this.playerZ, `-${amount}`, "player");

    if (this.playerHp <= 0) {
      if (this.skillBonuses.hasRevive && !this.reviveUsed && !this.hasMutator("sem_cura")) {
        this.reviveUsed = true;
        this.playerHp = Math.max(1, Math.round(this.playerMaxHp * 0.4));
        this.playerInvulnTimer = 2.5;
        this.spawnShockwave(this.playerX, this.playerZ, 12, 0x34d399, 0.55);
        for (const e of this.enemies) {
          if (e.hp <= 0 || e.isBoss) continue;
          const dx = e.x - this.playerX, dz = e.z - this.playerZ;
          const d = Math.hypot(dx, dz) || 1;
          if (d <= 12) {
            e.vx += (dx / d) * 18;
            e.vz += (dz / d) * 18;
          }
        }
        this.audio.playRevive();
        this.showBanner("Moderação de Emergência! De volta com 40% HP!", "pickup", 3.2);
        this.emitSnapshot(true);
        return;
      }
      this.triggerGameOver();
    } else {
      this.emitSnapshot(true);
    }
  }

  private placeTreasures() {
    for (const lm of this.mapScene.landmarks) {
      const d = Math.hypot(lm.x, lm.z);
      if (d < 20) continue;
      const pos = this.resolveArenaBounds(lm.x - lm.x * 5 / d, lm.z - lm.z * 5 / d, 2, this.mapScene.obstacles);
      this.spawnPickup("chest", pos.x, pos.z, 0, lm.label);
    }
  }

  private spawnPickup(kind: PickupKind, x: number, z: number, xpValue: number, landmark?: string, restoring = false): void {
    if (!restoring && kind.startsWith("xp_") && this.pickups.length >= 170) {
      // Consolida o valor das gemas mesmo se só restarem médias/grandes.
      const stored = this.pickups.findIndex((p) => !p.magnetized && p.kind.startsWith("xp_"));
      if (stored >= 0) {
        const old = this.pickups[stored]!;
        xpValue += old.xpValue;
        this.pickups.splice(stored, 1);
      }
    } else if (!restoring && kind !== "chest" && !kind.startsWith("xp_")) {
      // Limita itens não-XP em partidas longas/Infinito (descarta distantes ou mais antigos acima de 8 por tipo).
      let sameKind = 0;
      let farthestIdx = -1;
      let farthestDist = -1;
      for (let i = this.pickups.length - 1; i >= 0; i--) {
        const p = this.pickups[i]!;
        if (p.kind !== kind) continue;
        const d = Math.hypot(p.x - this.playerX, p.z - this.playerZ);
        if (d > 110) {
          this.removeObject(p.mesh);
          this.pickups.splice(i, 1);
          continue;
        }
        sameKind++;
        if (d > farthestDist) {
          farthestDist = d;
          farthestIdx = i;
        }
      }
      if (sameKind >= 8 && farthestIdx >= 0) {
        this.removeObject(this.pickups[farthestIdx]!.mesh);
        this.pickups.splice(farthestIdx, 1);
      }
    }

    const mesh = createPickupMesh(kind, this.lib);
    mesh.position.set(x, 0, z);
    if (!kind.startsWith("xp_")) this.scene.add(mesh);

    this.pickups.push({
      id: this.nextEntityId++,
      kind,
      mesh,
      x,
      z,
      xpValue,
      age: 0,
      magnetized: false,
      landmark,
    });
  }

  private updatePickups(dt: number): void {
    const magnetLevel = this.passives.get("ima_xp") ?? 0;
    const reach = this.talent === "coleta" ? 1.2 : this.talent === "corrida" ? 0.85 : 1;
    const pickupRadius =
      PLAYER_BASE_STATS.pickupRadius *
      reach *
      this.skillBonuses.pickupRangeMult *
      (magnetLevel === 5 ? 2.8 : 1 + magnetLevel * 0.35);

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      if (this.phase !== "playing") break;
      const p = this.pickups[i]!;
      p.age += dt;
      if (p.kind === "chest") {
        // O mesmo baú é visto no bloco mais próximo e só pode ser aberto uma vez por fase.
        p.x = nearestTileCopy(p.x, this.playerX);
        p.z = nearestTileCopy(p.z, this.playerZ);
        p.mesh.position.set(p.x, 0.1 + 0.07 * Math.sin(p.age * 3), p.z);
      } else {
        p.mesh.rotation.y += dt * (p.kind === "redbull" ? 2.4 : 3.2);
        p.mesh.position.y = Math.sin(p.age * 4.5 + p.id) * 0.14;
      }

      const dx = this.playerX - p.x;
      const dz = this.playerZ - p.z;
      const dist = Math.hypot(dx, dz);

      if (dist <= (p.kind === "chest" ? 2.5 : pickupRadius)) {
        p.magnetized = true;
      }

      if (p.magnetized && dist > 0.01) {
        const pullSpeed = p.kind.startsWith("xp_") ? 19.5 : 15;
        p.x += (dx / dist) * pullSpeed * dt;
        p.z += (dz / dist) * pullSpeed * dt;
        p.mesh.position.x = p.x;
        p.mesh.position.z = p.z;
      }

      if (dist <= 1.15) {
        if (!p.kind.startsWith("xp_")) this.removeObject(p.mesh);
        this.pickups.splice(i, 1);
        this.collectPickup(p);
      }
    }
  }

  private collectPickup(p: PickupInstance): void {
    if (p.kind === "chest") {
      this.counters.chests += 1;
      this.score += 150;
      this.playerXp += this.playerXpToNext;
      const reward = chestReward(this.rng.seed, MAP_DEFINITIONS[this.currentMapId].order, p.landmark ?? "");
      const noHeal = this.hasMutator("sem_cura");
      if (reward !== "comum" && !noHeal) this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 30);
      if (reward === "lendario") this.rerollsLeft++;
      const label = reward === "lendario"
        ? (noHeal ? "lendário · +1 sorteio" : "lendário · +30 HP e +1 sorteio")
        : reward === "raro"
          ? (noHeal ? "raro" : "raro · +30 HP")
          : "comum";
      this.showBanner(`Baú ${label} · +1 nível`, "pickup", 3);
      this.checkLevel();
      return;
    }
    if (p.kind === "redbull") {
      const noHeal = this.hasMutator("sem_cura");
      const heal = noHeal ? 0 : Math.min(38, this.playerMaxHp - this.playerHp);
      if (!noHeal) this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 38);
      this.redBullBoostTimer = Math.max(this.redBullBoostTimer, 5.2);
      this.audio.play("redbull");
      this.pushDamageNumber(
        this.playerX,
        2.5,
        this.playerZ,
        heal > 0 ? `+${Math.round(heal)} HP` : "RED BOY!",
        "heal"
      );
      this.showBanner(noHeal ? "Red Boy gelado! +velocidade (Sem Cura)" : "Red Boy gelado! +HP e velocidade!", "pickup", 2.0);
      this.emitSnapshot(true);
      return;
    }

    if (p.kind === "magnet") {
      for (const item of this.pickups) {
        if (item.kind.startsWith("xp_")) item.magnetized = true;
      }
      this.audio.play("powerup");
      this.spawnShockwave(this.playerX, this.playerZ, 9, 0x14b8a6, 0.35);
      this.showBanner("Ímã da Live ativado!", "pickup", 2.0);
      return;
    }

    if (p.kind === "fechar_live") {
      this.spawnShockwave(this.playerX, this.playerZ, 26, 0xf43f5e, 0.55);
      this.triggerHitstop(85, 0.05);
      this.audio.play("boss_down");
      this.clearShoutTimer = 2.1;
      if (this.speech?.kind === "skill") this.speech = null;
      for (const enemy of this.enemies) {
        if (enemy.hp <= 0) continue;
        const dmg = enemy.isBoss ? 180 : enemy.isMiniboss ? 360 : 9999;
        this.damageEnemy(enemy, dmg, 0, 0, true, "fechar_live");
      }
      return;
    }

    this.playerXp += p.xpValue;
    this.score += p.xpValue * 3;
    this.audio.play("xp");

    this.checkLevel();
  }

  private checkLevel() {
    while (this.phase === "playing" && this.playerXp >= this.playerXpToNext) {
      this.playerXp -= this.playerXpToNext;
      this.playerLevel += 1;
      this.playerXpToNext = xpRequiredForLevel(this.playerLevel);
      this.triggerLevelUp();
    }
  }

  private triggerLevelUp(): void {
    const choices = this.rollUpgradeChoices();
    if (choices.length === 0) {
      if (!this.hasMutator("sem_cura")) {
        const healAmount = this.endlessMode && this.playerLevel >= 55 ? 12 : 25;
        this.playerHp = Math.min(this.playerMaxHp, this.playerHp + healAmount);
      }
      this.score += 250;
      this.audio.play("levelup");
      this.redBullBoostTimer = Math.max(8, this.redBullBoostTimer);
      const resetCd = !(this.endlessMode && this.playerLevel >= 65);
      if (resetCd) this.weaponCooldowns.clear();
      this.showBanner(
        `Nível ${this.playerLevel}: Boi no auge · +250 pts${resetCd ? ", recarga imediata" : ""} e 8 s de impulso`,
        "pickup",
        3
      );
      this.emitSnapshot(true);
      return;
    }

    this.upgradeChoices = choices;
    this.phase = "levelup";
    // Salva com as cartas já sorteadas: recarregar a página não sorteia outras
    this.persistNow();
    this.keys.clear();
    this.setVirtualMove(0, 0);
    this.audio.play("levelup");
    this.spawnShockwave(this.playerX, this.playerZ, 6, 0xfacc15, 0.4);
    this.emitSnapshot(true);
  }

  /** `wholePool` devolve todas as cartas possíveis, embaralhadas, em vez de só três. */
  private rollUpgradeChoices(wholePool = false): UpgradeChoice[] {
    const pool: UpgradeChoice[] = [];

    const weaponLimit = this.hasMutator("uma_arma") ? 1 : WEAPON_LIMIT;
    for (const w of WEAPON_LIST) {
      const current = this.weapons.get(w.id) ?? 0;
      if (!current && this.weapons.size >= weaponLimit) continue;
      if (current < w.maxLevel && !this.banished.has(w.id)) {
        const nextLevel = current + 1;
        pool.push({
          kind: "weapon",
          id: w.id,
          name: w.name,
          tagline: w.tagline,
          description: w.levelDescriptions[nextLevel - 1] ?? w.tagline,
          color: w.color,
          currentLevel: current,
          nextLevel,
          maxLevel: w.maxLevel,
          isNew: current === 0,
        });
      }
    }

    for (const p of PASSIVE_LIST) {
      const current = this.passives.get(p.id) ?? 0;
      if (!current && this.passives.size >= PASSIVE_LIMIT) continue;
      if (current < p.maxLevel && !this.banished.has(p.id)) {
        const nextLevel = current + 1;
        pool.push({
          kind: "passive",
          id: p.id,
          name: p.name,
          tagline: p.tagline,
          description: p.levelDescriptions[nextLevel - 1] ?? p.tagline,
          color: p.color,
          currentLevel: current,
          nextLevel,
          maxLevel: p.maxLevel,
          isNew: current === 0,
        });
      }
    }

    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.rewards.next() * (i + 1));
      const tmp = pool[i]!;
      pool[i] = pool[j]!;
      pool[j] = tmp;
    }

    if (wholePool) return pool;

    const maxCards = 3 + this.skillBonuses.extraChoices;

    if (this.playerLevel <= 4) {
      const weaponsOnly = pool.filter((c) => c.kind === "weapon");
      const passivesOnly = pool.filter((c) => c.kind === "passive");
      const selected: UpgradeChoice[] = [];
      // No início, ofereça uma melhoria para uma arma já equipada.
      weaponsOnly.sort((a, b) => Number(a.isNew) - Number(b.isNew));
      selected.push(...weaponsOnly.slice(0, 2));
      if (passivesOnly.length > 0 && selected.length < maxCards) {
        selected.push(passivesOnly[0]!);
      }
      for (const item of pool) {
        if (selected.length >= maxCards) break;
        if (!selected.includes(item)) selected.push(item);
      }
      return selected.slice(0, maxCards);
    }

    // Uma vaga de destaque para evoluções elegíveis. A escolha consome um nível.
    if (this.evolutions.size < EVOLUTION_LIMIT) {
      const available = WEAPON_LIST.filter((weapon) => {
        const combo = EVOLUTIONS[weapon.id];
        return !this.evolutions.has(weapon.id) && this.weapons.get(weapon.id) === weapon.maxLevel &&
          (this.passives.get(combo.passive) ?? 0) >= PASSIVE_REQUIRED;
      });
      if (available.length) {
        const w = this.rewards.pick(available);
        const evolution = EVOLUTIONS[w.id];
        pool.unshift({
          kind: "evolution", id: w.id, name: evolution.name, tagline: w.name,
          description: evolution.effect, color: "#ffce47",
          currentLevel: w.maxLevel, nextLevel: w.maxLevel, maxLevel: w.maxLevel, isNew: false,
        });
      }
    }
    // Um catálogo maior não deve travar a progressão da build já escolhida.
    if (!pool.slice(0, maxCards).some((card) => !card.isNew)) {
      const upgrade = pool.findIndex((card) => !card.isNew);
      if (upgrade >= maxCards) [pool[maxCards - 1], pool[upgrade]] = [pool[upgrade]!, pool[maxCards - 1]!];
    }
    return pool.slice(0, maxCards);
  }

  /** Pontuação exibida e registrada: os pontos brutos vezes o multiplicador da dificuldade. */
  private finalScore(): number {
    return Math.round(this.score * DIFFICULTIES[this.difficulty].scoreMultiplier);
  }

  private buildSummary(victory: boolean): RunSummary {
    const weaponsUsed = Array.from(this.weapons.entries()).map(
      ([id, lvl]) => this.evolutions.has(id) ? EVOLUTIONS[id].name : `${WEAPON_DEFINITIONS[id].shortName} Nv.${lvl}`
    );
    return {
      runId: this.runId,
      rulesVersion: RULES_VERSION,
      mode: this.endlessMode ? "endless" : "campaign",
      outcome: victory ? "victory" : "defeat",
      startMapId: this.runStartMapId,
      mapId: this.currentMapId,
      loadout: {
        weapons: Array.from(this.weapons.entries()).map(([id, level]) => ({
          id,
          level,
          evolved: this.evolutions.has(id),
        })),
        passives: Array.from(this.passives.entries()).map(([id, level]) => ({ id, level })),
      },
      stats: {
        skills: this.activeSkills.length ? [...this.activeSkills] : undefined,
        mutators: this.activeMutators.length ? [...this.activeMutators] : undefined,
        elitesDefeated: this.elitesDefeated || undefined,
        synergiesTriggered: this.synergiesTriggered.size ? Array.from(this.synergiesTriggered) : undefined,
        hero: this.hero,
        talent: this.talent,
        damageDealt: Array.from(this.damageDealt.entries())
          .map(([id, amount]) => ({ id, amount: Math.round(amount) }))
          .sort((a, b) => b.amount - a.amount)
          .slice(0, 12),
        damageTaken: Array.from(this.damageTaken.entries())
          .map(([source, amount]) => ({ source, amount: Math.round(amount) }))
          .sort((a, b) => b.amount - a.amount)
          .slice(0, 12),
        chestsOpened: this.counters.chests,
        flawlessBosses: this.counters.flawless,
        minibossesDefeated: this.counters.minibosses,
        objectivesCompleted: this.counters.objectives,
      },
      difficulty: this.difficulty,
      challengeWeek: this.challengeWeek,
      startWeapon: this.startWeapon,
      score: this.finalScore(),
      kills: this.kills,
      level: this.playerLevel,
      survivalSeconds: Math.floor(this.elapsedSeconds),
      bossesDefeated: this.bossesDefeated,
      weaponsUsed,
      defeatedBy: victory ? "Vitória em São Luís!" : this.lastDamageSource,
      mapName: MAP_DEFINITIONS[this.currentMapId].name,
      victory,
      seed: this.rng.seed,
    };
  }

  private triggerCampaignVictory(): void {
    this.phase = this.bossRush ? "gameover" : "victory";
    this.keys.clear();
    this.setVirtualMove(0, 0);
    this.summary = this.buildSummary(true);
    this.persistNow();
    this.emitSnapshot(true);
  }

  // Sem RunSummary, o teste não entra na fila de pontuações nem no histórico.
  private finishTrial(outcome: TrialOutcome): void {
    if (!this.trial || this.trial.outcome) return;
    this.trial.outcome = outcome;
    this.phase = "gameover";
    this.keys.clear();
    this.setVirtualMove(0, 0);
    this.emitSnapshot(true);
  }

  private triggerGameOver(): void {
    if (this.trial) return this.finishTrial("defeat");
    this.phase = "gameover";
    this.keys.clear();
    this.setVirtualMove(0, 0);
    this.audio.play("gameover");
    this.summary = this.buildSummary(false);
    // Partida encerrada: o save some para não ser reaberta
    if (!this.temporaryRun) this.onPersist?.(null, "checkpoint");
    this.emitSnapshot(true);
  }

  // =========================================================================
  // VFX & Floating Damage Numbers
  // =========================================================================

  private spawnShockwave(
    x: number,
    z: number,
    maxRadius: number,
    color: number,
    duration: number
  ): void {
    const mesh = new THREE.Mesh(
      this.lib.ringUnit,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.12, z);
    mesh.scale.setScalar(0.3);
    this.scene.add(mesh);

    this.shockwaves.push({
      mesh,
      maxRadius,
      elapsed: 0,
      duration,
    });
  }

  private spawnBurstParticles(
    x: number,
    y: number,
    z: number,
    color: number,
    count: number
  ): void {
    const lowDensity = this.accessibility.particleDensity === "low";
    const cap = lowDensity ? 32 : this.quality === "high" ? MAX_PARTICLES_HIGH : MAX_PARTICLES_LOW;
    const toSpawn = lowDensity || this.quality === "low" ? Math.max(1, Math.ceil(count * 0.5)) : count;

    for (let i = 0; i < toSpawn; i++) {
      if (this.particles.length >= cap) break;
      const mesh = new THREE.Mesh(
        this.lib.boxUnit,
        new THREE.MeshBasicMaterial({ color })
      );
      mesh.scale.setScalar(this.fxRng.range(0.14, 0.28));
      mesh.position.set(x, y, z);
      this.scene.add(mesh);

      const angle = this.fxRng.range(0, Math.PI * 2);
      const spd = this.fxRng.range(2.5, 7.5);
      const maxLife = this.fxRng.range(0.24, 0.48);

      this.particles.push({
        mesh,
        vx: Math.cos(angle) * spd,
        vy: this.fxRng.range(3.5, 7.5),
        vz: Math.sin(angle) * spd,
        life: maxLife,
        maxLife,
      });
    }
  }

  private updateVfx(realDelta: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i]!;
      sw.elapsed += realDelta;
      const t = Math.min(1, sw.elapsed / sw.duration);
      const eased = 1 - Math.pow(1 - t, 3);
      if (sw.maxRadius > 0) sw.mesh.scale.setScalar(0.4 + sw.maxRadius * eased);
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t);
      if (t >= 1) {
        this.removeObject(sw.mesh);
        this.shockwaves.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i]!;
      pt.life -= realDelta;
      if (pt.life <= 0) {
        this.removeObject(pt.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy -= 18 * realDelta;
      pt.mesh.position.x += pt.vx * realDelta;
      pt.mesh.position.y = Math.max(0.05, pt.mesh.position.y + pt.vy * realDelta);
      pt.mesh.position.z += pt.vz * realDelta;
      const k = pt.life / pt.maxLife;
      pt.mesh.scale.setScalar(0.24 * k);
    }
  }

  private pushDamageNumber(
    worldX: number,
    worldY: number,
    worldZ: number,
    text: string,
    kind: "normal" | "crit" | "heal" | "player"
  ): void {
    if (!this.accessibility.showDamageNumbers) return;
    if (this.damageEntries.length >= MAX_DAMAGE_NUMBERS) {
      this.damageEntries.shift();
    }
    this.damageEntries.push({
      id: this.nextDamageId++,
      worldX: worldX + this.fxRng.range(-0.35, 0.35),
      worldY,
      worldZ: worldZ + this.fxRng.range(-0.35, 0.35),
      text,
      kind,
      life: 0.65,
      maxLife: 0.65,
    });
  }

  private updateDamageNumbers(realDelta: number): void {
    for (let i = this.damageEntries.length - 1; i >= 0; i--) {
      const entry = this.damageEntries[i]!;
      entry.life -= realDelta;
      entry.worldY += realDelta * 1.9;
      if (entry.life <= 0) {
        this.damageEntries.splice(i, 1);
      }
    }
  }

  // Sem sorteio de combate e sem repetição de bordões a cada acerto.
  private say(speaker: string, line: string): void {
    if (this.said.has(line) || (speaker === "Ovelhera" && this.speech?.kind === "dialogue")) return;
    this.said.add(line);
    this.speech = { speaker, line, kind: "dialogue" };
    this.speechTimer = Math.max(3.4, line.length / 16);
    this.nextSkillShout = this.elapsedSeconds + this.speechTimer + 2;
  }

  private announceBossAttack(boss: EnemyInstance, name: string) {
    // O aviso do golpe ainda precisa aparecer se uma fala da história estiver em curso.
    if (this.speech?.kind === "dialogue" || this.clearShoutTimer > 0) {
      this.showBanner(name, "boss", 1.6);
      return;
    }
    this.speech = { speaker: boss.displayName, line: name + "!", kind: "skill" };
    this.speechTimer = 1.6;
  }

  private currentSpeech(boss?: EnemyInstance): HudSnapshot["speech"] {
    if (this.clearShoutTimer > 0) return { speaker: "Ovelhera", line: "Vou fechar a live!", kind: "clear" };
    if (!boss || this.speech?.speaker !== boss.displayName) return this.speech;
    const feetY = (1 - this.tmpVec.set(boss.x, 0, boss.z).project(this.camera).y) * 50;
    const head = this.tmpVec.set(boss.x, boss.baseScale * 3, boss.z).project(this.camera);
    return { ...this.speech, anchor: { x: (1 + head.x) * 50, y: (1 - head.y) * 50, feetY } };
  }

  private showBanner(text: string, tone: FloatingBanner["tone"], durationSec: number): void {
    this.banner = { id: this.nextBannerId++, text, tone };
    this.bannerTimer = durationSec;
  }

  // =========================================================================
  // Cleanup & Snapshots para UI
  // =========================================================================

  private cleanupEnemy(enemy: EnemyInstance): void {
    if (enemy.telegraphMesh) {
      this.removeObject(enemy.telegraphMesh);
      enemy.telegraphMesh = null;
    }
    if (enemy.cruzTelegraphMesh) {
      this.removeObject(enemy.cruzTelegraphMesh);
      enemy.cruzTelegraphMesh = null;
    }
    this.removeObject(enemy.rig.root);
  }

  private clearDangers() {
    this.chilled = 0;
    for (const zone of this.dangers) this.scene.remove(zone.marker, zone.fill);
    this.dangers = [];
    this.nextDanger = this.elapsedSeconds > 0 ? 11 : 55;
  }

  private clearDynamicEntities(): void {
    this.clearDangers();
    this.clearObjective(false);
    for (const e of this.enemies) this.cleanupEnemy(e);
    this.enemies = [];

    for (const p of this.playerProjectiles) this.removeObject(p.mesh);
    this.playerProjectiles = [];

    for (const p of this.enemyProjectiles) this.removeObject(p.mesh);
    this.enemyProjectiles = [];

    this.areaEffects?.clear();
    this.zones = [];
    this.meteors = [];

    for (const sw of this.shockwaves) this.removeObject(sw.mesh);
    this.shockwaves = [];

    for (const pt of this.particles) this.removeObject(pt.mesh);
    this.particles = [];

    for (const pk of this.pickups) if (!pk.kind.startsWith("xp_")) this.removeObject(pk.mesh);
    this.pickups = [];

    for (const orb of this.brasaoOrbiters) this.scene.remove(orb.mesh);
    this.brasaoOrbiters = [];
    if (this.brasaoHalo) {
      this.scene.remove(this.brasaoHalo);
      this.brasaoHalo = null;
    }
    this.brasaoActiveTime = 0;

    for (const bot of this.bots) this.scene.remove(bot.mesh);
    this.bots = [];
    this.mapEventSteps = [];
    for (const batch of this.gemBatches.values()) batch.visible = false;
    for (const batch of this.hordeBatches.values()) batch.visible = false;

    if (this.activePortal) {
      this.removeObject(this.activePortal.mesh);
      this.activePortal = null;
    }

    this.surtoEcho = 0;
    this.combo = 0;
    this.comboTime = 0;
    this.damageEntries = [];
    this.banner = null;
    this.bannerTimer = 0;
    this.speech = null;
    this.speechTimer = 0;
    this.clearShoutTimer = 0;
    this.nextSkillShout = 0;
    this.said.clear();
    this.readingIntro = false;
  }

  private removeObject(obj: THREE.Object3D): void {
    this.scene.remove(obj);
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        if (!this.lib.isSharedGeometry(child.geometry)) {
          child.geometry.dispose();
        }
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => {
            if (!this.lib.isSharedMaterial(m)) m.dispose();
          });
        } else if (child.material && !this.lib.isSharedMaterial(child.material)) {
          child.material.dispose();
        }
      }
    });
  }

  private emitSnapshot(_immediate: boolean): void {
    const mapDef = MAP_DEFINITIONS[this.currentMapId];
    const activeBoss = this.enemies.find((e) => e.isBoss && e.hp > 0);
    const activeMiniboss = !activeBoss ? this.enemies.find((e) => e.isMiniboss && e.hp > 0) : undefined;
    if (_immediate) {
      const title = this.phase === "title";
      this.audio.sync(!document.hidden && (title || this.phase === "playing"), title ? "title" : mapDef.order, Boolean(activeBoss));
    }
    const guardTotal = guardSpecialsForStage(
      activeBoss ? MAP_DEFINITIONS[this.bossMapId(activeBoss.archetypeId)].order : mapDef.order
    );
    const bossSnapshot: BossHudSnapshot | null = activeBoss
      ? {
          id: activeBoss.archetypeId,
          name: activeBoss.displayName,
          title: activeBoss.displayTitle,
          hp: Math.max(0, Math.ceil(activeBoss.hp)),
          maxHp: activeBoss.maxHp,
          tier: activeBoss.bossTier,
          specials: this.temporaryRun ? null : completedSpecials(activeBoss),
          guardTotal: this.temporaryRun ? undefined : guardTotal,
          enraged: !this.trial && activeBoss.hp < activeBoss.maxHp / 2,
          isFinalBoss: activeBoss.isFinalBoss,
        }
      : null;

    const portalSnapshot: PortalSnapshot | null = this.activePortal
      ? {
          active: true,
          targetMapName: this.activePortal.nextMapName,
          distance: Math.round(
            Math.hypot(this.playerX - this.activePortal.x, this.playerZ - this.activePortal.z)
          ),
        }
      : null;

    const spawnAt = this.trial ? HERO_TRIAL.bossAt : this.bossRush ? 3 : mapDef.bossSpawnSecond;
    const bossCountdownSeconds =
      !this.stageBossSpawned && !activeBoss
        ? Math.max(0, Math.ceil(spawnAt - this.stageElapsedSeconds))
        : null;

    // Minimapa radar (jogador + marcos da cidade + Red Boy + Boss + Portal)
    // Radar centrado no jogador (mundo infinito); marcos usam a cópia mais próxima.
    const invR = 1 / MINIMAP_RANGE;
    const radarX = (x: number) => Math.max(-1, Math.min(1, (x - this.playerX) * invR));
    const radarZ = (z: number) => Math.max(-1, Math.min(1, (z - this.playerZ) * invR));
    const markers: MinimapMarker[] = this.mapScene.landmarks.map((lm) => ({
      nx: radarX(nearestTileCopy(lm.x, this.playerX)),
      nz: radarZ(nearestTileCopy(lm.z, this.playerZ)),
      kind: "landmark",
      label: lm.label,
    }));
    let treasure: HudSnapshot["treasure"] = null;
    for (const pk of this.pickups) {
      if (pk.kind === "chest" && pk.landmark) {
        const dx = pk.x - this.playerX;
        const dz = pk.z - this.playerZ;
        const distance = Math.round(Math.hypot(dx, dz));
        if (!treasure || distance < treasure.distance) {
          treasure = { label: pk.landmark, distance, angle: Math.atan2(dz, dx) };
        }
        markers.push({ nx: radarX(pk.x), nz: radarZ(pk.z), kind: "chest", label: pk.landmark });
      } else if (pk.kind === "redbull") {
        markers.push({
          nx: radarX(pk.x),
          nz: radarZ(pk.z),
          kind: "redbull",
        });
      }
    }
    if (activeBoss) {
      markers.push({
        nx: radarX(activeBoss.x),
        nz: radarZ(activeBoss.z),
        kind: "boss",
      });
    } else if (activeMiniboss) {
      markers.push({
        nx: radarX(activeMiniboss.x),
        nz: radarZ(activeMiniboss.z),
        kind: "boss",
        label: activeMiniboss.displayName,
      });
    }
    if (this.activePortal) {
      markers.push({
        nx: radarX(this.activePortal.x),
        nz: radarZ(this.activePortal.z),
        kind: "portal",
      });
    }

    const weaponsSnap: EquippedSlotSnapshot[] = Array.from(this.weapons.entries()).map(
      ([id, level]) => {
        const def = WEAPON_DEFINITIONS[id];
        return {
          id,
          name: this.evolutions.has(id) ? EVOLUTIONS[id].name : def.name,
          shortName: def.shortName,
          level,
          evolved: this.evolutions.has(id),
          maxLevel: def.maxLevel,
          color: def.color,
          kind: "weapon",
        };
      }
    );

    const passivesSnap: EquippedSlotSnapshot[] = Array.from(this.passives.entries()).map(
      ([id, level]) => {
        const def = PASSIVE_DEFINITIONS[id];
        return {
          id,
          name: def.name,
          shortName: def.shortName,
          level,
          maxLevel: def.maxLevel,
          color: def.color,
          kind: "passive",
        };
      }
    );

    const damageNumbers: DamageNumberSnapshot[] = [];
    if (this.phase === "playing") {
      for (const d of this.damageEntries) {
        this.tmpVec.set(d.worldX, d.worldY, d.worldZ).project(this.camera);
        if (this.tmpVec.z > 1) continue;
        const sx = (this.tmpVec.x * 0.5 + 0.5) * 100;
        const sy = (-this.tmpVec.y * 0.5 + 0.5) * 100;
        if (sx < -5 || sx > 105 || sy < -5 || sy > 105) continue;
        damageNumbers.push({
          id: d.id,
          x: sx,
          y: sy,
          text: d.text,
          kind: d.kind,
          alpha: Math.min(1, d.life / (d.maxLife * 0.6)),
        });
      }
    }

    this.onSnapshot({
      hero: this.hero,
      talent: this.talent,
      startWeapon: this.startWeapon,
      startMapId: this.runStartMapId,
      bossRush: this.bossRush,
      trial: this.trial && { ...this.trial },
      phase: this.phase,
      mapId: this.currentMapId,
      mapName: mapDef.name,
      mapOrder: mapDef.order,
      totalMaps: MAP_LIST.length,
      stageElapsedSeconds: Math.floor(this.stageElapsedSeconds),
      bossCountdownSeconds,
      hp: Math.ceil(this.playerHp),
      maxHp: this.playerMaxHp,
      xp: this.playerXp,
      xpToNext: this.playerXpToNext,
      level: this.playerLevel,
      score: this.finalScore(),
      kills: this.kills,
      wave: this.wave,
      elapsedSeconds: Math.floor(this.elapsedSeconds),
      bossesDefeated: this.bossesDefeated,
      redBullBoostRemaining: Math.max(0, Number(this.redBullBoostTimer.toFixed(1))),
      weapons: weaponsSnap,
      passives: passivesSnap,
      upgradeChoices: this.upgradeChoices,
      rerollsLeft: this.rerollsLeft,
      banishesLeft: this.banishesLeft,
      banished: Array.from(this.banished),
      difficulty: this.difficulty,
      challengeWeek: this.challengeWeek,
      objective: this.objective
        ? {
            label: this.objective.label,
            progress: Math.min(1, this.objective.held / OBJECTIVE_HOLD_SECONDS),
            secondsLeft: Math.max(0, Math.ceil(this.objective.timeLeft)),
            distance: Math.round(Math.hypot(this.objective.x - this.playerX, this.objective.z - this.playerZ)),
            angle: Math.atan2(this.objective.z - this.playerZ, this.objective.x - this.playerX),
            inside:
              Math.hypot(this.objective.x - this.playerX, this.objective.z - this.playerZ) <= this.objective.radius,
          }
        : null,
      boss: bossSnapshot,
      miniboss: activeMiniboss
        ? {
            name: activeMiniboss.displayName,
            hp: Math.max(0, Math.ceil(activeMiniboss.hp)),
            maxHp: activeMiniboss.maxHp,
          }
        : null,
      activeSynergies: this.getActiveSynergies(),
      reviveReady: this.skillBonuses.hasRevive && !this.reviveUsed && !this.hasMutator("sem_cura"),
      activeSkillCount: this.activeSkills.length,
      mutators: this.activeMutators.length ? [...this.activeMutators] : undefined,
      accessibility: { ...this.accessibility },
      portal: portalSnapshot,
      minimap: {
        playerNx: 0,
        playerNz: 0,
        markers,
      },
      banner: this.banner,
      speech: this.currentSpeech(activeBoss),
      damageNumbers,
      summary: this.summary,
      seed: this.rng.seed,
      enemyCount: this.enemies.length,
      quality: this.quality,
      muted: this.audio.isMuted(),
      needsAudioGesture: this.audio.needsGesture(),
      music: this.audio.getVolume("music"),
      effects: this.audio.getVolume("effects"),
      cueLevels: this.audio.getCueLevels(),
      treasure,
      combo: this.combo,
      comboRemaining: this.comboTime / 2.4,
      hurt: this.reducedMotion.matches || this.accessibility.reduceFlash ? 0 : this.playerHitFlash,
    });
  }
}
