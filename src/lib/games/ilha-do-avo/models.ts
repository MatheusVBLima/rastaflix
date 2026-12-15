import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { PaintedMesh } from "./scenery";
import type { EnemyArchetypeDefinition, EnemyArchetypeId, PickupKind } from "./types";

export interface ObstacleCollider {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export interface PlayerRig {
  readonly root: THREE.Group;
  readonly body: THREE.Group;
  readonly leftLeg: THREE.Group;
  readonly rightLeg: THREE.Group;
  readonly leftArm: THREE.Group;
  readonly rightArm: THREE.Group;
  readonly redBullAura: THREE.Mesh;
  readonly hitMaterials: THREE.MeshStandardMaterial[];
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
  readonly shortsFrontTexture: THREE.Texture;
  readonly shortsSideTexture: THREE.Texture;
  readonly shortsBumpTexture: THREE.Texture;
  readonly sneakerTexture: THREE.Texture;

  // Materiais compartilhados (nunca descartados por entidade individual!)
  readonly sharedMaterials = new Set<THREE.Material>();
  readonly shadowMat: THREE.MeshBasicMaterial;
  readonly hitFlashMat: THREE.MeshLambertMaterial;
  readonly enemyPaint = this.trackMat(new THREE.MeshLambertMaterial({ vertexColors: true }));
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
    this.sneakerTexture = loadColorTex("/textures/ovelhera/sneaker.webp");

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
      geo === this.softBox || geo === this.curl ||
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
    this.shortsFrontTexture.dispose();
    this.shortsSideTexture.dispose();
    this.shortsBumpTexture.dispose();
    this.sneakerTexture.dispose();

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

/** Textura da latinha de Red Bull azul e prata. */
function createRedBullCanTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = "#1d4ed8";
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillRect(64, 64, 64, 64);

  ctx.fillStyle = "#e2e8f0";
  ctx.fillRect(64, 0, 64, 64);
  ctx.fillRect(0, 64, 64, 64);

