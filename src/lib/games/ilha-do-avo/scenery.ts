import * as THREE from "three";
import type { BuiltMapScene } from "./maps";
import type { SharedAssetLibrary } from "./models";
import { createSquare } from "./pavement";

// Scratch reutilizáveis para evitar centenas de alocações temporárias ao montar mapas e inimigos.
const tmpMatrix = new THREE.Matrix4();
const tmpEuler = new THREE.Euler();
const tmpScale = new THREE.Vector3();
const tmpNormalMat = new THREE.Matrix3();
const tmpVec = new THREE.Vector3();
const tmpColor = new THREE.Color();

// Junta peças de cor sólida num único desenho, com uma cor por vértice.
export class PaintedMesh {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];

  part(shape: THREE.BufferGeometry, color: number, x: number, y: number, z: number,
    w: number, h: number, d: number, pitch = 0, yaw = 0, roll = 0) {
    tmpEuler.set(pitch, yaw, roll, "YXZ");
    tmpMatrix.makeRotationFromEuler(tmpEuler);
    tmpMatrix.scale(tmpScale.set(w, h, d)).setPosition(x, y, z);
    tmpNormalMat.getNormalMatrix(tmpMatrix);
    const base = this.positions.length / 3;
    tmpColor.setHex(color);
    const pos = shape.getAttribute("position");
    const normal = shape.getAttribute("normal");
    for (let i = 0; i < pos.count; i++) {
      tmpVec.fromBufferAttribute(pos, i).applyMatrix4(tmpMatrix);
      this.positions.push(tmpVec.x, tmpVec.y, tmpVec.z);
      tmpVec.fromBufferAttribute(normal, i).applyNormalMatrix(tmpNormalMat);
      this.normals.push(tmpVec.x, tmpVec.y, tmpVec.z);
      this.colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
    for (let i = 0; i < (shape.index?.count ?? pos.count); i++) {
      this.indices.push(base + (shape.index ? shape.index.getX(i) : i));
    }
  }

  bake() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geo.setIndex(this.indices);
    return geo;
  }
}

const tau = Math.PI * 2;

function palm(lib: SharedAssetLibrary) {
  const p = new PaintedMesh();
  for (let j = 0; j < 11; j++) {
    const w = 0.76 - j * 0.032;
    p.part(lib.cylinderUnit, j % 2 ? 0x98523a : 0xb86f41, j * j * 0.006, j * 0.47 + 0.2, 0, w, 0.51, w, 0, 0, -0.025 * j);
  }
  for (let i = 0; i < 11; i++) {
    const a = 2.4 * i;
    const high = i > 6;
    const shade = high ? 0x82c638 : i % 2 ? 0x26964d : 0x117853;
    for (let j = 0; j < 6; j++) {
      const r = (j + 0.5) * (high ? 0.36 : 0.53);
      const y = 5 + (high ? 1.55 : 0.93) * r - 0.415 * r * r;
      const pitch = Math.atan(0.83 * r - (high ? 1.55 : 0.93));
      const w = 0.32 + 0.98 * Math.sin((j + 0.3) * Math.PI / 6);
      p.part(lib.dodecahedron, shade, 0.6 + Math.sin(a) * r, y, Math.cos(a) * r,
        w, 0.35, (high ? 0.99 : 1.26) / Math.cos(pitch), pitch, a, -0.22);
    }
    if (i < 3) p.part(lib.sphereLow, 0x87472d, 0.65 + Math.sin(a) * 0.38, 4.56, Math.cos(a) * 0.42, 0.57, 0.74, 0.57);
  }
  return p.bake();
}

function planter(lib: SharedAssetLibrary, flower: number) {
  const p = new PaintedMesh();
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4;
    const r = 0.34 + (i % 3) * 0.27;
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r;
    p.part(lib.dodecahedron, [0x136153, 0x288649, 0x81b83e][i % 3]!, x, 0.43, z,
      0.83, 0.52, 1.86, -0.5 - i % 2 * 0.5, a, 0.22);
    if (i % 3 === 0) {
      for (let j = 0; j < 5; j++) {
        p.part(lib.dodecahedron, flower, x + 0.21 * Math.cos(j * tau / 5), 0.96, z + 0.21 * Math.sin(j * tau / 5),
          0.46, 0.33, 0.5);
      }
      p.part(lib.dodecahedron, 0xffce37, x, 1.04, z, 0.38, 0.38, 0.38);
    }
  }
  return p.bake();
}

function lamp(lib: SharedAssetLibrary) {
  const p = new PaintedMesh();
  p.part(lib.cylinderUnit, 0x263649, 0, 1.65, 0, 0.16, 3.3, 0.16);
  p.part(lib.cylinderUnit, 0x334050, 0, 0.4, 0, 0.5, 0.8, 0.5);
  for (const y of [0.82, 2.85, 3.57]) p.part(lib.cylinderUnit, 0xc18847, 0, y, 0, 0.54, 0.12, 0.54);
  p.part(lib.cylinderUnit, 0xffdf84, 0, 3.23, 0, 0.46, 0.65, 0.46);
  p.part(lib.coneUnit, 0x243754, 0, 3.79, 0, 0.99, 0.42, 0.99);
  return p.bake();
}

