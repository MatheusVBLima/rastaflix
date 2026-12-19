import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { boltTexture } from "./boltArt";
import { buildEnemyBody } from "./enemyArt";
import type { Hero } from "./progression";
import type { EliteModifierId, EnemyArchetypeDefinition, EnemyArchetypeId, PickupKind } from "./types";

export interface ObstacleCollider {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

type Tintable = { mat: THREE.MeshStandardMaterial; base: THREE.Color };
const tintable = (mat: THREE.MeshStandardMaterial): Tintable => ({ mat, base: mat.color.clone() });

export interface PlayerRig {
  readonly root: THREE.Group;
  readonly body: THREE.Group;
  readonly leftLeg: THREE.Group;
  readonly rightLeg: THREE.Group;
  readonly leftArm: THREE.Group;
  readonly rightArm: THREE.Group;
  readonly redBullAura: THREE.Mesh;
  readonly nightmareTrim?: THREE.Object3D;
  readonly hitMaterials: THREE.MeshStandardMaterial[];
  /** Materiais que os visuais desbloqueáveis recolorem */
  readonly tintable: {
    readonly shirt: Tintable[];
    readonly shorts: Tintable[];
    readonly hair: THREE.MeshStandardMaterial;
    readonly hairBaseColor: number;
  };
}

export interface FlashTarget {
  readonly mesh: THREE.Mesh;
  readonly baseMaterial: THREE.Material;
}

export interface EnemyRig {
  readonly root: THREE.Group;
  readonly body: THREE.Group;
  readonly leftLeg: THREE.Object3D;
  readonly rightLeg: THREE.Object3D;
  readonly flashTargets: FlashTarget[];
  readonly bossAura?: THREE.Mesh;
  readonly bossGuard?: THREE.Mesh;
  readonly eliteHalo?: THREE.Mesh;
}

// Facetas e contorno no mesmo mesh para manter um desenho por cristal.
function crystalGeometry(edge: number, light: number, mid: number, dark: number) {
  const vertices: number[] = [];
  const colors: number[] = [];
  const corners = [[0.32, 0, 0], [0, 0, -0.32], [-0.32, 0, 0], [0, 0, 0.32]];
  function face(a: number[], b: number[], c: number[], tint: number, scale = 1) {
    const color = new THREE.Color(tint);
    for (const point of [a, b, c]) {
      vertices.push(...point.map((value) => value * scale));
      colors.push(color.r, color.g, color.b);
    }
  }
  const top = [0, 0.42, 0];
  const bottom = [0, -0.42, 0];
  const facets = [light, mid, dark, mid];
  for (let i = 0; i < 4; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % 4]!;
    face(top, a, b, facets[i]!);
    face(bottom, b, a, dark);
    face(top, b, a, edge, 1.18);
    face(bottom, a, b, edge, 1.18);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

/**
 * Pool de geometrias, texturas e materiais compartilhados por inimigos,
 * projéteis e pickups para manter 60 FPS mesmo com 200+ mobs estilo Vampire Survivors.
 */
export class SharedAssetLibrary {
  readonly softBox = new RoundedBoxGeometry(1, 1, 1, 2, 0.19);
  readonly curl = new THREE.SphereGeometry(0.5, 14, 10);
  readonly boxUnit = new THREE.BoxGeometry(1, 1, 1);
  readonly sphereLow = new THREE.SphereGeometry(0.5, 10, 8);
  readonly cylinderUnit = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
  readonly coneUnit = new THREE.ConeGeometry(0.5, 1, 8);
  readonly octahedron = new THREE.OctahedronGeometry(0.32, 0);
  readonly dodecahedron = new THREE.DodecahedronGeometry(0.38, 0);
  readonly ringUnit = new THREE.RingGeometry(0.895, 1, 40);
  readonly torusUnit = new THREE.TorusGeometry(0.5, 0.14, 8, 16);
  readonly warningRing = new THREE.RingGeometry(0.916, 1, 56);
  readonly shadowCircle = new THREE.CircleGeometry(1, 14);

  readonly redBullTexture: THREE.CanvasTexture;
  readonly shirtFrontTexture: THREE.Texture;
  readonly shirtFrontBumpTexture: THREE.Texture;
  readonly shirtFabricTexture: THREE.Texture;
  private soberbaPrint?: THREE.Texture;
  readonly shortsFrontTexture: THREE.Texture;
  readonly shortsSideTexture: THREE.Texture;
  readonly shortsBumpTexture: THREE.Texture;

  // Materiais compartilhados (nunca descartados por entidade individual!)
  readonly sharedMaterials = new Set<THREE.Material>();
  readonly shadowMat: THREE.MeshBasicMaterial;
  readonly hitFlashMat: THREE.MeshLambertMaterial;
  readonly enemyPaint = this.trackMat(new THREE.MeshLambertMaterial({ vertexColors: true }));
  readonly iceEdge = this.trackMat(new THREE.MeshBasicMaterial({ color: 0x00bcff, toneMapped: false }));
  readonly iceFill = this.trackMat(new THREE.MeshBasicMaterial({
    color: 0x62dcff, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false,
  }));
  readonly warningEdge = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xf32d43, toneMapped: false }));
  readonly warningFill = this.trackMat(new THREE.MeshBasicMaterial({
    color: 0xe71d40, transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false,
  }));
  readonly boots = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x201933 }));
  readonly lanternGlow: THREE.SpriteMaterial;
  readonly treasureWood = this.trackMat(new THREE.MeshLambertMaterial({ color: 0x924324 }));
  readonly treasureGold = this.trackMat(new THREE.MeshLambertMaterial({ color: 0xffc02e, emissive: 0x693507 }));
  readonly glowTexture: THREE.CanvasTexture;
  readonly bossAuraCrimsonMat: THREE.MeshBasicMaterial;
  readonly bossAuraGoldMat: THREE.MeshBasicMaterial;
  readonly bossGuardMat: THREE.MeshBasicMaterial;
  readonly bossEnrageMat: THREE.MeshBasicMaterial;
  readonly brasaoMat: THREE.MeshStandardMaterial;
  readonly brasaoEvoMat: THREE.MeshStandardMaterial;
  readonly brasaoHaloMat: THREE.MeshBasicMaterial;
  readonly botBodyMat: THREE.MeshStandardMaterial;
  readonly botEvoMat: THREE.MeshStandardMaterial;
  readonly botAccentMat: THREE.MeshStandardMaterial;
  readonly eliteModMats: Record<EliteModifierId, THREE.MeshBasicMaterial>;
  readonly crystalMat = this.trackMat(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  readonly xpSmall = crystalGeometry(0x183d83, 0xecffff, 0x5ceaff, 0x158bf1);
  readonly xpMedium = crystalGeometry(0x144e54, 0xe1ffed, 0x59ff95, 0x00bd86);
  readonly xpBig = crystalGeometry(0x86431a, 0xfffce1, 0xffe644, 0xff9d0a);
  readonly redBullCanMat: THREE.MeshStandardMaterial;
  readonly redBullTopMat: THREE.MeshStandardMaterial;
  readonly redBullGlowMat: THREE.MeshBasicMaterial;
  readonly magnetMat: THREE.MeshStandardMaterial;
  readonly fecharLiveMat: THREE.MeshStandardMaterial;

  private readonly enemyBodies = new Map<EnemyArchetypeId, THREE.BufferGeometry>();

  constructor() {
    const loader = new THREE.TextureLoader();
    const loadColorTex = (url: string): THREE.Texture => {
      const tex = loader.load(url);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      return tex;
    };
    const loadDataTex = (url: string): THREE.Texture => {
      const tex = loader.load(url);
      tex.anisotropy = 4;
      return tex;
    };

    this.redBullTexture = createRedBullCanTexture();
    this.shirtFrontTexture = loadColorTex("/textures/ovelhera/shirt-front.webp");
    this.shirtFrontBumpTexture = loadDataTex("/textures/ovelhera/shirt-front-bump.webp");
    this.shirtFabricTexture = loadColorTex("/textures/ovelhera/shirt-fabric.webp");
    this.shortsFrontTexture = loadColorTex("/textures/ovelhera/shorts-front.webp");
    this.shortsSideTexture = loadColorTex("/textures/ovelhera/shorts-side.webp");
    this.shortsBumpTexture = loadDataTex("/textures/ovelhera/shorts-bump.webp");

    this.shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
      })
    );
    this.hitFlashMat = this.trackMat(
      new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffc8af, emissiveIntensity: 0.38 })
    );
    const [canvas, ctx] = makeCanvas(96, 96);
    const halo = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    halo.addColorStop(0, "#ffffff");
    halo.addColorStop(0.16, "#ffffffa0");
    halo.addColorStop(0.45, "#ffffff3b");
    halo.addColorStop(1, "#ffffff00");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 96, 96);
    this.glowTexture = new THREE.CanvasTexture(canvas);
    this.lanternGlow = this.trackMat(new THREE.SpriteMaterial({
      map: this.glowTexture, color: 0xffb036, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.bossAuraCrimsonMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.bossAuraGoldMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.bossGuardMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.bossEnrageMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff2244,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.brasaoMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xb45309,
        emissiveIntensity: 0.45,
        metalness: 0.55,
        roughness: 0.25,
      })
    );
    this.brasaoEvoMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0xfbbf24,
        emissiveIntensity: 0.55,
        metalness: 0.65,
        roughness: 0.2,
      })
    );
    this.brasaoHaloMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.botBodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x059669,
        emissiveIntensity: 0.5,
        roughness: 0.3,
      })
    );
    this.botEvoMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2dd4bf,
        emissive: 0x10b981,
        emissiveIntensity: 0.72,
        roughness: 0.2,
      })
    );
    this.botAccentMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x064e3b,
        emissive: 0x34d399,
        emissiveIntensity: 0.35,
        roughness: 0.4,
      })
    );
    const makeEliteRing = (color: number, opacity = 0.72) =>
      this.trackMat(new THREE.MeshBasicMaterial({
        color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false,
      }));
    this.eliteModMats = {
      blindado: makeEliteRing(0xf59e0b),
      frenetico: makeEliteRing(0xef4444),
      vampirico: makeEliteRing(0xc026d3),
      explosivo: makeEliteRing(0xfb923c),
      escudo_aura: makeEliteRing(0x38bdf8, 0.52),
    };
    this.redBullCanMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.redBullTexture,
        metalness: 0.45,
        roughness: 0.3,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.25,
      })
    );
    this.redBullTopMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.8, roughness: 0.2 })
    );
    this.redBullGlowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.magnetMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x14b8a6,
        emissive: 0x14b8a6,
        emissiveIntensity: 0.6,
        roughness: 0.25,
      })
    );
    this.fecharLiveMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0xfacc15,
        emissiveIntensity: 0.7,
        roughness: 0.2,
      })
    );
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.sharedMaterials.add(mat);
    return mat;
  }

  // Só carrega a estampa quando o jogador escolhe ou retoma esta versão.
  soberbaTexture() {
    if (!this.soberbaPrint) {
      this.soberbaPrint = new THREE.TextureLoader().load("/textures/ovelhera/camisa-soberba.webp");
      this.soberbaPrint.colorSpace = THREE.SRGBColorSpace;
      this.soberbaPrint.anisotropy = 8;
    }
    return this.soberbaPrint;
  }

  private readonly boltPlane = new THREE.PlaneGeometry(1.22, 1.22);
  private readonly boltMaterials = new Map<EnemyArchetypeId, THREE.MeshBasicMaterial>();

  enemyBolt(id: EnemyArchetypeId) {
    let material = this.boltMaterials.get(id);
    if (!material) {
      material = this.trackMat(new THREE.MeshBasicMaterial({ map: boltTexture(id), alphaTest: 0.3, toneMapped: false }));
      this.boltMaterials.set(id, material);
    }
    const mesh = new THREE.Mesh(this.boltPlane, material);
    mesh.rotation.x = -0.95;
    return mesh;
  }

  enemyBody(def: EnemyArchetypeDefinition) {
    let geo = this.enemyBodies.get(def.id);
    if (!geo) {
      geo = buildEnemyBody(def, this);
      this.enemyBodies.set(def.id, geo);
    }
    return geo;
  }

  isSharedGeometry(geo: THREE.BufferGeometry): boolean {
    return (
      geo === this.boltPlane || geo === this.softBox || geo === this.curl ||
      geo === this.boxUnit ||
      geo === this.sphereLow ||
      geo === this.cylinderUnit ||
      geo === this.coneUnit ||
      geo === this.octahedron ||
      geo === this.dodecahedron ||
      geo === this.ringUnit || geo === this.warningRing ||
      geo === this.xpSmall || geo === this.xpMedium || geo === this.xpBig ||
      geo === this.torusUnit ||
      geo === this.shadowCircle || this.isEnemyBody(geo)
    );
  }

  private isEnemyBody(geometry: THREE.BufferGeometry) {
    for (const body of this.enemyBodies.values()) if (geometry === body) return true;
    return false;
  }

  isSharedMaterial(mat: THREE.Material): boolean {
    return this.sharedMaterials.has(mat);
  }

  dispose(): void {
    for (const mat of this.boltMaterials.values()) mat.map?.dispose();
    this.boltPlane.dispose();
    this.softBox.dispose();
    this.curl.dispose();
    this.glowTexture.dispose();
    for (const geo of this.enemyBodies.values()) geo.dispose();
    this.boxUnit.dispose();
    this.sphereLow.dispose();
    this.cylinderUnit.dispose();
    this.coneUnit.dispose();
    this.octahedron.dispose();
    this.dodecahedron.dispose();
    this.xpSmall.dispose();
    this.xpMedium.dispose();
    this.xpBig.dispose();
    this.ringUnit.dispose();
    this.torusUnit.dispose();
    this.warningRing.dispose();
    this.shadowCircle.dispose();

    this.redBullTexture.dispose();
    this.shirtFrontTexture.dispose();
    this.shirtFrontBumpTexture.dispose();
    this.shirtFabricTexture.dispose();
    this.soberbaPrint?.dispose();
    this.shortsFrontTexture.dispose();
    this.shortsSideTexture.dispose();
    this.shortsBumpTexture.dispose();

    for (const mat of this.sharedMaterials) {
      mat.dispose();
    }
    this.sharedMaterials.clear();
  }
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  return [canvas, ctx];
}