  ctx.fillStyle = "#facc15";
  ctx.beginPath();
  ctx.arc(64, 64, 18, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#dc2626";
  ctx.fillRect(46, 59, 36, 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Cria o boneco 3D do Ovelhera:
 * - Rosto/cabelo afro volumoso + cavanhaque + argolinhas (baseado no hero.png)
 * - Roupa fotorrealista extraída da foto oficial: camiseta amarela do Bob Marley,
 *   shorts vermelho Jordan com losango lateral e tênis chunky preto.
 */
export function createOvelheraRig(lib: SharedAssetLibrary): PlayerRig {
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
  const shoeUpperMat = new THREE.MeshStandardMaterial({
    map: lib.sneakerTexture,
    bumpMap: lib.sneakerTexture,
    bumpScale: 0.025,
    roughness: 0.72,
    metalness: 0.08,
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

    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(0, -0.66, 0.05);
    legGroup.add(shoeGroup);

    const sole = new THREE.Mesh(lib.softBox, shoeSoleMat);
    sole.scale.set(0.31, 0.09, 0.47);
    sole.position.set(0, -0.04, 0.02);
    sole.castShadow = true;
    shoeGroup.add(sole);

    const upper = new THREE.Mesh(lib.softBox, shoeUpperMat);
    upper.scale.set(0.27, 0.14, 0.36);
    upper.position.set(0, 0.05, -0.02);
    upper.castShadow = true;
    shoeGroup.add(upper);

    const toeBox = new THREE.Mesh(lib.sphereLow, shoeUpperMat);
    toeBox.scale.set(0.27, 0.13, 0.22);
    toeBox.position.set(0, 0.03, 0.16);
    toeBox.castShadow = true;
    shoeGroup.add(toeBox);

    const tongue = new THREE.Mesh(lib.softBox, shoeUpperMat);
    tongue.scale.set(0.18, 0.12, 0.08);
    tongue.position.set(0, 0.12, 0.07);
    tongue.rotation.x = -0.35;
    shoeGroup.add(tongue);

    return legGroup;
  };

  const leftLeg = makeLeg(-0.25, false);
  const rightLeg = makeLeg(0.25, true);
  body.add(leftLeg, rightLeg);

  const pelvis = new THREE.Mesh(lib.softBox, shortsFrontMat);
  pelvis.scale.set(1.01, 0.27, 0.58);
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
  const shirt = new RoundedBoxGeometry(1.08, 0.96, 0.72, 6, 0.23);
  const vertices = shirt.getAttribute("position");
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i);
    const y = vertices.getY(i);
    const z = vertices.getZ(i);
    const belly = Math.max(0, 1 - ((y + 0.13) / 0.54) ** 2);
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

    const sleeve = new THREE.Mesh(lib.softBox, shirtFabricMat);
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
    const earring = new THREE.Mesh(lib.torusUnit, silverMat);
    earring.scale.setScalar(0.119);
    earring.rotation.y = sx * 0.68;
    earring.position.set(sx * 0.325, -0.14, 0.04);
    headGroup.add(earring);
  }
  part(skinMat, 0, -0.065, 0.293, 0.085, 0.075, 0.068);
  part(dark, 0, -0.163, 0.273, 0.095, 0.019, 0.021);
  part(dark, 0, -0.23, 0.235, 0.17, 0.134, 0.1);

  // Silhueta única do afro. Ondulação suave nas bordas e testa livre.
  const afro = new THREE.SphereGeometry(1, 48, 32);
  const locks = afro.getAttribute("position");
  for (let i = 0; i < locks.count; i++) {
    const x = locks.getX(i);
    const y = locks.getY(i);
    const z = locks.getZ(i);
    const ripple = 1 + 0.027 * Math.sin(8 * x + 5 * z) * Math.cos(8 * y - 3 * z)
      + 0.011 * Math.sin(x * 22 + y * 18 + z * 10);
    const line = y < 0 ? -Math.pow(-y, 0.64) : y;
    locks.setXYZ(i, x * 0.503 * ripple, 0.32 + line * 0.35 * ripple + z * 0.145, z * 0.44 * ripple - 0.064);
  }
  afro.computeVertexNormals();
  const hair = new THREE.Mesh(afro, hairMat);
  hair.castShadow = true;
  headGroup.add(hair);

  return {
    root,
    body,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    redBullAura,
    hitMaterials,
  };
}

// Silhuetas provisórias da lore. Cada arquétipo compartilha a malha do traje.
function buildEnemyBody(def: EnemyArchetypeDefinition, lib: SharedAssetLibrary) {
  const p = new PaintedMesh();
  const { primaryColor: main, secondaryColor: trim, accentColor: accent } = def;
  const box = lib.boxUnit;
  const round = lib.dodecahedron;
  const ink = 0x211933;
  if (def.id === "morango") {
    p.part(lib.coneUnit, main, 0, 1.01, 0, 1.6, 1.44, 1.6);
    p.part(lib.sphereLow, 0x572035, 0, 1.68, -0.2, 1.06, 1.25, 0.82);
    p.part(lib.sphereLow, 0xf0a175, 0, 1.72, 0.09, 0.8, 0.84, 0.75);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const r = i % 2 === 0 ? 0.6 : 0.46;
      p.part(round, accent, Math.cos(a) * r, i % 2 ? 0.86 : 0.61, Math.sin(a) * r, 0.14, 0.23, 0.14);
      p.part(round, trim, Math.cos(a) * 0.33, 2.14, Math.sin(a) * 0.33, 0.42, 0.32, 0.86, -0.34, Math.PI / 2 - a);
    }
    for (const side of [-1, 1]) p.part(round, ink, side * 0.15, 1.74, 0.435, 0.12, 0.23, 0.1);
    p.part(round, main, 0, 2.35, 0, 0.58, 0.62, 0.58);
  } else {
    const heavy = def.id === "evangelion";
    const runner = def.id === "evostt";
    const football = def.id === "lucas_podolski";
    p.part(round, main, 0, 0.91, 0, heavy ? 1.67 : 1.32, 1.58, 1.12);
    p.part(lib.cylinderUnit, trim, 0, 0.55, 0, 0.8, 0.18, 0.71);
    for (const side of [-1, 1]) {
      p.part(round, main, side * 0.52, 1.06, 0, 0.68, 0.79, 0.68);
      p.part(round, football ? 0xe9ac79 : trim, side * 0.57, 0.78, 0.18, 0.57, 0.67, 0.64);
      if (heavy) p.part(box, trim, side * 0.62, 1.52, -0.16, 0.27, 0.92, 0.38, -0.32, 0, -side * 0.17);
    }
    if (football) {
      p.part(lib.sphereLow, 0xf4bd93, 0, 1.63, 0, 0.85, 0.85, 0.84);
      p.part(round, 0xbb692b, 0, 1.92, -0.05, 1.22, 0.76, 1.22);
      p.part(box, accent, 0, 1.01, 0, 0.92, 0.15, 0.78);
      for (const side of [-1, 1]) p.part(box, ink, side * 0.14, 1.65, 0.396, 0.074, 0.143, 0.06);
    } else {
      p.part(round, heavy ? main : trim, 0, 1.62, 0, 1.29, 1.27, 1.27);
      p.part(box, ink, 0, 1.65, 0.32, 0.78, 0.34, 0.23);
      p.part(box, accent, 0, 1.67, 0.45, 0.62, 0.135, 0.06);
      p.part(round, accent, 0, 1.04, 0.37, 0.41, 0.49, 0.31);
      if (runner) {
        p.part(lib.cylinderUnit, main, 0, 1.87, 0, 0.86, 0.16, 0.87);
        p.part(box, main, 0.26, 1.76, -0.55, 0.18, 0.1, 0.68, -0.28, -0.51);
      } else if (!heavy) {
        p.part(lib.coneUnit, main, 0, 2.1, -0.06, 1.14, 0.82, 1.16, -0.28);
      }
    }
  }
  return p.bake();
}

/**
 * Cria o rig de um inimigo usando materiais compartilhados (alta performance para 200+ mobs).
 */
export function createEnemyRig(
  archetype: EnemyArchetypeDefinition,
  lib: SharedAssetLibrary,
  options?: { isStageBoss?: boolean; isFinalBoss?: boolean; scaleOverride?: number }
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

  const leftLeg = new THREE.Mesh(lib.boxUnit, lib.boots);
  leftLeg.scale.set(0.26, 0.55, 0.36);
  leftLeg.position.set(-0.19, 0.28, 0);
  const rightLeg = leftLeg.clone();
  rightLeg.position.x = 0.19;
  const suit = new THREE.Mesh(lib.enemyBody(archetype), lib.enemyPaint);
  suit.castShadow = castShadow;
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
  }

  body.scale.setScalar(finalScale);

  return {
    root,
    body,
    leftLeg,
    rightLeg,
    flashTargets,
    bossAura,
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
