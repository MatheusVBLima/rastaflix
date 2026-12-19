import * as THREE from "three";
import { createSeededRandom } from "./rng";
import type { CombatSnapshot } from "./types";

type Cloud = CombatSnapshot["clouds"][number];
type Strike = CombatSnapshot["meteors"][number];
const tau = Math.PI * 2;
const rng = createSeededRandom(871);
const flecks = Array.from({ length: 84 }, () => ({
  angle: rng.next() * tau, spread: Math.sqrt(rng.next()), speed: rng.range(15, 23),
  size: rng.range(0.085, 0.17), arrival: rng.range(-0.22, 0.14),
  color: rng.pick([0xffb113, 0xff6524, 0xffda3c, 0xe93e13, 0xb4300a, 0xffe6a2, 0x609223]),
}));

// Ruído em várias escalas, curvado em torno do centro. Gerado uma vez,
// para a névoa ter filamentos finos sem calcular ruído a cada fragmento.
function vaporTexture() {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  const random = createSeededRandom(417);
  const grid = Float32Array.from({ length: 64 * 64 }, random.next);
  const noise = (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const a = THREE.MathUtils.smoothstep(x - ix, 0, 1);
    const b = THREE.MathUtils.smoothstep(y - iy, 0, 1);
    const i = (ix + iy * 64) & 4095;
    return (grid[i]! * (1 - a) + grid[(i + 1) & 4095]! * a) * (1 - b)
      + (grid[(i + 64) & 4095]! * (1 - a) + grid[(i + 65) & 4095]! * a) * b;
  };
  for (let i = 0; i < size * size; i++) {
    const x = (i % size) / size - 0.5, y = Math.floor(i / size) / size - 0.5;
    const r = Math.hypot(x, y);
    const a = Math.atan2(y, x) + r * 3.5;
    const u = r * Math.cos(a) * 5 + noise(x * 8, y * 8);
    const v = r * Math.sin(a) * 5 + noise(y * 6, x * 6);
    const density = noise(u, v) * 0.54 + noise(2*u, 2*v) * 0.27 + noise(5*u, 5*v) * 0.13 + noise(11*u, 11*v) * 0.06;
    const alpha = THREE.MathUtils.smoothstep(density, 0.28, 0.75) * (1 - THREE.MathUtils.smoothstep(r, 0.12, 0.49));
    const light = 90 + 165 * density;
    pixels.set([light, light, light, 255 * alpha], i * 4);
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function footprint() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const c = canvas.getContext("2d")!;
  const halo = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  halo.addColorStop(0, "#ffffff30");
  halo.addColorStop(0.72, "#ffffff12");
  halo.addColorStop(0.95, "#ffffff70");
  halo.addColorStop(1, "#ffffff00");
  c.fillStyle = halo;
  c.fillRect(0, 0, 256, 256);
  c.strokeStyle = "#ffffffce";
  c.lineWidth = 2;
  c.setLineDash([26, 8, 4, 8]);
  c.beginPath();
  c.arc(128, 128, 124, 0, tau);
  c.stroke();
  return new THREE.CanvasTexture(canvas);
}

// Três lotes compartilhados pela partida. Só as zonas de combate são salvas.
// As posições visuais são reconstruídas a partir do tempo de cada efeito.
export class AreaEffects {
  private readonly mistMap = vaporTexture();
  private readonly groundMap = footprint();
  private readonly mist = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({
    map: this.mistMap, transparent: true, opacity: 0.5, depthWrite: false,
  }), 240);
  private readonly areas = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({
    map: this.groundMap, transparent: true, depthWrite: false,
  }), 36);
  private readonly grains = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.5), new THREE.MeshBasicMaterial(), 84 * 24);
  private readonly batches = [this.mist, this.areas, this.grains];
  private readonly pose = new THREE.Object3D();
  private readonly tint = new THREE.Color();
  private readonly splashes: { strike: Strike; time: number }[] = [];

  constructor(scene: THREE.Scene) {
    this.areas.renderOrder = -1;
    for (const mesh of this.batches) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      scene.add(mesh);
    }
  }

  private place(mesh: THREE.InstancedMesh, color: number, x: number, y: number, z: number,
    w: number, h: number, d: number, pitch: number, roll: number) {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    this.pose.position.set(x, y, z);
    this.pose.scale.set(w, h, d);
    this.pose.rotation.set(pitch, 0, roll);
    this.pose.updateMatrix();
    mesh.setMatrixAt(mesh.count, this.pose.matrix);
    mesh.setColorAt(mesh.count++, this.tint.setHex(color));
  }

  private smoke(zone: Cloud, low: boolean, calm: boolean) {
    const { x, z, radius: r, life } = zone;
    const age = zone.maxLife - life;
    const fade = Math.min(1, life / 0.65, 0.52 + age * 2);
    this.place(this.areas, 0x5afe92, x, 0.065, z, 2*r, 2*r, 1, -Math.PI/2, age * 0.06);
    const count = low ? 13 : 22;
    for (let i = 0; i < count; i++) {
      const t = age * (calm ? 0.24 : 0.52);
      const rise = (i * 0.618 + t * 0.7) % 1;
      const a = 2.4 * i + t * 0.48 + Math.sin(i + t) * 0.18;
      const offset = r * (0.24 + 0.5 * ((i * 7 % 17) / 17) + 0.08 * rise);
      const size = r * (0.85 + rise * 0.65) * fade * Math.sin(Math.PI * rise) ** 0.45;
      const color = rise < 0.35 ? 0x128553 : rise < 0.64 ? 0x6bf19a : 0xe5ffd7;
      this.place(this.mist, color, x + Math.sin(a)*offset, 0.24 + rise * 2.4, z + Math.cos(a)*offset,
        size, size * 0.86, 1, -0.94, i + (i % 2 ? t : -t));
    }
  }

  impact(strike: Strike, time: number) {
    this.splashes.push({ strike, time });
  }

  private rain(strike: Strike, time: number, low: boolean) {
    const { radius: r, x, z } = strike;
    const turn = x * 0.73 + z * 0.21;
    if (time < 0) this.place(this.areas, 0xffad22, x, 0.07, z, r*2, r*2, 1, -Math.PI/2, turn);
    const count = low ? 42 : flecks.length;
    for (let i = 0; i < count; i++) {
      const f = flecks[i]!;
      const t = time - f.arrival;
      if (t < -0.52 || t > 0.98) continue;
      const fall = Math.max(0, -t);
      const bounce = Math.max(0, t);
      const angle = turn + f.angle;
      const dist = r * f.spread * (0.76 + Math.min(0.24, bounce * 0.88));
      const height = fall * (f.speed - 9.8 * fall) + Math.max(0, bounce * (f.speed * 0.22 - 15 * bounce));
      const size = f.size * Math.min(1, (0.98 - t) * 3.8);
      const length = t < 0 ? size * (i % 3 ? 7 : 2) : size * 1.7;
      this.place(this.grains, f.color, x + Math.cos(angle)*dist - fall*2.6, 0.09 + height, z + Math.sin(angle)*dist,
        size, length, size, t < 0 ? -0.12 : Math.PI/2, t < 0 ? 0.16 : angle + bounce*7);
    }
    // Poeira de páprica na queda, depois ela se espalha e assenta.
    if (time > -0.36 && time < 0.9) {
      const size = r * (time < 0 ? 1 + time * 2.7 : 1 - time / 0.9);
      for (let i = 0; i < (low ? 3 : 6); i++) {
        const a = i * 2.4 + turn, d = r * (0.31 + Math.max(0, time) * 0.66);
        this.place(this.mist, i % 2 ? 0xff6012 : 0xffbb29, x + Math.sin(a)*d, 0.15 + Math.max(0, -time * 10), z + Math.cos(a)*d,
          size, size, 1, -0.94, a);
      }
    }
  }

  sync(zones: Cloud[], strikes: Strike[], time: number, low: boolean, calm: boolean) {
    this.mist.material.opacity = zones.length <= 2 ? 0.69 : 0.5;
    for (const mesh of this.batches) mesh.count = 0;
    for (const cloud of zones) this.smoke(cloud, low, calm);
    for (const strike of strikes) this.rain(strike, strike.elapsed - strike.delay, low);
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const hit = this.splashes[i]!;
      const age = time - hit.time;
      if (age > 1.12) this.splashes.splice(i, 1);
      else this.rain(hit.strike, age, low);
    }
    for (const mesh of this.batches) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      for (const attribute of [mesh.instanceMatrix, mesh.instanceColor]) {
        if (!attribute) continue;
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, mesh.count * attribute.itemSize);
        attribute.needsUpdate = true;
      }
    }
  }

  clear() {
    this.splashes.length = 0;
    for (const mesh of this.batches) mesh.visible = false;
  }

  dispose() {
    for (const mesh of this.batches) {
      mesh.removeFromParent();
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.mistMap.dispose();
    this.groundMap.dispose();
  }
}