/** O rótulo se repete nos dois lados da lata enquanto ela gira no mapa. */
function createRedBullCanTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 320);
  ctx.fillStyle = "#d7edff";
  ctx.fillRect(0, 0, 512, 320);
  ctx.fillStyle = "#1746bd";
  ctx.fillRect(0, 16, 512, 288);
  ctx.fillStyle = "#ec2540";
  ctx.fillRect(0, 66, 512, 86);
  ctx.textAlign = "center";
  ctx.font = "italic 900 80px Arial, sans-serif";
  for (const x of [128, 384]) {
    ctx.fillStyle = "#fff8e8";
    ctx.fillText("RED", x, 137);
    ctx.fillStyle = "#ffdf58";
    ctx.fillText("BOY", x, 224);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Cria o boneco 3D do Ovelhera:
 * - Rosto/cabelo afro volumoso + cavanhaque + argolinhas (baseado no hero.png)
 * - Roupa fotorrealista extraída da foto oficial: camiseta amarela do Bob Marley,
 *   short vermelho com losango lateral e sandálias de dedo.
 */
export function createOvelheraRig(lib: SharedAssetLibrary, hero: Hero = "ovelhera"): PlayerRig {
  const rasta = hero === "ovelhera_rasta";
  const soberbo = hero === "ovelhera_raid";
  const carioca = hero === "ovelhera_carioca";
  const madrugada = hero === "ovelhera_madrugada";
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const hitMaterials: THREE.MeshStandardMaterial[] = [];

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xd6966b,
    roughness: 0.72,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x34232b,
    roughness: 0.73,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });

  const shirtFrontMat = new THREE.MeshStandardMaterial({
    map: lib.shirtFrontTexture,
    bumpMap: lib.shirtFrontBumpTexture,
    bumpScale: 0.012,
    roughness: 0.88,
    metalness: 0.02,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  const shirtFabricMat = new THREE.MeshStandardMaterial({
    map: lib.shirtFabricTexture,
    bumpMap: lib.shirtFrontBumpTexture,
    bumpScale: 0.008,
    roughness: 0.9,
    metalness: 0.02,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  const shortsFrontMat = new THREE.MeshStandardMaterial({
    map: lib.shortsFrontTexture,
    bumpMap: lib.shortsBumpTexture,
    bumpScale: 0.038,
    roughness: 0.82,
    metalness: 0.03,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  const shortsSideMat = new THREE.MeshStandardMaterial({
    map: lib.shortsSideTexture,
    bumpMap: lib.shortsBumpTexture,
    bumpScale: 0.03,
    roughness: 0.8,
    metalness: 0.03,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  const strapMat = new THREE.MeshStandardMaterial({
    color: rasta ? 0x249780 : carioca ? 0x0284c7 : madrugada ? 0x22d3ee : 0x262934,
    roughness: 0.55,
  });
  const shoeSoleMat = new THREE.MeshStandardMaterial({
    color: 0x101013,
    roughness: 0.88,
    metalness: 0.05,
  });
  const silverMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.42,
    roughness: 0.2,
  });

  if (soberbo) {
    shirtFrontMat.map = lib.soberbaTexture();
    shirtFrontMat.bumpMap = null;
    shirtFabricMat.map = null;
    shirtFabricMat.bumpMap = null;
    shirtFabricMat.color.setHex(0x101016);
  }
  if (rasta) {
    hairMat.color.setHex(0x211915);
    for (const mat of [shirtFrontMat, shirtFabricMat]) {
      mat.map = null;
      mat.bumpMap = null;
      mat.color.setHex(0x323b42);
    }
  }
  if (carioca) {
    for (const mat of [shirtFrontMat, shirtFabricMat]) {
      mat.map = null;
      mat.bumpMap = null;
      mat.color.setHex(0xf8fafc);
    }
    for (const mat of [shortsFrontMat, shortsSideMat]) {
      mat.map = null;
      mat.bumpMap = null;
      mat.color.setHex(0x0ea5e9);
    }
  }
  if (madrugada) {
    for (const mat of [shirtFrontMat, shirtFabricMat]) {
      mat.map = null;
      mat.bumpMap = null;
      mat.color.setHex(0x1e1b4b);
    }
    for (const mat of [shortsFrontMat, shortsSideMat]) {
      mat.map = null;
      mat.bumpMap = null;
      mat.color.setHex(0x312e81);
    }
  }
  if (rasta || soberbo) {
    for (const mat of [shortsFrontMat, shortsSideMat]) {
      mat.map = null;
      mat.bumpMap = null;
      mat.color.setHex(rasta ? 0x314454 : 0x353941);
    }
  }

  hitMaterials.push(skinMat, shirtFrontMat, shirtFabricMat, shortsFrontMat, shortsSideMat);

  const contactShadow = new THREE.Mesh(lib.shadowCircle, lib.shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.scale.setScalar(0.8);
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  const redBullAura = new THREE.Mesh(
    lib.ringUnit,
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  redBullAura.rotation.x = -Math.PI / 2;
  redBullAura.position.y = 0.06;
  redBullAura.scale.setScalar(1.25);
  redBullAura.visible = false;
  root.add(redBullAura);

  const makeLeg = (xOffset: number, isRight: boolean): THREE.Group => {
    const legGroup = new THREE.Group();
    legGroup.position.set(xOffset, 0.76, 0);

    const legShortsMaterials = isRight
      ? [shortsSideMat, shortsFrontMat, shortsFrontMat, shortsFrontMat, shortsFrontMat, shortsFrontMat]
      : [shortsFrontMat, shortsSideMat, shortsFrontMat, shortsFrontMat, shortsFrontMat, shortsFrontMat];

    const shortTube = new THREE.Mesh(lib.softBox, legShortsMaterials);
    shortTube.scale.set(0.47, 0.44, 0.53);
    shortTube.position.y = -0.17;
    shortTube.castShadow = true;
    legGroup.add(shortTube);

    const calf = new THREE.Mesh(lib.cylinderUnit, skinMat);
    calf.scale.set(0.26, 0.28, 0.26);
    calf.position.y = -0.49;
    calf.castShadow = true;
    legGroup.add(calf);

    const sandal = new THREE.Group();
    sandal.position.set(0, -0.74, 0.065);
    sandal.rotation.y = isRight ? 0.08 : -0.08;
    legGroup.add(sandal);

    const sole = new THREE.Mesh(new RoundedBoxGeometry(0.345, 0.06, 0.51, 3, 0.029), shoeSoleMat);
    sole.position.y = 0.03;
    sole.castShadow = true;
    sandal.add(sole);
    const foot = new THREE.Mesh(new RoundedBoxGeometry(0.288, 0.128, 0.405, 4, 0.062), skinMat);
    foot.position.set(0, 0.12, -0.02);
    sandal.add(foot);
    const inside = isRight ? -1 : 1;
    for (let i = 0; i < 4; i++) {
      const toe = new THREE.Mesh(lib.curl, skinMat);
      toe.scale.set(0.092 - i * 0.008, 0.098 - i * 0.009, 0.115);
      toe.position.set(inside * (0.093 - i * 0.065), 0.111, 0.162 - i * 0.006);
      sandal.add(toe);
    }
    for (const side of [-1, 1]) {
      const path = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.146 * side, 0.055, -0.033),
        new THREE.Vector3(0.132 * side, 0.16, 0.012),
        new THREE.Vector3(0.082 * side, 0.19, 0.065),
        new THREE.Vector3(0.044 * inside, 0.174, 0.145),
        new THREE.Vector3(0.044 * inside, 0.113, 0.18),
      ]);
      sandal.add(new THREE.Mesh(new THREE.TubeGeometry(path, 9, 0.024, 7), strapMat));
    }

    return legGroup;
  };

  const leftLeg = makeLeg(-0.25, false);
  const rightLeg = makeLeg(0.25, true);
  if (rasta) for (const leg of [leftLeg, rightLeg]) {
    leg.position.x *= 0.72;
    leg.scale.set(0.73, 1, 0.87);
  }
  body.add(leftLeg, rightLeg);

  const pelvis = new THREE.Mesh(lib.softBox, shortsFrontMat);
  pelvis.scale.set(1.01, 0.27, 0.58);
  if (rasta) pelvis.scale.set(0.72, 0.27, 0.49);
  pelvis.position.y = 0.82;
  pelvis.castShadow = true;
  body.add(pelvis);

  const torsoMaterials = [
    shirtFabricMat,
    shirtFabricMat,
    shirtFabricMat,
    shirtFabricMat,
    shirtFrontMat,
    shirtFabricMat,
  ];
  // Mantém o UV da estampa e dá volume à barriga, abaixo da linha do peito.
  const shirt = rasta ? new RoundedBoxGeometry(0.77, 0.96, 0.52, 6, 0.15)
    : new RoundedBoxGeometry(1.08, 0.96, 0.72, 6, 0.23);
  const vertices = shirt.getAttribute("position");
  const shirtUV = shirt.getAttribute("uv");
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i);
    const y = vertices.getY(i);
    const z = vertices.getZ(i);
    if (rasta) {
      vertices.setX(i, x * (0.96 + 0.12 * y));
      continue;
    }
    const belly = Math.max(0, 1 - ((y + 0.13) / 0.54) ** 2);
    if (soberbo && z > 0) {
      // Compensa a compressão vertical do retrato no volume da barriga.
      const v = shirtUV.getY(i);
      shirtUV.setY(i, v + 0.027 * Math.sin(2 * Math.PI * v));
    }
    vertices.setX(i, x * (1 + 0.105 * belly));
    vertices.setZ(i, z + (z > 0 ? 0.205 : -0.038) * belly * (1 - x * x * 2.5));
  }
  shirt.computeVertexNormals();
  const torso = new THREE.Mesh(shirt, torsoMaterials);
  torso.position.y = 1.265;
  torso.castShadow = true;
  body.add(torso);

  const collar = new THREE.Mesh(lib.torusUnit, shirtFabricMat);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(0.42, 0.38, 0.28);
  collar.position.set(0, 1.74, 0.01);
  body.add(collar);

  const makeArm = (xOffset: number): THREE.Group => {
    const armGroup = new THREE.Group();
    armGroup.position.set(xOffset, 1.62, 0);

    const sleeve = soberbo
      ? new THREE.Mesh(soberbaSleeve(lib.softBox, xOffset < 0), shirtFrontMat)
      : new THREE.Mesh(lib.softBox, shirtFabricMat);
    sleeve.scale.set(0.361, 0.398, 0.44);
    sleeve.position.y = -0.16;
    sleeve.castShadow = true;
    armGroup.add(sleeve);

    const forearm = new THREE.Mesh(lib.cylinderUnit, skinMat);
    forearm.scale.set(0.245, 0.38, 0.245);
    forearm.position.y = -0.47;
    forearm.castShadow = true;
    armGroup.add(forearm);

    const hand = new THREE.Mesh(lib.sphereLow, skinMat);
    hand.scale.set(0.255, 0.26, 0.29);
    hand.position.y = -0.66;
    armGroup.add(hand);

    return armGroup;
  };

  const leftArm = makeArm(-0.652);
  const rightArm = makeArm(0.652);
  if (rasta) for (const arm of [leftArm, rightArm]) {
    arm.position.x *= 0.735;
    arm.scale.set(0.74, 1.07, 0.8);
  }
  leftArm.rotation.z = -0.13;
  rightArm.rotation.z = 0.13;
  body.add(leftArm, rightArm);

  const neck = new THREE.Mesh(lib.cylinderUnit, skinMat);
  neck.scale.set(0.24, 0.16, 0.24);
  neck.position.set(0, 1.8, 0);
  body.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 2.095, 0);
  headGroup.scale.set(1.34, 1.2, 1.27);
  if (rasta) headGroup.scale.set(1.14, 1.18, 1.13);
  body.add(headGroup);

  const head = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.607, 0.58, 6, 0.235), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  const eyeWhite = new THREE.MeshBasicMaterial({ color: 0xfff9ea });
  const dark = new THREE.MeshBasicMaterial({ color: 0x23151e });
  const part = (mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const item = new THREE.Mesh(lib.curl, mat);
    item.scale.set(w, h, d);
    item.position.set(x, y, z);
    headGroup.add(item);
    return item;
  };
  for (const sx of [-1, 1]) {
    part(skinMat, sx * 0.3, -0.05, 0, 0.12, 0.17, 0.11);
    part(eyeWhite, sx * 0.126, 0.008, 0.271, 0.124, 0.136, 0.047);
    part(dark, sx * 0.12, 0.008, 0.292, 0.078, 0.104, 0.032);
    part(eyeWhite, sx * 0.12 - 0.012, 0.034, 0.309, 0.023, 0.028, 0.01);
    part(dark, sx * 0.135, 0.105, 0.275, 0.158, 0.047, 0.036).rotation.z = sx * 0.22;
    part(dark, sx * 0.052, -0.115, 0.29, 0.132, 0.056, 0.038).rotation.z = -sx * 0.21;
  }
  // De frente (+Z), os riscos ficam à nossa esquerda e o brinco à nossa direita.
  part(skinMat, -0.161, 0.111, 0.292, 0.013, 0.058, 0.008).rotation.z = 0.26;
  part(skinMat, -0.186, 0.116, 0.289, 0.012, 0.047, 0.008).rotation.z = 0.26;
  part(silverMat, 0.338, -0.096, 0.041, 0.044, 0.045, 0.039);
  part(skinMat, 0, -0.065, 0.293, 0.085, 0.075, 0.068);
  part(dark, 0, -0.163, 0.273, 0.095, 0.019, 0.021);
  part(dark, 0, -0.23, 0.235, 0.17, 0.134, 0.1);

  if (rasta) addRastaHair(headGroup, hairMat, lib);
  else {
    addClassicHair(headGroup, head, hairMat);
    hitMaterials.push(head.material);
  }

  if (carioca) {
    const lensMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.15 });
    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xb45309,
      emissiveIntensity: 0.35,
      metalness: 0.65,
      roughness: 0.25,
    });
    for (const sx of [-1, 1]) {
      const lens = new THREE.Mesh(lib.boxUnit, lensMat);
      lens.scale.set(0.165, 0.105, 0.045);
      lens.position.set(sx * 0.128, 0.015, 0.312);
      headGroup.add(lens);

      const temple = new THREE.Mesh(lib.boxUnit, goldTrimMat);
      temple.scale.set(0.025, 0.028, 0.34);
      temple.position.set(sx * 0.27, 0.02, 0.15);
      headGroup.add(temple);
    }
    const bridge = new THREE.Mesh(lib.boxUnit, goldTrimMat);
    bridge.scale.set(0.11, 0.026, 0.036);
    bridge.position.set(0, 0.026, 0.315);
    headGroup.add(bridge);

    const chestCrest = new THREE.Mesh(lib.dodecahedron, goldTrimMat);
    chestCrest.scale.set(0.26, 0.32, 0.1);
    chestCrest.position.set(0.22, 1.44, 0.44);
    body.add(chestCrest);
  }

  if (madrugada) {
    const headsetDarkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.35 });
    const neonCyanMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.2,
    });
    const bandGeo = new THREE.TorusGeometry(0.42, 0.042, 8, 18, Math.PI);
    const band = new THREE.Mesh(bandGeo, headsetDarkMat);
    band.position.set(0, 0.06, 0.01);
    headGroup.add(band);

    const bandGlowGeo = new THREE.TorusGeometry(0.435, 0.018, 6, 18, Math.PI);
    const bandGlow = new THREE.Mesh(bandGlowGeo, neonCyanMat);
    bandGlow.position.set(0, 0.06, 0.01);
    headGroup.add(bandGlow);

    for (const sx of [-1, 1]) {
      const cup = new THREE.Mesh(lib.cylinderUnit, headsetDarkMat);
      cup.rotation.z = Math.PI / 2;
      cup.scale.set(0.2, 0.095, 0.2);
      cup.position.set(sx * 0.37, -0.02, 0.01);
      headGroup.add(cup);

      const ledRing = new THREE.Mesh(lib.torusUnit, neonCyanMat);
      ledRing.rotation.y = Math.PI / 2;
      ledRing.scale.setScalar(0.17);
      ledRing.position.set(sx * 0.415, -0.02, 0.01);
      headGroup.add(ledRing);
    }

    const mic = new THREE.Mesh(lib.boxUnit, neonCyanMat);
    mic.scale.set(0.028, 0.028, 0.24);
    mic.position.set(-0.31, -0.11, 0.16);
    mic.rotation.y = 0.45;
    headGroup.add(mic);
  }

  // Ornamento real do Manto do Pesadelo (skin de prestígio "pesadelo_real").
  const nightmareTrim = new THREE.Group();
  const royalGoldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.45,
    metalness: 0.72,
    roughness: 0.2,
  });
  const royalCrimsonMat = new THREE.MeshBasicMaterial({
    color: 0x991b1b,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const royalRing = new THREE.Mesh(lib.ringUnit, royalCrimsonMat);
  royalRing.rotation.x = -Math.PI / 2;
  royalRing.position.y = 0.05;
  royalRing.scale.setScalar(1.06);
  nightmareTrim.add(royalRing);
  const royalCollar = new THREE.Mesh(lib.torusUnit, royalGoldMat);
  royalCollar.rotation.x = Math.PI / 2;
  royalCollar.scale.set(0.56, 0.5, 0.36);
  royalCollar.position.set(0, 1.75, 0.02);
  nightmareTrim.add(royalCollar);
  for (const sx of [-1, 1]) {
    const pauldron = new THREE.Mesh(lib.dodecahedron, royalGoldMat);
    pauldron.scale.set(0.32, 0.2, 0.34);
    pauldron.position.set(sx * 0.62, 1.67, 0);
    nightmareTrim.add(pauldron);
  }
  nightmareTrim.visible = false;
  body.add(nightmareTrim);

  return {
    root, body, leftLeg, rightLeg, leftArm, rightArm, redBullAura, nightmareTrim, hitMaterials,
    tintable: {
      shirt: [shirtFrontMat, shirtFabricMat].map(tintable),
      shorts: [shortsFrontMat, shortsSideMat].map(tintable),
      hair: hairMat,
      hairBaseColor: hairMat.color.getHex(),
    },
  };
}

/** Os recortes da própria estampa formam a colagem de cada manga. */
function soberbaSleeve(base: THREE.BufferGeometry, left: boolean) {
  const sleeve = base.clone();
  const uv = sleeve.getAttribute("uv");
  // Regiões em coordenadas normalizadas a partir do canto superior esquerdo.
  const seal = [0.738, 0, 0.22, 0.19] as const;
  const keys = [0.01, 0, 0.23, 0.18] as const;
  const stamp = [0.415, 0.842, 0.17, 0.158] as const;
  const script = [0.095, 0.5, 0.23, 0.18] as const;
  const patches = left
    ? [keys, stamp, script, keys, seal, script]
    : [seal, keys, stamp, script, stamp, keys];
  for (const group of sleeve.groups) {
    const [x, y, w, h] = patches[group.materialIndex!]!;
    for (let i = group.start; i < group.start + group.count; i++) {
      uv.setXY(i, x + uv.getX(i) * w, 1 - y - (1 - uv.getY(i)) * h);
    }
  }
  return sleeve;
}

function addRastaHair(head: THREE.Group, hair: THREE.Material, lib: SharedAssetLibrary) {
  const wool = new THREE.MeshStandardMaterial({ color: 0x202327, roughness: 0.95 });
  const hem = new THREE.MeshStandardMaterial({ color: 0x15181e });
  const colors = [0x29794a, 0xe6ad3c, 0xb43937].map(color => new THREE.MeshStandardMaterial({ color }));
  const cap = new THREE.Group();
  head.add(cap);
  cap.rotation.z = -0.06;
  cap.rotation.x = 0.045;
  cap.position.y = 0.046;
  const knit = (profile: number[][], material: THREE.Material) => {
    const geometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 36);
    const item = new THREE.Mesh(geometry, material);
    item.scale.z = 0.92;
    item.castShadow = true;
    cap.add(item);
  };
  knit([[0.31, 0.17], [0.407, 0.2], [0.41, 0.29], [0.38, 0.39], [0.32, 0.49],
    [0.22, 0.545], [0.105, 0.565], [0, 0.564]], wool);
  knit([[0.3, 0.135], [0.412, 0.135], [0.428, 0.155], [0.428, 0.248], [0.413, 0.26], [0.38, 0.26]], hem);
  colors.forEach((color, i) => {
    const y = 0.417 + i * 0.023, r = 0.369 - i * 0.014;
    knit([[r, y], [r - 0.013, y + 0.022]], color);
  });
  const knot = new THREE.Mesh(lib.curl, hem);
  knot.position.set(-0.065, 0.55, -0.04);
  knot.scale.set(0.29, 0.15, 0.24);
  cap.add(knot);

  const roots = new THREE.Mesh(lib.curl, hair);
  roots.position.set(0, 0.023, -0.135);
  roots.scale.set(0.761, 0.64, 0.49);
  head.add(roots);

  // As mechas dianteiras contornam o rosto e caem por cima da camiseta.
  for (let i = 0; i < 18; i++) {
    const a = 1.02 + i * (Math.PI * 2 - 2.04) / 17;
    const x = Math.sin(a), z = Math.cos(a);
    const front = z > -0.05;
    const tipX = front ? Math.sign(x) * (0.175 + 0.065 * Math.min(i, 17 - i)) : x * 0.44;
    const tipZ = front ? 0.335 : Math.min(-0.31, z * 0.43);
    const end = -0.88 + 0.125 * Math.cos(i * 4.35);
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x * 0.345, 0.26, z * 0.308),
      new THREE.Vector3(x * 0.398, 0.035, z * 0.373),
      new THREE.Vector3(x * 0.418, -0.23, front ? 0.28 + z * 0.135 : tipZ),
      new THREE.Vector3((tipX + x * 0.355) / 2, -0.51, tipZ + Math.sin(i * 2) * 0.04),
      new THREE.Vector3(tipX + 0.037 * Math.sin(i * 5.35), end, tipZ + 0.034 * Math.cos(i * 2.7)),
    ]);
    const radius = 0.037 + (i % 3) * 0.004;
    const lock = new THREE.Mesh(new THREE.TubeGeometry(path, 13, radius, 7), hair);
    lock.castShadow = true;
    head.add(lock);
    const tip = new THREE.Mesh(lib.sphereLow, hair);
    tip.position.copy(path.getPoint(1));
    tip.scale.setScalar(radius * 2);
    head.add(tip);
    if (i === 0 || i === 16 || i === 8) {
      const cuff = new THREE.Mesh(lib.cylinderUnit, colors[i % 3]);
      cuff.position.copy(path.getPoint(0.82));
      cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), path.getTangent(0.82));
      cuff.scale.set(radius * 2.2, 0.075, radius * 2.2);
      head.add(cuff);
    }
  }
}

