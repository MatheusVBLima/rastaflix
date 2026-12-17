import * as THREE from "three";
import { eliteHit, hordeHealth, spawnInterval, weaponCooldown, type Volley } from "./combatBalance";
import { HERO_TRIAL, createTrialWaves, type TrialStats, type TrialOutcome } from "./heroTrial";
import { HEROES, restoreHero, TALENTS, type Hero, type Talent } from "./progression";
import { bossRushRules, ELITES, chestReward, stageEvent } from "./stageEvents";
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
  EnemyArchetypeId,
  BossProgress,
  CombatSnapshot,
  EquippedSlotSnapshot,
  FloatingBanner,
  GamePhase,
  HudSnapshot,
  MapId,
  MinimapMarker,
  PassiveId,
  PickupKind,
  PortalSnapshot,
  QualityLevel,
  RunSummary,
  SavedRun,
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
  animPhase: number;
  squashTimer: number;
  attackCooldown: number;
  telegraphMesh: THREE.Object3D | null;
}

type PlayerProjectile = Omit<CombatSnapshot["shots"][number], "hitIds"> & {
  mesh: THREE.Object3D;
  hitIds: Set<number>;
};
type EnemyProjectile = CombatSnapshot["bolts"][number] & { mesh: THREE.Mesh };
type HazardZone = CombatSnapshot["clouds"][number] & { mesh: THREE.Group };
type MeteorStrike = CombatSnapshot["meteors"][number] & { ringMesh: THREE.Mesh; meteorMesh: THREE.Mesh };

interface DangerZone {
  duration: number;
  ice: boolean;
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
const AUTOSAVE_INTERVAL = 5;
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
  private skin = { shirt: 0xffffff, shorts: 0xffffff, hair: null as number | null };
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
  private said = new Set<string>();

  // Entidades ativas
  private enemies: EnemyInstance[] = [];
  private playerProjectiles: PlayerProjectile[] = [];
  private enemyProjectiles: EnemyProjectile[] = [];
  private zones: HazardZone[] = [];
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

    // Evita renderizar um segundo mapa de sombras a cada quadro em telas pequenas.
    const compactTouch = window.matchMedia("(pointer: coarse) and (max-width: 920px)").matches;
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
    this.idleSeconds = 0;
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
    this.fxRng = createSeededRandom(this.rng.seed ^ 0x64adbe);
    this.rewards = createSeededRandom(this.rng.seed ^ 0x248b9f);
    this.runId = crypto.randomUUID();
    this.runStartMapId = this.currentMapId;
    this.damageDealt.clear();
    this.damageTaken.clear();
    const swap = this.talent === "sorte" ? 1 : this.talent === "filtro" ? -1 : 0;
    this.rerollsLeft = REROLLS_PER_RUN + swap;
    this.banishesLeft = BANISHES_PER_RUN - swap;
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
    this.playerMaxHp = PLAYER_BASE_STATS.maxHp;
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
    this.spawnTimer = 0.5;
    this.worldRedBullTimer = 16;

