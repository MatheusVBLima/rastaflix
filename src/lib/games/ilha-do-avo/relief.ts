import * as THREE from "three";
import type { BuiltMapScene } from "./maps";
import type { SharedAssetLibrary } from "./models";
import { surface } from "./pavement";
import { createSeededRandom } from "./rng";
import { PaintedMesh } from "./scenery";

type Relief = "serra" | "pedra" | "corcovado" | "urca" | "pao";
const tau = Math.PI * 2;

// Raio unitário na base, platô no topo. A mesma silhueta serve à colisão
// circular existente, sem mudar o caminho dos inimigos nem a seed do mapa.
function sculpt(kind: Relief, seed: number, lib: SharedAssetLibrary) {
  const rng = createSeededRandom(seed);
  const forest = kind === "serra" || kind === "urca";
  const mineiro = kind === "serra" || kind === "pedra";
  const sides = 36, bands = 10;
  const geo = new THREE.CylinderGeometry(1, 1, 1, sides, bands, true);
  const pos = geo.getAttribute("position");
  const colors = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  const vegetation = new PaintedMesh();
  const phase = rng.range(0, tau);
  const stone = new THREE.Color(mineiro ? 0xb68668 : 0x9a91a0);
  const moss = new THREE.Color(mineiro ? 0x96b649 : 0x53aa63);
  const leaves = mineiro ? [0x4f812d, 0x76a639, 0x97b946, 0x568e38] : [0x157454, 0x288a4c, 0x4fab51, 0x80bb47];
  const color = new THREE.Color();

  for (let j = 0; j <= bands; j++) {
    const t = 1 - j / bands;
    for (let i = 0; i <= sides; i++) {
      const a = (i % sides) * tau / sides;
      const ridge = Math.sin(5 * a + phase + t) * 0.06 + Math.cos(11 * a - t * 2) * 0.035;
      const profile = forest ? (1 - t ** 1.6) ** 0.52 : (1 - t ** 2.4) ** 0.52;
      const radius = profile * (1 + ridge * Math.min(1, 4 * t) - (forest ? 0.31 : 0.2) * t);
      const h = t + Math.sin(t * Math.PI) * (ridge + Math.sin(3 * a + phase) * 0.035);
      const x = Math.sin(a) * radius, z = Math.cos(a) * radius;
      const index = j * (sides + 1) + i;
      pos.setXYZ(index, x, h * 1.04 - 0.04, z);
      const growth = (forest ? 0.67 : kind === "corcovado" ? 0.38 : 0.2) +
        0.17 * Math.sin(4 * a + phase) + ridge - t + (t > 0.81 && kind !== "pao" ? 0.92 : 0);
      color.copy(stone).lerp(moss, THREE.MathUtils.smoothstep(growth, -0.15, 0.12));
      color.multiplyScalar((0.55 + 0.65 * Math.sqrt(t)) * (1 + ridge * 2));
      colors.setXYZ(index, color.r, color.g, color.b);

      // Touceiras nas fendas, pedras soltas e copas com sombra sob as folhas.
      if (i === sides || j === 0 || j === bands) continue;
      if (j === bands - 1 && rng.chance(0.55)) {
        vegetation.part(lib.dodecahedron, mineiro ? 0x946751 : 0x706572, x, 0.015, z,
          rng.range(0.13, 0.26), rng.range(0.13, 0.3), 0.16, 0.3, a);
      }
      if (growth < 0 || !rng.chance(j === bands - 1 ? 0.65 : 0.26)) continue;
      const s = rng.range(0.11, 0.26);
      const y = h * 1.04 - 0.04;
      vegetation.part(lib.octahedron, mineiro ? 0x365b2d : 0x155542, x, y, z, s * 1.3, s, s * 1.3, a);
      vegetation.part(lib.dodecahedron, rng.pick(leaves), x, y + s * 0.19, z, s, s * 0.84, s, 0, a);
      if (mineiro && rng.chance(0.1)) {
        vegetation.part(lib.dodecahedron, rng.pick([0xffbd24, 0xffdf56, 0xef77a6]), x, y + s * 0.42, z, s * 0.72, s * 0.48, s * 0.72);
      }
    }
  }
  geo.setAttribute("color", colors);
  geo.computeVertexNormals();
  return { rock: geo, foliage: vegetation.bake() };
}

export function mountainBuilder(lib: SharedAssetLibrary, disposables: BuiltMapScene["disposables"]) {
  const texture = new THREE.CanvasTexture(surface("granite"));
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.x = 5;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const cliff = new THREE.MeshLambertMaterial({ map: texture, vertexColors: true, flatShading: true });
  const canopy = new THREE.MeshLambertMaterial({ vertexColors: true });
  disposables.push(texture, cliff, canopy);
  const shapes = new Map<string, ReturnType<typeof sculpt>>();

  return (kind: Relief, x: number, z: number, radius: number, height: number, variant = 0) => {
    const key = kind + variant;
    let shape = shapes.get(key);
    if (!shape) {
      shape = sculpt(kind, 8726 + variant, lib);
      shapes.set(key, shape);
      disposables.push(shape.rock, shape.foliage);
    }
    const mountain = new THREE.Group();
    mountain.name = kind;
    mountain.position.set(x, 0, z);
    mountain.rotation.y = x * 0.31 + z * 0.16;
    mountain.scale.set(radius, height, radius);
    const rock = new THREE.Mesh(shape.rock, cliff);
    rock.receiveShadow = true;
    mountain.add(rock, new THREE.Mesh(shape.foliage, canopy));
    return mountain;
  };
}