function addClassicHair(
  headGroup: THREE.Group,
  head: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>,
  hairMat: THREE.MeshStandardMaterial
) {
  // O degradê acompanha a própria cabeça, sem cobrir a testa nem o brinco.
  const scalp = head.geometry.getAttribute("position");
  const colors = new THREE.BufferAttribute(new Float32Array(scalp.count * 3), 3);
  const stubble = new THREE.Color(0x211921);
  const color = new THREE.Color();
  for (let i = 0; i < scalp.count; i++) {
    const y = scalp.getY(i), z = scalp.getZ(i);
    const temple = 1 - THREE.MathUtils.smoothstep(z, 0.095, 0.17);
    const nape = THREE.MathUtils.smoothstep(-z, 0.02, 0.25);
    const fade = THREE.MathUtils.smoothstep(y + nape * 0.17, -0.036, 0.15) * temple;
    color.copy(head.material.color).lerp(stubble, Math.sqrt(fade));
    colors.setXYZ(i, color.r, color.g, color.b);
  }
  head.geometry.setAttribute("color", colors);
  head.material = head.material.clone();
  head.material.color.setHex(0xffffff);
  head.material.vertexColors = true;

  // Uma só malha para o topo crespo. O volume varia mais que a textura.
  hairMat.color.setHex(0x19161c);
  hairMat.roughness = 1;
  hairMat.vertexColors = true;
  const afro = new THREE.SphereGeometry(1, 96, 56);
  const vertices = afro.getAttribute("position");
  const shades = new THREE.BufferAttribute(new Float32Array(vertices.count * 3), 3);
  const curve = (v: number, power: number) => Math.sign(v) * Math.pow(Math.abs(v), power);
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
    const front = THREE.MathUtils.smoothstep(z, 0, 0.6);
    const trim = THREE.MathUtils.smoothstep(y, -0.92, -0.18);
    const u = curve(x, 0.77), v = curve(z, 0.77);
    const contour = 0.6 * Math.sin(u * 5 + v * 3) + 0.4 * Math.cos(v * 9 - u * 7 + y * 5);
    const fuzz = Math.sin(97 * u + 73 * y + 53 * v) * Math.cos(47 * u - 61 * v + 32 * y);
    const width = 1 + trim * (0.03 * contour + 0.016 * fuzz);
    const height = y < 0 ? 0.27 + curve(y, 0.48) * (0.21 - front * 0.145) : 0.27 + y * 0.26;
    vertices.setXYZ(i, u * 0.394 * width, height + (0.019 * contour + 0.007 * fuzz) * trim, v * 0.36 * width - 0.026);
    const shade = 0.96 + fuzz * 0.22;
    shades.setXYZ(i, shade, shade, shade);
  }
  afro.setAttribute("color", shades);
  afro.computeVertexNormals();
  const hair = new THREE.Mesh(afro, hairMat);
  hair.castShadow = true;
  headGroup.add(hair);
}