    // A travessia preserva a build e recupera um quarto da vida máxima.
    this.playerX = 0;
    this.playerZ = 0;
    this.playerHp = Math.min(this.playerMaxHp, this.playerHp + Math.round(this.playerMaxHp * 0.25));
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
    if (this.temporaryRun) return;
    if (this.phase !== "victory") return;
    this.endlessMode = true;
    this.endlessBossTimer = 95;
    this.summary = null;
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
        this.playerMaxHp = PLAYER_BASE_STATS.maxHp + choice.nextLevel * 25;
        this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 25);
      }
    }

    this.upgradeChoices = [];
    this.say("Ovelhera", OVELHERA.level);
    this.playerInvulnTimer = Math.max(this.playerInvulnTimer, 0.74);
    this.phase = "playing";
    this.audio.play("powerup");
    this.checkLevel();
    this.persistNow();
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
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 25);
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
    if (!this.onPersist) return null;
    const save = this.serializeRun();
    return save && this.onPersist(save, reason) ? save : null;
  }

  /** Estado da partida em andamento, ou null se não há partida para salvar. */
  private captureCombat(): CombatSnapshot {
    const obj = this.objective;
    return {
      nextId: this.nextEntityId,
      invuln: this.playerInvulnTimer,
      idle: this.idleSeconds,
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
      clouds: this.zones.map(({ mesh, ...cloud }) => cloud),
      meteors: this.meteors.map(({ ringMesh, meteorMesh, ...meteor }) => meteor),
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
    for (const c of state.clouds) {
      this.zones.push({ ...c, mesh: this.cloudMesh(c.x, c.z, c.radius) });
    }
    for (const m of state.meteors) {
      this.meteors.push({ ...m, ...this.meteorMeshes(m.x, m.z, m.radius, m.elapsed / m.delay) });
    }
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
    this.equipHero(save.abandonSummary.stats?.hero ?? "ovelhera", save.abandonSummary.stats?.talent ?? "neutro");
    this.startWeapon = save.startWeapon ?? "pedra";
    this.endlessBossKills = save.endlessBossKills ?? 0;
    this.idleSeconds = save.combat?.idle ?? 0;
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
      return passive ? { ...choice, name: passive.name, tagline: passive.tagline } : choice;
    }) : [];
    this.damageDealt = new Map(save.damageDealt ?? []);
    this.damageTaken = new Map(save.damageTaken ?? []);
    this.rerollsLeft = save.rerollsLeft ?? REROLLS_PER_RUN;
    this.banishesLeft = save.banishesLeft ?? BANISHES_PER_RUN;
    this.banished = new Set(save.banished ?? []);

    for (const saved of save.enemies) {
      // Partidas anteriores à mudança de elenco mantêm posição, atributos e progresso.
      const map = MAP_DEFINITIONS[save.mapId];
      const id = saved.isBoss ? map.bossArchetypeId
        : HORDE_BY_MAP[save.mapId].includes(saved.archetypeId) ? saved.archetypeId
        : saved.archetypeId === "lucas_podolski" && !map.isFinalStage ? "paraiba" : "fubass";
      const def = ENEMY_ARCHETYPES[id];
      if (!def) continue;
      const rig = saved.isBoss
        ? createEnemyRig(def, this.lib, {
            isStageBoss: true,
            isFinalBoss: saved.isFinalBoss,
            scaleOverride: saved.baseScale,
          })
        : createEnemyRig(def, this.lib);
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
        displayName: saved.isBoss ? map.bossDisplayName : def.name + (saved.isMiniboss ? " Enfurecido" : ""),
        displayTitle: saved.isBoss ? map.bossTitle : "",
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
      });
      const boss = this.enemies[this.enemies.length - 1]!;
      if (boss.bossState === "telegraph_dash") {
        this.lineUpDash(boss, boss.dashDirX, boss.dashDirZ, boss.bossStateTimer);
      } else if (boss.bossState === "telegraph_special" && boss.specialKind) {
        this.warnSpecial(boss, boss.specialKind);
      } else if (boss.bossState === "telegraph_burst" && !boss.sequenceStep) {
        this.warnVolley(boss, boss.isFinalBoss ? 0xf43f5e : 0xfacc15);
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

    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleWindowBlur);
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);

    this.clearDynamicEntities();
    this.removeObject(this.playerRig.root);
    this.disposeCurrentMap();
    this.audio.dispose();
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

  /** Visual cosmético do herói: recolore camiseta, short e cabelo. */
  setSkin(skin: { shirt: number; shorts: number; hair: number | null }): void {
    this.skin = skin;
    this.applySkin();
    if (this.phase !== "playing") this.renderer.render(this.scene, this.camera);
  }

  private applySkin(): void {
    const skin = this.skin;
    const { tintable } = this.playerRig;
    for (const { mat, base } of tintable.shirt) mat.color.setHex(skin.shirt).multiply(base);
    for (const { mat, base } of tintable.shorts) mat.color.setHex(skin.shorts).multiply(base);
    tintable.hair.color.setHex(skin.hair ?? tintable.hairBaseColor);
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

    this.syncHordeBatches();
    this.syncGemBatches();
    this.renderer.render(this.scene, this.camera);

    if (this.phase === "playing") {
      this.autosaveAccum += rawDelta;
      if (this.autosaveAccum >= AUTOSAVE_INTERVAL) this.persistNow("auto");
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
      if (e.isBoss || e.isMiniboss) continue;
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

    const newWave = Math.floor(this.elapsedSeconds / 30) + 1;
    if (newWave > this.wave) {
      this.wave = newWave;
      if (!this.temporaryRun && !this.activePortal && !this.enemies.some((e) => e.isBoss)) this.startWave();
    }

    if (this.speechTimer > 0) {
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
    this.updatePortalCheck();
    this.updateSpawning(dt);
    this.updateWeapons(dt);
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
    // Cerca de 40% da vida do chefe da fase: dura alguns segundos mesmo contra uma build boa
    const hp = Math.round(900 * mapDef.difficultyMultiplier * diff.enemyHp);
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
      speed: def.speed * 1.12 * diff.enemySpeed,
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

  private updateElite(e: EnemyInstance, dt: number, dx: number, dz: number): void {
    e.attackCooldown -= dt;
    if (e.attackCooldown > 0) return;
    e.attackCooldown = 4.8;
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
  }

  private updatePortalCheck(): void {
    if (!this.activePortal) return;
    const dist = Math.hypot(this.playerX - this.activePortal.x, this.playerZ - this.activePortal.z);
    if (dist <= 3.1) {
      this.advanceToNextMap();
    }
  }

  private updatePlayer(dt: number, realDelta: number): void {
    const redBullLevel = this.passives.get("estoque_redbull") ?? 0;
    if (redBullLevel > 0 && this.playerHp < this.playerMaxHp) {
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + redBullLevel * 0.4 * dt);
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
    const moveSpeed = PLAYER_BASE_STATS.speed * stride * speedBonus * redBullMult * (this.chilled > 0 ? 0.55 : 1);

    this.moveVelocity.x = moveX * moveSpeed / Math.max(1, mag);
    this.moveVelocity.z = moveZ * moveSpeed / Math.max(1, mag);
    const wasIdle = this.idleSeconds >= IDLE_GRACE_SECONDS;
    this.idleSeconds = mag > 0.05 ? 0 : this.idleSeconds + dt;
    if (!wasIdle && this.idleSeconds >= IDLE_GRACE_SECONDS && !this.activePortal) {
      this.showBanner("Parado demais: a horda cercou você. Mexa-se!", "boss", 2.6);
    }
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

    this.playerRig.root.position.set(this.playerX, 0, this.playerZ);
    this.playerRig.root.rotation.y = this.playerFacing;
    this.playerRig.body.rotation.x = -0.13 * Math.cos(this.playerFacing);

    if (this.playerHitFlash > 0) {
      this.playerHitFlash = Math.max(0, this.playerHitFlash - realDelta * 4.5);
      for (const mat of this.playerRig.hitMaterials) {
        mat.emissive.setHex(0xff2222);
        mat.emissiveIntensity = this.playerHitFlash * 1.4;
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
  private markDanger(x: number, z: number, radius: number, damage: number, source: string, duration = 1, ice = false) {
    const marker = new THREE.Mesh(this.lib.warningRing, ice ? this.lib.iceEdge : this.lib.warningEdge);
    const fill = new THREE.Mesh(this.lib.shadowCircle, ice ? this.lib.iceFill : this.lib.warningFill);
    marker.rotation.x = fill.rotation.x = -Math.PI / 2;
    marker.position.set(x, 0.21, z);
    fill.position.set(x, 0.2, z);
    marker.scale.setScalar(radius);
    fill.scale.setScalar(0.01);
    this.scene.add(marker, fill);
    this.dangers.push({ marker, fill, time: duration, duration, radius, damage, source, ice });
  }

  private updateDangers(dt: number) {
    if (this.phase !== "playing" || this.activePortal) return;
    const stage = MAP_DEFINITIONS[this.currentMapId];
    const boss = this.enemies.find((e) => e.isBoss && e.hp > 0);
    // Quem fica parado vira alvo fixo: os golpes de área passam a cair sem parar em cima dele
    if (this.idleSeconds >= IDLE_GRACE_SECONDS && this.nextDanger > 3) this.nextDanger = 3;
    this.nextDanger -= dt;
    // Os próprios golpes dos chefes ocupam a arena. Só empilha o cerco se o herói parar.
    if (this.nextDanger <= 0 && (!boss || this.idleSeconds >= IDLE_GRACE_SECONDS)) {
      this.nextDanger = boss ? 4.7 : Math.max(6, 14 - this.elapsedSeconds / 140);
      const count = boss ? 3 : this.elapsedSeconds > 240 ? 2 : 1;
      const vx = this.moveVelocity.x;
      const vz = this.moveVelocity.z;
      const heading = Math.atan2(vx, vz);
      const radius = 2.8 + Math.min(0.8, stage.order * 0.15);
      for (let i = 0; i < count; i++) {
        const offset = i === 0 ? 0 : (i === 1 ? 1 : -1) * (this.wave % 2 ? -1 : 1) * radius * 1.75;
        const x = this.playerX + vx * 0.87 + offset * Math.cos(heading);
        const z = this.playerZ + vz * 0.87 - offset * Math.sin(heading);
        this.markDanger(x, z, radius, Math.round((12 + stage.order * 4) * DIFFICULTIES[this.difficulty].enemyDamage),
          boss?.displayName ?? "Cerco da horda");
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
      this.spawnBurstParticles(x, 0.3, z, zone.ice ? 0x59cdff : 0xff3c42, 9);
      this.spawnShockwave(x, z, zone.radius, zone.ice ? 0x59cdff : 0xfe4234, 0.23);
      this.scene.remove(zone.marker, zone.fill);
      this.dangers.splice(i, 1);
    }
  }

  // Alterna uma frente concentrada com um cerco que deixa uma rota de fuga.
  private startWave() {
    const arc = this.wave % 2 === 0;
    const start = this.rng.range(0, Math.PI * 2);
    // Os primeiros cercos dão tempo para completar as escolhas iniciais.
    const count = Math.min(34, 4 + this.wave * 2);
    const cap = MAP_DEFINITIONS[this.currentMapId].maxEnemiesBase;
    for (let i = 0; i < count && this.enemies.length < cap; i++) {
      const theta = start + (i / count) * (arc ? 1.35 : Math.PI * 1.68);
      this.spawnCommonEnemy(18 + (i % 2) * 1.3, theta);
    }
    this.showBanner(`Onda ${this.wave}: o Muro mandou reforço.`, "wave", 2.1);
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
        this.endlessBossTimer = 95;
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
      this.spawnTimer = spawnInterval(this.elapsedSeconds, mapDef.difficultyMultiplier, DIFFICULTIES[this.difficulty], hasBoss);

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

    // Depois da campanha, a pressão vem dos chefes em vez de dois multiplicadores crescentes.
    const rampSeconds = Math.min(this.elapsedSeconds, 1900) * DIFFICULTY_TIME_SCALE;
    // Quem começa em uma cidade avançada ainda entra com Pedra no nível 1.
    const stageScale = 1 + (mapDef.difficultyMultiplier - 1) * Math.min(1, this.elapsedSeconds / 120);
    const rig = createEnemyRig(def, this.lib);
    rig.root.position.set(sx, 0, sz);
    this.scene.add(rig.root);

    const elite = heading !== undefined && this.elapsedSeconds >= 50 && this.enemies.length % 4 === 0;
    const diff = DIFFICULTIES[this.difficulty];
    const endlessStep = this.endlessMode ? Math.min(ENDLESS_STEP_CAP, this.endlessBossKills) : 0;
    const hpScale = hordeHealth(this.elapsedSeconds, mapDef.difficultyMultiplier, diff);
    const damageScale = THREE.MathUtils.lerp(1, diff.enemyDamage, Math.min(1, this.elapsedSeconds / 75));
    const hp = Math.round(
      def.baseHp * (elite ? 3.5 : 1) * hpScale * (1 + endlessStep * ENDLESS_HP_STEP)
    );
    if (elite) rig.body.scale.multiplyScalar(1.23);
    this.enemies.push({
      id: this.nextEntityId++,
      archetypeId,
      isBoss: false,
      isFinalBoss: false,
      isMiniboss: false,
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
      speed: def.speed * (1 + Math.min(0.72, rampSeconds / 400)) * (elite ? 1.45 : 1) * diff.enemySpeed,
      damage: Math.round(
        def.damage *
          (1 + rampSeconds / 630) *
          Math.sqrt(stageScale) *
          damageScale *
          (1 + endlessStep * ENDLESS_DAMAGE_STEP)
      ),
      radius: def.radius * (elite ? 1.23 : 1),
      hitFlash: 0,
      isFlashing: false,
      slowTimer: 0,
      slowFactor: 1,
      animPhase: this.fxRng.range(0, Math.PI * 2),
      squashTimer: 0,
      attackCooldown: def.rangedCooldown ? this.rng.range(1.2, def.rangedCooldown) : 0,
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

  private spawnStageBoss(tier: number): void {
    const mapDef = MAP_DEFINITIONS[this.currentMapId];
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

    const baseBossHp = isFinalBoss ? def.baseHp * 2.8 : (mapDef.order < 4 ? 3000 : 2400) * mapDef.difficultyMultiplier;
    const diff = DIFFICULTIES[this.difficulty];
    const tierGrowth = this.endlessMode ? Math.min(tier - 1, 4) + Math.sqrt(Math.max(0, tier - 5)) : tier - 1;
    const hp = this.trial ? HERO_TRIAL.bossHp : Math.round(baseBossHp * (1 + tierGrowth * 0.36) * diff.enemyHp * (this.bossRush ? 0.6 : 1));
    this.hitsDuringBoss = 0;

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
      speed: (isFinalBoss ? def.speed : def.speed * 1.05) + tierGrowth * 0.2,
      damage: Math.round(((isFinalBoss ? def.damage : 18 * mapDef.difficultyMultiplier) + tierGrowth * 4) * diff.enemyDamage),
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
      attackCount: 0,
      specialKind: null,
      specialIndex: 0,
      overclockTimer: 0,
      overclockShot: 0,
    });

    this.nextDanger = 3.5;
    this.audio.play("boss_warn");
    this.say(mapDef.bossDisplayName, STAGE_STORY[this.currentMapId].bossAppear);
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

    const pos = this.resolveArenaBounds(x, z, 2.5, this.mapScene.obstacles);
    const mesh = createStagePortalMesh(this.lib);
    mesh.position.set(pos.x, 0, pos.z);
    this.scene.add(mesh);

    this.activePortal = {
      mesh,
      x: pos.x,
      z: pos.z,
      nextMapId: nextDef.id,
      nextMapName: nextDef.name,
    };

    this.showBanner(`Portal aberto pra ${nextDef.name}! Entra ou aperta E, boi.`, "pickup", 4.5);
  }

  // =========================================================================
  // Armas da Lore
  // =========================================================================

  private getCooldownMultiplier(): number {
    const hypeLevel = this.passives.get("hype_live") ?? 0;
    const tempo = this.hero === "ovelhera_raid" ? (this.combo >= 10 ? 0.88 : 1.04) : 1;
    return [1, 0.9, 0.81, 0.73, 0.66, 0.6][hypeLevel]! * tempo;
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
      }

      this.weaponCooldowns.set(weaponId, weaponCooldown(weaponId, level) * cdMult);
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
    if (id === "bilu") {
      const hit = new Set<number>();
      let from = { x, z };
      let target: EnemyInstance | null = nearest;
      while (target && hit.size < (evolved ? 12 : level + 2)) {
        if (hit.size && Math.hypot(target.x - from.x, target.z - from.z) > (evolved ? 14 : 8)) break;
        hit.add(target.id);
        this.strikeLine(from.x, from.z, target.x, target.z, color);
        const charged = this.weapons.has("professor_maconha") && target.slowTimer > 0;
        this.damageEnemy(target, 22 + 9 * level, 0, 0, charged, id);
        from = target;
        target = this.findNearestEnemy(from.x, from.z, hit);
      }
      return;
    }
    if (id === "raid") {
      let target = nearest;
      for (const e of this.enemies) {
        if (e.hp > 0 && e.hp / e.maxHp < target.hp / target.maxHp && Math.hypot(e.x - x, e.z - z) < 22) target = e;
      }
      const radius = 2.5 + level * 0.5;
      this.spawnShockwave(target.x, target.z, radius, color, 0.32);
      for (const e of this.enemies) {
        if (Math.hypot(e.x - target.x, e.z - target.z) > radius + e.radius) continue;
        this.damageEnemy(e, (37 + 17 * level) * (target === e || evolved ? 1 : 0.5), 0, 0, false, id);
      }
      return;
    }
    const angle = Math.atan2(nearest.x - x, nearest.z - z);
    const dx = Math.sin(angle), dz = Math.cos(angle);
    if (id === "muro") {
      const back = evolved ? 18 : 0;
      this.strikeLine(x - dx * back, z - dz * back, x + dx * 18, z + dz * 18, color, 3 + level);
      for (const e of this.enemies) {
        const along = (e.x - x) * dx + (e.z - z) * dz;
        const side = (e.x - x) * dz - (e.z - z) * dx;
        if (along < -back || along > 18 || Math.abs(side) > (3 + level) / 2 + e.radius) continue;
        e.slowTimer = Math.max(e.slowTimer, 1);
        e.slowFactor = Math.min(e.slowFactor, 0.55);
        this.damageEnemy(e, 28 + level * 14, 0, 0, false, id);
      }
      return;
    }
    const radius = 5 + level;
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
      this.damageEnemy(e, 26 + level * 14, nx * 15, nz * 15, cornered, id);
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

  private cloudMesh(cx: number, cz: number, radius: number) {
    const cloudGroup = new THREE.Group();
    cloudGroup.position.set(cx, 0.08, cz);

    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 22),
      new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    );
    disc.rotation.x = -Math.PI / 2;
    cloudGroup.add(disc);

    const border = new THREE.Mesh(
      this.lib.ringUnit,
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    border.rotation.x = -Math.PI / 2;
    border.scale.setScalar(radius);
    cloudGroup.add(border);

    const puffMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.42,
      roughness: 1,
      depthWrite: false,
    });
    for (let p = 0; p < 5; p++) {
      const pa = (p / 5) * Math.PI * 2;
      const puff = new THREE.Mesh(this.lib.sphereLow, puffMat);
      puff.scale.setScalar(radius * 0.42);
      puff.position.set(
        Math.cos(pa) * radius * 0.45,
        0.55 + (p % 2) * 0.25,
        Math.sin(pa) * radius * 0.45
      );
      cloudGroup.add(puff);
    }

    this.scene.add(cloudGroup);
    return cloudGroup;
  }

  private meteorMeshes(tx: number, tz: number, radius: number, progress = 0) {
    const ringMesh = new THREE.Mesh(
      this.lib.ringUnit,
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(tx, 0.06, tz);
    ringMesh.scale.setScalar(radius);
    this.scene.add(ringMesh);

    const meteorMesh = new THREE.Mesh(
      this.lib.dodecahedron,
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xfacc15,
        emissiveIntensity: 0.8,
        roughness: 0.3,
      })
    );
    meteorMesh.scale.setScalar(1.3);
    meteorMesh.position.set(tx, 16 * (1 - progress) + 0.5, tz);
    this.scene.add(meteorMesh);
    return { ringMesh, meteorMesh };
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
    const damage = 28 + (level - 1) * 7;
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
    const radius = level === 5 ? 10.6 : 5 + (level - 1) * 1.2;
    const damage = (29 + (level - 1) * 10) * (echo ? 0.5 : 1);
    const knockback = 7.2 + level * 1.3;

    this.spawnShockwave(this.playerX, this.playerZ, radius, 0xf97316, 0.34);
    this.spawnBurstParticles(this.playerX, 0.9, this.playerZ, 0xfb923c, 10);
    this.audio.play("surto");

    for (const enemy of this.enemies) {
      const dx = enemy.x - this.playerX;
      const dz = enemy.z - this.playerZ;
      const dist = Math.hypot(dx, dz);
      if (dist <= radius + enemy.radius) {
        const nx = dist > 0.01 ? dx / dist : 1;
        const nz = dist > 0.01 ? dz / dist : 0;
        this.damageEnemy(enemy, damage, nx * knockback, nz * knockback, level >= 4 && this.rng.chance(0.25), "surto");
      }
    }
  }

  private fireEngrossarVoz(level: number): void {
    const target = this.findNearestEnemy(this.playerX, this.playerZ);
    const baseAngle = target
      ? Math.atan2(target.x - this.playerX, target.z - this.playerZ)
      : this.playerFacing;

    const directions = level >= 4 ? [baseAngle, baseAngle + Math.PI] : [baseAngle];
    const damage = 27 + (level - 1) * 10;
    const radius = 1.7 + (level - 1) * 0.35;
    const speed = 16;

    if (this.evolutions.has("engrossar_voz")) directions.push(baseAngle + Math.PI / 2, baseAngle - Math.PI / 2);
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
    const count = level >= 5 ? 3 : level >= 3 ? 2 : 1;
    const radius = 3.5 + (level - 1) * 0.6;
    const duration = 4.8 + (level - 1) * 0.7;
    const damagePerTick = 8 + (level - 1) * 3.8;
    const slowFactor = level >= 4 ? 0.45 : 0.6;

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

      const cloudGroup = this.cloudMesh(cx, cz, radius);

      this.zones.push({
        kind: "professor_maconha",
        followsPlayer: i === 0 && this.evolutions.has("professor_maconha"),
        mesh: cloudGroup,
        x: cx,
        z: cz,
        radius,
        damagePerTick,
        slowFactor,
        tickTimer: 0.1,
        life: duration,
        maxLife: duration,
      });
    }

    this.audio.play("professor_maconha");
  }

  private fireChuvaTempero(level: number): void {
    const evolved = this.evolutions.has("chuva_tempero");
    const count = evolved ? 9 : level >= 5 ? 6 : level >= 4 ? 4 : level >= 2 ? 3 : 2;
    const radius = (2.8 + (level - 1) * 0.4) * (evolved ? 1.25 : 1);
    const damage = 28 + (level - 1) * 12;

    for (let i = 0; i < count; i++) {
      let tx = this.playerX + this.rng.range(-12, 12);
      let tz = this.playerZ + this.rng.range(-12, 12);
      if (this.enemies.length > 0 && i < this.enemies.length && (i === 0 || this.rng.chance(0.75))) {
        const target = this.enemies[Math.floor(this.rng.next() * this.enemies.length)]!;
        tx = target.x + this.rng.range(-1.4, 1.4);
        tz = target.z + this.rng.range(-1.4, 1.4);
      }

      const { ringMesh, meteorMesh } = this.meteorMeshes(tx, tz, radius);

      this.meteors.push({
        ringMesh,
        meteorMesh,
        x: tx,
        z: tz,
        radius,
        damage,
        delay: 0.48 + i * 0.09,
        elapsed: 0,
      });
    }
  }

  private fireEsculacho(level: number): void {
    const count = level >= 5 ? 4 : level >= 4 ? 3 : level >= 2 ? 2 : 1;
    const evolved = this.evolutions.has("esculacho");
    const bounces = evolved ? 7 : level >= 5 ? 4 : level >= 3 ? 3 : 1;
    const damage = 25 + (level - 1) * 7;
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
          this.damageEnemy(
            enemy,
            enemy.isBoss || enemy.isMiniboss ? eliteHit(p.kind, p.damage, enemy.id, p.volley) : p.damage,
            (p.vx / vLen) * p.knockback,
            (p.vz / vLen) * p.knockback,
            false,
            p.kind
          );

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
        this.removeObject(zone.mesh);
        this.zones.splice(i, 1);
        continue;
      }

      if (zone.followsPlayer) {
        zone.x = this.playerX;
        zone.z = this.playerZ;
        zone.mesh.position.set(zone.x, 0.08, zone.z);
      }
      zone.mesh.rotation.y += dt * 0.6;
      const fadeScale = zone.life < 0.5 ? zone.life / 0.5 : 1;
      zone.mesh.scale.setScalar(0.92 + Math.sin(this.visualTime * 4 + i) * 0.06 * fadeScale);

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
            const damage = enemy.isBoss || enemy.isMiniboss ? Math.min(13, zone.damagePerTick) : zone.damagePerTick;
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
      const progress = Math.min(1, m.elapsed / m.delay);
      m.meteorMesh.position.y = 16 * (1 - progress) + 0.5;
      m.meteorMesh.rotation.x += dt * 8;
      m.meteorMesh.rotation.z += dt * 6;
      m.ringMesh.scale.setScalar(m.radius * (0.8 + progress * 0.25));

      if (m.elapsed >= m.delay) {
        this.spawnShockwave(m.x, m.z, m.radius, 0xfacc15, 0.28);
        this.spawnBurstParticles(m.x, 0.6, m.z, 0xfacc15, 9);
        this.audio.play("chuva_tempero");

        for (const enemy of this.enemies) {
          if (enemy.hp <= 0) continue;
          const dx = enemy.x - m.x;
          const dz = enemy.z - m.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= m.radius + enemy.radius) {
            const nx = dist > 0.01 ? dx / dist : 1;
            const nz = dist > 0.01 ? dz / dist : 0;
            this.damageEnemy(enemy, m.damage, nx * 5, nz * 5, true, "chuva_tempero");
          }
        }

        this.removeObject(m.ringMesh);
        this.removeObject(m.meteorMesh);
        this.meteors.splice(i, 1);
      }
    }
  }

  // =========================================================================
  // IA dos Inimigos + Spatial Hash O(N) + Bosses
  // =========================================================================

  private gridKey(cx: number, cz: number): number {
    return ((cx + 256) << 10) | (cz + 256);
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

      const dx = this.playerX - e.x;
      const dz = this.playerZ - e.z;
      const dist = Math.hypot(dx, dz) || 0.001;

      // Reposicionamento estilo Vampire Survivors quando um mob comum fica longe demais no mapa grande
      // Boss não pode ser deixado pra trás no mundo infinito: reaparece perto do jogador
      if (e.isBoss && dist > 70) {
        const a = this.rng.range(0, Math.PI * 2);
        const pos = this.resolveArenaBounds(
          this.playerX + Math.cos(a) * 30,
          this.playerZ + Math.sin(a) * 30,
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
      const effectiveSpeed = e.speed * (e.isBoss ? Math.max(0.75, e.slowFactor) : e.slowFactor) * (e.hasteRemaining ? 1.23 : 1);

      if (e.isBoss) {
        this.updateBossAI(e, dt, dirX, dirZ, effectiveSpeed);
      } else {
        const def = ENEMY_ARCHETYPES[e.archetypeId];
        if (e.isMiniboss) this.updateElite(e, dt, dirX, dirZ);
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
            e.attackCooldown = def.rangedCooldown ?? 3.1;
            const lead = e.id % 3 === 0 ? Math.min(0.64, dist / 17) : 0;
            const tx = dx + this.moveVelocity.x * lead;
            const tz = dz + this.moveVelocity.z * lead;
            const length = Math.hypot(tx, tz) || 1;
            this.fireEnemyBolt(e.x, e.z, tx / length, tz / length, 12, e.damage, 0x38bdf8, e.displayName, e.archetypeId);
          }
        } else {
          e.x += dirX * effectiveSpeed * dt;
          e.z += dirZ * effectiveSpeed * dt;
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

      const clamped = this.resolveArenaBounds(e.x, e.z, e.radius, this.mapScene.obstacles);
      e.x = clamped.x;
      e.z = clamped.z;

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
        e.squashTimer = Math.max(0, e.squashTimer - realDelta * 7);
        const s = 1 - e.squashTimer * 0.2;
        const xz = 1 / Math.sqrt(s);
        e.rig.body.scale.set(e.baseScale * xz, e.baseScale * s, e.baseScale * xz);
      }

      if (e.rig.bossAura) {
        e.rig.bossAura.rotation.z += realDelta * 1.8;
      }

      const pDist = Math.hypot(this.playerX - e.x, this.playerZ - e.z);
      if (pDist < e.radius + PLAYER_BASE_STATS.radius) {
        this.damagePlayer(e.damage, e.displayName);
      }
    }
  }

  private supportHorde(caster: EnemyInstance) {
    const healing = caster.archetypeId === "pastor_binaldo";
    const radius = 6;
    const color = healing ? 0x49f7a8 : 0xf4b2ff;
    let count = 0;
    for (const ally of this.enemies) {
      if (ally === caster || ally.hp <= 0 || ally.isBoss) continue;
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
    const kind = PATTERNS[this.currentMapId].primary;
    if (kind === "flyby" || kind === "double") {
      this.lineUpDash(boss, dx, dz, 0.85);
      return;
    }
    boss.bossState = "casting";
    if (kind === "ice") {
      // A faixa de gelo corta o caminho atual. Saia de frente ou recue.
      boss.bossStateTimer = 1.25;
      for (let i = -2; i <= 2; i++) {
        this.markDanger(this.playerX + dz * i * 4.5, this.playerZ - dx * i * 4.5, 2.8,
          Math.round(boss.damage * 0.6), boss.displayName, 1.25, true);
      }
    } else if (kind === "kiss") {
      boss.bossStateTimer = 1.6;
      this.markDanger(boss.x, boss.z, 6.4, Math.round(boss.damage * 1.2), boss.displayName, 1.6);
    } else {
      boss.bossStateTimer = 2.2;
    }
  }

  private warnVolley(boss: EnemyInstance, color: number) {
    const primary = PATTERNS[this.currentMapId].primary;
    const warning = new THREE.Group();
    if (primary === "ice" || primary === "double" || primary === "record") {
      // Mesmos eixos do disparo, inclusive o corredor livre entre os tijolos.
      const length = 19;
      const aim = Math.atan2(boss.dashDirX, boss.dashDirZ);
      for (const shot of volley(this.currentMapId, 0, boss.bossTier)) {
        const a = aim + shot.angle;
        const lane = new THREE.Mesh(
          new THREE.PlaneGeometry(primary === "ice" ? 1.78 : 0.88, length),
          this.telegraphMaterial(primary === "ice" ? 0xff6c36 : 0xffba29, 0.37)
        );
        lane.rotation.x = -Math.PI / 2;
        lane.rotation.z = a;
        lane.position.set(Math.cos(aim) * shot.offset + Math.sin(a) * length / 2, 0,
          -Math.sin(aim) * shot.offset + Math.cos(a) * length / 2);
        warning.add(lane);
      }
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
    baseSpeed: number
  ): void {
    const telegraphColor = boss.isFinalBoss ? 0xf43f5e : 0xfacc15;
    const pattern = PATTERNS[this.currentMapId];
    let speed = baseSpeed;

    // Overclock: mais rápido e atirando sem parar enquanto durar
    if (boss.overclockTimer > 0) {
      boss.overclockTimer -= dt;
      speed *= 1.55;
      boss.overclockShot -= dt;
      if (boss.overclockShot <= 0 && boss.bossState === "chase") {
        boss.overclockShot = 0.6;
        this.fireEnemyBolt(boss.x, boss.z, dirX, dirZ, 15, Math.round(boss.damage * 0.6), 0x38bdf8, boss.displayName);
      }
      if (this.fxRng.chance(0.3)) this.spawnBurstParticles(boss.x, 0.6, boss.z, 0x38bdf8, 1);
    }

    if (boss.bossState === "chase") {
      boss.x += dirX * speed * dt;
      boss.z += dirZ * speed * dt;
      boss.attackCooldown -= dt;

      // Evita gastar a atração fora do alcance e a investida antes de entrar na tela.
      const nextPrimary = !boss.bossMoveToggle && (boss.attackCount + 1) % 3 !== 2;
      const reach = pattern.primary === "kiss" ? 11 : pattern.primary === "flyby" ? 15 : Infinity;
      if (nextPrimary && Math.hypot(this.playerX - boss.x, this.playerZ - boss.z) > reach) {
        if (boss.attackCooldown > -2) return;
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
        const attacks = STAGE_STORY[this.currentMapId];
        this.showBanner(boss.bossMoveToggle ? attacks.dash : attacks.burst, "boss", 1.6);
        boss.sequenceStep = 0;
        if (boss.bossMoveToggle) {
          this.startPrimary(boss, dirX, dirZ);
        } else {
          boss.dashDirX = dirX;
          boss.dashDirZ = dirZ;
          boss.bossState = "telegraph_burst";
          boss.bossStateTimer = 0.9;

          this.warnVolley(boss, telegraphColor);
        }
      }
    } else if (boss.bossState === "casting") {
      boss.bossStateTimer -= dt;
      const step = boss.sequenceStep ?? 0;
      if (pattern.primary === "record" && step < 5 && boss.bossStateTimer <= 2.2 - step * 0.42) {
        this.markDanger(this.playerX, this.playerZ, 2.55, Math.round(boss.damage * 0.72), boss.displayName, 0.95);
        boss.sequenceStep = step + 1;
      } else if (pattern.primary === "kiss") {
        const distance = Math.hypot(this.playerX - boss.x, this.playerZ - boss.z);
        if (distance < 17 && distance > boss.radius) {
          const pull = 3.6 * dt;
          const pos = this.resolveArenaBounds(this.playerX - dirX * pull, this.playerZ - dirZ * pull,
            PLAYER_BASE_STATS.radius, this.mapScene.obstacles);
          this.playerX = pos.x;
          this.playerZ = pos.z;
          this.playerRig.root.position.set(pos.x, 0, pos.z);
        }
      }
      if (boss.bossStateTimer <= 0) {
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
        this.markDanger(boss.x, boss.z, 2, Math.round(boss.damage * 0.65), boss.displayName, 0.85);
        boss.sequenceStep = index + 1;
      }
      if (this.fxRng.chance(0.45)) {
        this.spawnBurstParticles(boss.x, 0.5, boss.z, telegraphColor, 1);
      }
      if (boss.bossStateTimer <= 0) {
        if (pattern.primary === "double" && index === 0) {
          boss.sequenceStep = 1;
          const dx = this.playerX - boss.x, dz = this.playerZ - boss.z;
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
        for (const shot of volley(this.currentMapId, wave, boss.bossTier)) {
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
      boss.bossStateTimer -= dt;
      const kind = boss.specialKind;
      if (boss.telegraphMesh) {
        if (kind === "falta") {
          // A mira acompanha o jogador e trava no fim, dando tempo de sair da linha
          if (boss.bossStateTimer > 0.35) {
            boss.dashDirX = dirX;
            boss.dashDirZ = dirZ;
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
          const pulse = this.reducedMotion.matches ? 1 : 1 + Math.sin(this.visualTime * 14) * 0.08;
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
          ? 1.35
          : Math.max(2, (boss.isFinalBoss ? 2.9 : 3.5) - boss.bossTier * 0.2);
      }
    }
  }

  private telegraphMaterial(color: number, opacity: number): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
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
    this.showBanner(`${boss.displayName}: ${MAP_LIST[MORANGO_SPECIAL_ORDER.indexOf(kind)]!.bossSignature.name}!`, "boss", 1.8);
  }

  private warnSpecial(boss: EnemyInstance, kind: BossSpecialKind) {
    const { dashDirX: dirX, dashDirZ: dirZ } = boss;
    const color = boss.isFinalBoss ? 0xf43f5e : 0xfacc15;

    if (kind === "cruz") {
      const cross = new THREE.Group();
      for (let arm = 0; arm < 2; arm++) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 44), this.telegraphMaterial(color, 0.42));
        bar.rotation.x = -Math.PI / 2;
        bar.rotation.z = Math.atan2(dirX, dirZ) + (arm * Math.PI) / 2;
        cross.add(bar);
      }
      cross.position.set(boss.x, 0.08, boss.z);
      this.scene.add(cross);
      boss.telegraphMesh = cross;
    } else if (kind === "falta") {
      const line = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 30), this.telegraphMaterial(color, 0.5));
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
    }

  }

  private executeBossSpecial(boss: EnemyInstance, kind: BossSpecialKind, dirX: number, dirZ: number): void {
    const color = boss.isFinalBoss ? 0xf43f5e : 0xfacc15;
    this.audio.play("boss_dash");

    if (kind === "cruz") {
      // Quatro rajadas nos braços da cruz anunciada. As diagonais ficam livres.
      const base = Math.atan2(boss.dashDirX, boss.dashDirZ);
      for (let arm = 0; arm < 4; arm++) {
        const a = base + (arm * Math.PI) / 2;
        for (let shot = 0; shot < 4; shot++) {
          this.fireEnemyBolt(
            boss.x,
            boss.z,
            Math.sin(a),
            Math.cos(a),
            8.5 + shot * 2.6,
            Math.round(boss.damage * 0.7),
            color,
            boss.displayName
          );
        }
      }
      this.spawnShockwave(boss.x, boss.z, 4.5, color, 0.3);
    } else if (kind === "reforcos") {
      // Cerco de reforços em volta do jogador, com uma brecha do lado oposto ao chefe.
      const cap = MAP_DEFINITIONS[this.currentMapId].maxEnemiesBase + 8;
      const gap = Math.atan2(dirZ, dirX);
      const count = 7 + Math.min(4, boss.bossTier);
      for (let i = 0; i < count && this.enemies.length < cap; i++) {
        const theta = gap + Math.PI * 0.3 + (i / (count - 1)) * Math.PI * 1.4;
        this.spawnCommonEnemy(10.5, theta);
      }
      this.spawnShockwave(boss.x, boss.z, 7, color, 0.4);
    } else if (kind === "falta") {
      // Três chutes rápidos na linha travada. Quem saiu de lado não é atingido.
      for (let shot = 0; shot < 3; shot++) {
        this.fireEnemyBolt(
          boss.x - boss.dashDirX * shot * 2.2,
          boss.z - boss.dashDirZ * shot * 2.2,
          boss.dashDirX,
          boss.dashDirZ,
          25,
          Math.round(boss.damage * 0.9),
          0xffffff,
          boss.displayName
        );
      }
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
    art?: EnemyArchetypeId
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
      life: 3.6,
      sourceName,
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
    source: string
  ): void {
    if (enemy.hp <= 0 || this.phase !== "playing") return;

    const elite = enemy.isBoss || enemy.isMiniboss;
    const knowledge = elite ? (this.passives.get("conhecimento") ?? 0) * 0.05 : 0;
    const audience = this.combo >= 10 ? (this.passives.get("plateia") ?? 0) * 0.03 : 0;
    const mastery = this.endlessMode ? Math.min(0.36, Math.max(0, this.playerLevel - 60) * 0.015) : 0;
    const heroBonus = this.hero === "ovelhera_rasta" ? (enemy.isBoss ? 1.12 : 0.95) : 1;
    let damage = Math.round(rawDamage * heroBonus * (this.talent === "risco" ? 1.08 : 1) * (isCrit ? 1.5 : 1) * (1 + knowledge + audience + mastery));
    const cut = this.passives.get("corte") ?? 0;
    if (!elite && cut && enemy.hp - damage <= enemy.maxHp * cut * 0.04) damage = Math.max(enemy.hp, damage);
    // Conta só o dano que de fato tirou vida (o excesso no golpe final não entra)
    const dealt = Math.min(damage, enemy.hp);
    this.damageDealt.set(source, (this.damageDealt.get(source) ?? 0) + dealt);
    if (this.trial) this.trial.damage += dealt;
    enemy.hp -= damage;
    enemy.hitFlash = 1;
    enemy.squashTimer = 1;

    const kbResist = enemy.isBoss ? 0 : 1;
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
      this.triggerHitstop(90, 0.05);
      this.audio.play("boss_down");
      this.spawnShockwave(enemy.x, enemy.z, 12, enemy.isFinalBoss ? 0xf43f5e : 0xfacc15, 0.55);

      if (this.trial) return this.finishTrial("victory");

      // Recompensas garantidas
      this.spawnPickup("redbull", enemy.x + 1.4, enemy.z, 0);
      for (let g = 0; g < 6; g++) {
        const a = (g / 6) * Math.PI * 2;
        this.spawnPickup("xp_big", enemy.x + Math.cos(a) * 2.0, enemy.z + Math.sin(a) * 2.0, 14);
      }

      const defeatLine = STAGE_STORY[this.currentMapId].bossDefeat;
      if (enemy.isFinalBoss && !this.endlessMode) {
        this.triggerCampaignVictory();
      } else if (mapDef.nextMapId) {
        this.spawnStagePortal(enemy.x, enemy.z);
        // A fala do chefe derrotado vem antes do aviso do portal, que segue no minimapa
        this.say(enemy.displayName, defeatLine);
      } else {
        this.showBanner(`MORANGO DERROTADA NOVAMENTE! (+5.000 pts)`, "pickup", 3.5);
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
      if (this.trial) return;
      const xpKind: PickupKind =
        def.xpValue >= 6 ? "xp_big" : def.xpValue >= 3 ? "xp_medium" : "xp_small";
      this.spawnPickup(xpKind, enemy.x, enemy.z, def.xpValue);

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

  private damagePlayer(amount: number, sourceName: string): void {
    if (this.playerInvulnTimer > 0 || this.phase !== "playing") return;

    amount = Math.max(1, Math.round(amount * (this.talent === "risco" ? 1.12 : 1) * (1 - 0.04 * (this.passives.get("capacete") ?? 0))));
    this.damageTaken.set(sourceName, (this.damageTaken.get(sourceName) ?? 0) + Math.min(amount, this.playerHp));
    this.playerHp = Math.max(0, this.playerHp - amount);
    this.hitsDuringBoss += 1;
    this.playerInvulnTimer = PLAYER_BASE_STATS.invulnerabilitySec;
    this.playerHitFlash = 1;
    this.lastDamageSource = sourceName;

    this.triggerHitstop(55, 0.08);
    this.audio.play("player_hit");
    if (this.playerHp > 0) this.say("Ovelhera", OVELHERA.hurt);
    this.pushDamageNumber(this.playerX, 2.4, this.playerZ, `-${amount}`, "player");

    if (this.playerHp <= 0) {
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
    if (!restoring && this.pickups.length >= 170 && kind.startsWith("xp_")) {
      // Consolida o valor das gemas mesmo se só restarem médias/grandes.
      const stored = this.pickups.findIndex((p) => !p.magnetized && p.kind.startsWith("xp_"));
      if (stored >= 0) {
        const old = this.pickups[stored]!;
        xpValue += old.xpValue;
        this.removeObject(old.mesh);
        this.pickups.splice(stored, 1);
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
    const pickupRadius = PLAYER_BASE_STATS.pickupRadius * reach * (magnetLevel === 5 ? 2.8 : 1 + magnetLevel * 0.35);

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
        this.removeObject(p.mesh);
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
      if (reward !== "comum") this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 30);
      if (reward === "lendario") this.rerollsLeft++;
      const label = reward === "lendario" ? "lendário · +30 HP e +1 sorteio" : reward === "raro" ? "raro · +30 HP" : "comum";
      this.showBanner(`Baú ${label} · +1 nível`, "pickup", 3);
      this.checkLevel();
      return;
    }
    if (p.kind === "redbull") {
      const heal = Math.min(38, this.playerMaxHp - this.playerHp);
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 38);
      this.redBullBoostTimer = Math.max(this.redBullBoostTimer, 5.2);
      this.audio.play("redbull");
      this.pushDamageNumber(
        this.playerX,
        2.5,
        this.playerZ,
        heal > 0 ? `+${Math.round(heal)} HP` : "RED BOY!",
        "heal"
      );
      this.showBanner("Red Boy gelado! +HP e velocidade!", "pickup", 2.0);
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
      this.showBanner("VOU FECHAR A LIVE! (Tela limpa!)", "boss", 2.5);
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
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 25);
      this.score += 250;
      this.audio.play("levelup");
      this.redBullBoostTimer = Math.max(8, this.redBullBoostTimer);
      this.weaponCooldowns.clear();
      this.showBanner("Boi no auge · +250 pts, recarga imediata e 8 s de impulso", "pickup", 3);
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

    for (const w of WEAPON_LIST) {
      const current = this.weapons.get(w.id) ?? 0;
      if (!current && this.weapons.size >= WEAPON_LIMIT) continue;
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

    if (this.playerLevel <= 4) {
      const weaponsOnly = pool.filter((c) => c.kind === "weapon");
      const passivesOnly = pool.filter((c) => c.kind === "passive");
      const selected: UpgradeChoice[] = [];
      // No início, ofereça uma melhoria para uma arma já equipada.
      weaponsOnly.sort((a, b) => Number(a.isNew) - Number(b.isNew));
      selected.push(...weaponsOnly.slice(0, 2));
      if (passivesOnly.length > 0 && selected.length < 3) {
        selected.push(passivesOnly[0]!);
      }
      for (const item of pool) {
        if (selected.length >= 3) break;
        if (!selected.includes(item)) selected.push(item);
      }
      return selected.slice(0, 3);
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
    if (!pool.slice(0, 3).some((card) => !card.isNew)) {
      const upgrade = pool.findIndex((card) => !card.isNew);
      if (upgrade >= 3) [pool[2], pool[upgrade]] = [pool[upgrade]!, pool[2]!];
    }
    return pool.slice(0, 3);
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
    this.emitSnapshot(true);
  }

  private triggerGameOver(): void {
    if (this.trial) return this.finishTrial("defeat");
    this.phase = "gameover";
    this.keys.clear();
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
    const cap = this.quality === "high" ? MAX_PARTICLES_HIGH : MAX_PARTICLES_LOW;
    const toSpawn = this.quality === "low" ? Math.ceil(count * 0.5) : count;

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
    if (this.said.has(line) || (speaker === "Ovelhera" && this.speech)) return;
    this.said.add(line);
    this.speech = { speaker, line };
    this.speechTimer = Math.max(3.4, line.length / 16);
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

    for (const z of this.zones) this.removeObject(z.mesh);
    this.zones = [];

    for (const m of this.meteors) {
      this.removeObject(m.ringMesh);
      this.removeObject(m.meteorMesh);
    }
    this.meteors = [];

    for (const sw of this.shockwaves) this.removeObject(sw.mesh);
    this.shockwaves = [];

    for (const pt of this.particles) this.removeObject(pt.mesh);
    this.particles = [];

    for (const pk of this.pickups) this.removeObject(pk.mesh);
    this.pickups = [];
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
    if (_immediate) {
      const title = this.phase === "title";
      this.audio.sync(!document.hidden && (title || this.phase === "playing"), title ? "title" : mapDef.order, Boolean(activeBoss));
    }
    const bossSnapshot: BossHudSnapshot | null = activeBoss
      ? {
          id: activeBoss.archetypeId,
          name: activeBoss.displayName,
          title: activeBoss.displayTitle,
          hp: Math.max(0, Math.ceil(activeBoss.hp)),
          maxHp: activeBoss.maxHp,
          tier: activeBoss.bossTier,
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
      portal: portalSnapshot,
      minimap: {
        playerNx: 0,
        playerNz: 0,
        markers,
      },
      banner: this.banner,
      speech: this.speech,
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
      hurt: this.reducedMotion.matches ? 0 : this.playerHitFlash,
    });
  }
}