function parasol(lib: SharedAssetLibrary) {
  const p = new PaintedMesh();
  p.part(lib.cylinderUnit, 0xfaf1cd, 0, 1.55, 0, 0.16, 3.1, 0.16);
  for (let i = 0; i < 10; i++) {
    const a = i * tau / 10;
    p.part(lib.dodecahedron, i % 2 ? 0xeb5039 : 0xfff3d5, Math.sin(a), 3, Math.cos(a), 1.61, 0.52, 3.22, 0.32, a);
  }
  return p.bake();
}

// Recorta somente a parte alta do cenário que ficaria entre a câmera e o herói.
// A posição de câmera no menu fica abaixo do limiar, mantendo a vista panorâmica.
// Pisos planos (max.y <= 1.45) são ignorados para preservar Early-Z em GPUs mobile.
export function keepArenaVisible(group: THREE.Group) {
  group.updateMatrixWorld(true);
  const bounds = new THREE.Box3();
  const materials = new Set<THREE.Material>();
  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    bounds.setFromObject(obj);
    if (bounds.max.y <= 1.45) return;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of list) materials.add(mat);
  });
  for (const mat of materials) {
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = "varying vec3 vArena;\n" + shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vArena = vec3(mvPosition.xy, (modelMatrix * vec4(transformed, 1.)).y);`
      );
      shader.fragmentShader = "varying vec3 vArena;\n" + shader.fragmentShader.replace(
        "void main() {",
        `void main() {
          if (cameraPosition.y > 14. && vArena.z > 1.45 && vArena.y < vArena.z * viewMatrix[1][1]) {
            float mask = smoothstep(2.6, 4.6, length(vArena.xy));
            float stipple = (mod(floor(gl_FragCoord.x) + 2. * floor(gl_FragCoord.y), 4.) + .5) * .25;
            if (mask < stipple) discard;
          }`
      );
    };
  }
}

export function dressSquare(scene: BuiltMapScene, lib: SharedAssetLibrary) {
  const { group, disposables, obstacles, mapId } = scene;
  const tex = createSquare(mapId);
  const plane = new THREE.PlaneGeometry(mapId === "rio_de_janeiro" ? 240 : 48, 48);
  const pavement = new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false });
  const ground = new THREE.Mesh(plane, pavement);
  ground.renderOrder = -2;
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.015;
  ground.receiveShadow = true;
  group.add(ground);
  disposables.push(tex, plane, pavement);

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const island = mapId === "ilha_avo_romeno";
  const rio = mapId === "rio_de_janeiro";
  const trees = island || rio || mapId === "sao_luis" ? palm(lib) : null;
  const umbrellas = rio ? parasol(lib) : null;
  const light = lamp(lib);
  const bush = planter(lib, mapId === "curitiba" ? 0xa292ff : island ? 0xff593f : 0xf4598b);
  disposables.push(mat, bush, light);
  if (trees) disposables.push(trees);
  if (umbrellas) disposables.push(umbrellas);

  function place(geo: THREE.BufferGeometry, x: number, z: number, scale = 1, radius = 0) {
    const item = new THREE.Mesh(geo, mat);
    item.position.set(x, 0, z);
    item.scale.setScalar(scale);
    item.rotation.y = x + 3 * z;
    item.castShadow = true;
    item.receiveShadow = true;
    group.add(item);
    if (radius) obstacles.push({ x, z, radius });
    return item;
  }
  for (const sign of [-1, 1]) {
    if (umbrellas) place(umbrellas, sign * 9, 11.6, 1, 0.45);
    for (const side of [-1, 1]) {
      const x = (island ? 10.3 : rio ? 12 : 11.25) * sign;
      const z = (island ? 7.4 : rio ? 9.3 : 6.8) * side;
      if (trees && (!rio || side < 0)) place(trees, x, z, sign * side > 0 ? 0.91 : 1.08, 0.53);
      if (!rio || side < 0) {
        place(bush, x, z, 1.04);
        place(bush, x + 1.45 * sign, z - side * 0.72, 0.73);
        place(bush, x - 1.55 * sign, z + side * 0.43, 0.61);
      }
      if (!island || side < 0) {
        const post = place(light, (island ? 6.4 : 7.4) * sign, (island ? 5.6 : 8.5) * side, 1, 0.28);
        const glow = new THREE.Sprite(lib.lanternGlow);
        glow.position.y = 3.21;
        glow.scale.setScalar(3);
        post.add(glow);
      }
    }
  }
  // A mesma palmeira e o mesmo material servem também à costa e aos arredores.
  if (trees) {
    for (const child of group.children) {
      if (child.name !== "palm") continue;
      const crown = new THREE.Mesh(trees, mat);
      crown.castShadow = true;
      child.add(crown);
    }
  }
}