/**
 * Cria o rig de um inimigo usando materiais compartilhados (alta performance para 200+ mobs).
 */
export function createEnemyRig(
  archetype: EnemyArchetypeDefinition,
  lib: SharedAssetLibrary,
  options?: { isStageBoss?: boolean; isFinalBoss?: boolean; scaleOverride?: number; eliteMod?: EliteModifierId }
): EnemyRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const flashTargets: FlashTarget[] = [];
  const isBoss = Boolean(archetype.isBoss || options?.isStageBoss);
  const castShadow = isBoss;

  const finalScale = options?.scaleOverride ?? archetype.scale;
  const shadow = new THREE.Mesh(lib.shadowCircle, lib.shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.setScalar(archetype.radius * (finalScale / archetype.scale) * 0.95);
  shadow.position.y = 0.03;
  root.add(shadow);

  let bossAura: THREE.Mesh | undefined;
  let bossGuard: THREE.Mesh | undefined;
  let eliteHalo: THREE.Mesh | undefined;

  const leftLeg = new THREE.Mesh(lib.boxUnit, lib.boots);
  leftLeg.scale.set(0.26, 0.55, 0.36);
  leftLeg.position.set(-0.19, 0.28, 0);
  const rightLeg = leftLeg.clone();
  rightLeg.position.x = 0.19;
  const suit = new THREE.Mesh(lib.enemyBody(archetype), lib.enemyPaint);
  suit.castShadow = castShadow;
  if (archetype.id === "evostt" || archetype.id === "paraiba") {
    leftLeg.visible = rightLeg.visible = false;
  }
  body.add(leftLeg, rightLeg, suit);
  flashTargets.push({ mesh: suit, baseMaterial: lib.enemyPaint });

  if (isBoss) {
    bossAura = new THREE.Mesh(
      lib.ringUnit,
      options?.isFinalBoss ? lib.bossAuraCrimsonMat : lib.bossAuraGoldMat
    );
    bossAura.rotation.x = -Math.PI / 2;
    bossAura.position.y = 0.06;
    bossAura.scale.setScalar(options?.isFinalBoss ? 2.2 : 1.75);
    root.add(bossAura);

    bossGuard = new THREE.Mesh(lib.ringUnit, lib.bossGuardMat);
    bossGuard.rotation.x = -Math.PI / 2;
    bossGuard.position.y = 0.14;
    bossGuard.scale.setScalar(options?.isFinalBoss ? 2.65 : 2.15);
    bossGuard.visible = false;
    root.add(bossGuard);
  }

  if (options?.eliteMod && !isBoss) {
    eliteHalo = new THREE.Mesh(lib.ringUnit, lib.eliteModMats[options.eliteMod]);
    eliteHalo.rotation.x = -Math.PI / 2;
    eliteHalo.position.y = 0.08;
    eliteHalo.scale.setScalar(options.eliteMod === "escudo_aura" ? 5.5 : archetype.radius * 2.1);
    root.add(eliteHalo);
  }

  body.scale.setScalar(finalScale);

  return {
    root,
    body,
    leftLeg,
    rightLeg,
    flashTargets,
    bossAura,
    bossGuard,
    eliteHalo,
  };
}

/** Cria o mesh 3D de um pickup usando materiais compartilhados. */
export function createPickupMesh(kind: PickupKind, lib: SharedAssetLibrary): THREE.Group {
  const group = new THREE.Group();

  if (kind === "chest") {
    const chest = new THREE.Mesh(lib.softBox, lib.treasureWood);
    chest.scale.set(1.75, 1.26, 1.22);
    chest.position.y = 0.67;
    group.add(chest);
    for (const x of [-0.61, 0.61]) {
      const strap = new THREE.Mesh(lib.softBox, lib.treasureGold);
      strap.position.set(x, 0.67, 0);
      strap.scale.set(0.14, 1.31, 1.25);
      group.add(strap);
    }
    const band = new THREE.Mesh(lib.boxUnit, lib.treasureGold);
    band.scale.set(1.78, 0.12, 1.26);
    band.position.y = 0.72;
    const lock = new THREE.Mesh(lib.softBox, lib.treasureGold);
    lock.position.set(0, 0.73, 0.65);
    lock.scale.set(0.39, 0.44, 0.1);
    const beam = new THREE.Sprite(lib.lanternGlow);
    beam.position.y = 1.6;
    beam.scale.set(3.8, 5, 1);
    group.add(band, lock, beam);
    return group;
  }

  if (kind === "redbull") {
    const can = new THREE.Mesh(lib.cylinderUnit, lib.redBullCanMat);
    can.scale.set(0.42, 0.82, 0.42);
    can.position.y = 0.55;
    group.add(can);

    const top = new THREE.Mesh(lib.cylinderUnit, lib.redBullTopMat);
    top.scale.set(0.39, 0.06, 0.39);
    top.position.y = 0.97;
    group.add(top);

    const glow = new THREE.Mesh(lib.ringUnit, lib.redBullGlowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.05;
    glow.scale.setScalar(0.8);
    group.add(glow);
    return group;
  }

  if (kind === "magnet") {
    const ring = new THREE.Mesh(lib.torusUnit, lib.magnetMat);
    ring.scale.setScalar(0.75);
    ring.position.y = 0.65;
    group.add(ring);
    return group;
  }

  if (kind === "fechar_live") {
    const orb = new THREE.Mesh(lib.dodecahedron, lib.fecharLiveMat);
    orb.scale.setScalar(1.3);
    orb.position.y = 0.7;
    group.add(orb);
    return group;
  }

  const geometry = kind === "xp_big" ? lib.xpBig : kind === "xp_medium" ? lib.xpMedium : lib.xpSmall;
  const scale = kind === "xp_big" ? 1.35 : kind === "xp_medium" ? 1.05 : 0.85;
  const gem = new THREE.Mesh(geometry, lib.crystalMat);
  gem.scale.setScalar(scale);
  gem.position.y = 0.52 * scale;
  group.add(gem);
  return group;
}

/** Cria o portal brilhante de transição para a próxima cidade/fase. */
export function createStagePortalMesh(lib: SharedAssetLibrary): THREE.Group {
  const group = new THREE.Group();

  const floorRing = new THREE.Mesh(
    lib.ringUnit,
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  floorRing.rotation.x = -Math.PI / 2;
  floorRing.position.y = 0.08;
  floorRing.scale.setScalar(3.2);
  group.add(floorRing);

  const gateTorus = new THREE.Mesh(
    lib.torusUnit,
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    })
  );
  gateTorus.scale.setScalar(4.4);
  gateTorus.position.y = 2.6;
  group.add(gateTorus);

  const beam = new THREE.Mesh(
    lib.cylinderUnit,
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    })
  );
  beam.scale.set(2.4, 24, 2.4);
  beam.position.y = 12;
  group.add(beam);

  return group;
}
