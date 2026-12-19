import * as THREE from "three";
import { createSeededRandom } from "./rng";
import type { MapId } from "./types";

type Paint = CanvasRenderingContext2D;
type SurfaceKind = "grass" | "sand" | "stone" | "basalt" | "blue" | "park" | "granite" | "asphalt";
const tau = Math.PI * 2;
const surfaceCache = new Map<SurfaceKind, HTMLCanvasElement>();

function disk(c: Paint, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
}

function border(c: Paint, r: number, width: number, color: string) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.arc(0, 0, r, 0, tau);
  c.stroke();
}

// Texturas repetíveis em cache. A mesma trama é usada na praça e nos bairros mais distantes.
export function surface(kind: SurfaceKind) {
  const cached = surfaceCache.get(kind);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const c = canvas.getContext("2d")!;
  const rng = createSeededRandom(8417);
  const lawn = kind === "grass" || kind === "park";
  const sand = kind === "sand";
  if (kind === "granite" || kind === "asphalt") {
    const rock = kind === "granite";
    c.fillStyle = rock ? "#e9e4db" : "#48515e";
    c.fillRect(0, 0, 512, 512);
    // Veios compridos de granito e manchas de desgaste no asfalto.
    for (let i = 0; i < 280; i++) {
      const x = rng.range(0, 512), y = rng.range(0, 512);
      const width = rng.range(2, 44), height = rock ? rng.range(28, 205) : rng.range(5, 30);
      c.fillStyle = i % 3 ? "#27314c12" : "#ffe6b71a";
      for (const dx of [0, x < 256 ? 512 : -512]) {
        for (const dy of [0, y < 256 ? 512 : -512]) {
          c.save();
          c.translate(x + dx, y + dy);
          c.rotate(rock ? -0.16 : 0);
          c.beginPath();
          c.moveTo(0, -height);
          c.lineTo(width, -height * 0.25);
          c.lineTo(width * 0.4, height);
          c.lineTo(-width * 0.2, height * 0.44);
          c.fill();
          c.restore();
        }
      }
    }
    for (let i = 0; i < 8500; i++) {
      c.fillStyle = i % 2 ? "#1421401c" : rock ? "#fff2ca29" : "#cde4ff12";
      c.fillRect(rng.next() * 512, rng.next() * 512, rng.range(1, 3), rng.range(1, 4));
    }
  } else if (lawn || sand) {
    c.fillStyle = sand ? "#e6b976" : kind === "park" ? "#44946e" : "#57aa61";
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 86; i++) {
      const x = rng.range(0, 512);
      const y = rng.range(0, 512);
      const r = rng.range(16, 105);
      const tone = i % 2 ? "#073d55" : "#ffe977";
      for (const dx of [0, x < 256 ? 512 : -512]) {
        for (const dy of [0, y < 256 ? 512 : -512]) {
          const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
          g.addColorStop(0, tone + (sand ? "16" : "2d"));
          g.addColorStop(1, tone + "00");
          c.fillStyle = g;
          c.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
        }
      }
    }
    for (let i = 0; i < 280; i++) {
      const x = rng.range(4, 508);
      const y = rng.range(4, 508);
      if (sand) {
        disk(c, x, y, rng.range(0.6, 2.6), i % 3 ? "#844e362b" : "#fffabc99");
        continue;
      }
      c.fillStyle = i % 2 ? "#143f493d" : "#d4f77f5c";
      c.beginPath();
      c.moveTo(x, y);
      for (let j = -1; j <= 1; j++) {
        c.lineTo(x + 5 * j, y - rng.range(3, 9));
        c.lineTo(x + 2 * j + 2, y);
      }
      c.fill();
      if (i % 23 === 0) {
        for (let p = 0; p < 4; p++) disk(c, x + 3 * Math.cos(p * tau / 4), y + 3 * Math.sin(p * tau / 4), 2, "#fff7c9");
        disk(c, x, y, 2, "#ffa62b");
      }
    }
  } else {
    const blue = kind === "blue";
    const dark = kind === "basalt";
    const w = blue ? 64 : 32;
    c.fillStyle = blue ? "#314867" : dark ? "#243041" : "#907967";
    c.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += w) {
      for (let x = 0; x < 512; x += w) {
        c.fillStyle = dark ? rng.pick(["#354354", "#40495b", "#374151", "#424858"])
          : rng.pick(["#e6d8be", "#ecdec7", "#e1cfae", "#d7c6aa", "#e9d7b7"]);
        c.beginPath();
        c.roundRect(x + 0.6, y + 0.6, w - 1.2, w - 1.2, rng.range(1.5, 4));
        c.fill();
        c.fillStyle = "#fff8dc36";
        c.fillRect(x + 3, y + 1, w - 6, 2);
        if (blue) {
          c.save();
          c.translate(x + 32, y + 32);
          border(c, 21, 2, "#4e7dae");
          for (let i = 0; i < 4; i++) {
            c.rotate(tau / 4);
            c.fillStyle = "#23517e";
            c.beginPath();
            c.moveTo(0, 0);
            c.bezierCurveTo(24, 9, 0, 32, 31, 31);
            c.bezierCurveTo(32, 4, 8, 24, 0, 0);
            c.fill();
            disk(c, 0, 21, 4, "#467dab");
          }
          disk(c, 0, 0, 5, "#d7924c");
          c.restore();
        }
      }
    }
  }
  for (let n = 0; n < 3500; n++) {
    c.fillStyle = n % 2 ? "#38192c11" : "#fffffe14";
    c.fillRect(rng.next() * 512, rng.next() * 512, 1 + rng.next() * 4, 1.5);
  }
  surfaceCache.set(kind, canvas);
  return canvas;
}

function star(c: Paint, r: number, color: string, points: number) {
  c.save();
  for (let i = 0; i < points; i++) {
    c.rotate(tau / points);
    for (const side of [-1, 1]) {
      c.fillStyle = side < 0 ? color : "#f7db91";
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(r * 0.18 * side, -r * 0.32);
      c.lineTo(0, -r);
      c.fill();
    }
  }
  c.restore();
}

function plaza(c: Paint, island: boolean) {
  const r = island ? 7.1 : 6.4;
  const rim = island ? "#3c536d" : "#166b6d";
  disk(c, 0, 0.18, r + 0.34, "#2f302f4d");
  disk(c, 0, 0, r + 0.2, "#8c735c");
  const rng = createSeededRandom(5187);
  for (let row = 0; row < 9; row++) {
    const count = 56 - row * 4;
    const radius = r - row * 0.58;
    for (let n = 0; n < count; n++) {
      c.beginPath();
      const a = (n + (row % 2) * 0.5) * tau / count;
      c.arc(0, 0, radius - 0.09, a, a + tau / count - 0.009);
      c.lineWidth = 0.548;
      c.strokeStyle = row === 1 ? rim : rng.pick(["#dcc09a", "#ebd0a5", "#e1bf94", "#ceab82", "#e4c89f"]);
      c.stroke();
    }
  }
  border(c, r + 0.12, 0.12, "#fff1c4");
  border(c, r - 1.03, 0.1, "#fff1c4");
  for (let n = 0; n < 32; n++) {
    c.rotate(tau / 32);
    c.save();
    c.translate(0, r - 0.67);
    c.rotate(tau / 8);
    c.fillStyle = n % 2 ? "#f9d67c" : "#d3785d";
    c.fillRect(-0.15, -0.15, 0.3, 0.3);
    c.restore();
  }
  disk(c, 0, 0, 3.85, rim);
  border(c, 3.7, 0.085, "#ffe9b6");
  disk(c, 0, 0, 3.47, island ? "#b7674d" : "#b54150");
  star(c, 3.35, "#e8a14a", island ? 8 : 5);
  disk(c, 0, 0, 1.82, rim);
  if (island) {
    c.save();
    c.beginPath();
    c.arc(0, 0, 1.68, 0, tau);
    c.clip();
    ["#254991", "#ffca4d", "#d74c46"].forEach((color, i) => {
      c.fillStyle = color;
      c.fillRect(-1.8 + i * 1.2, -1.8, 1.2, 3.6);
    });
    c.restore();
  } else star(c, 1.64, "#db9f4a", 5);
  border(c, 1.73, 0.08, "#fff0bf");
}

// Recorte central em escala de mundo. A borda some aos poucos no piso do bairro.
export function createSquare(id: MapId) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1536;
  const c = canvas.getContext("2d")!;
  c.translate(768, 768);
  c.scale(32, 32);
  const fill = (kind: Parameters<typeof surface>[0], size = 16) => {
    const pattern = c.createPattern(surface(kind), "repeat")!;
    pattern.setTransform(new DOMMatrix().scale(size / 512));
    return pattern;
  };
  const tile = fill("stone", 12);
  c.fillStyle = tile;
  c.fillRect(-24, -24, 48, 48);
  if (id === "ilha_avo_romeno") {
    c.fillStyle = fill("grass");
    c.fillRect(-24, -24, 48, 48);
    const sand = fill("sand");
    const rng = createSeededRandom(83);
    for (let axis = 0; axis < 2; axis++) {
      c.rotate(Math.PI / 2);
      c.beginPath();
      for (let i = -24; i <= 24; i++) c.lineTo(i, -2.9 + 0.32 * Math.sin(i * 0.6) + rng.range(-0.22, 0.22));
      for (let i = 24; i >= -24; i--) c.lineTo(i, 2.9 + 0.32 * Math.cos(i * 0.4) + rng.range(-0.22, 0.22));
      c.closePath();
      c.strokeStyle = "#92bf5d";
      c.lineWidth = 0.7;
      c.stroke();
      c.fillStyle = sand;
      c.fill();
      for (let i = 0; i < 155; i++) {
        const x = rng.range(-24, 24);
        const y = rng.range(2.2, 3.7) * (i % 2 ? -1 : 1);
        if (Math.abs(x) < 5) continue;
        const r = rng.range(0.04, 0.23);
        disk(c, x, y + 0.045, r, "#514c3f4a");
        disk(c, x, y, r, i % 3 ? "#d6b480" : "#f4d79e");
      }
    }
    c.rotate(Math.PI);
    plaza(c, true);
  } else if (id === "rio_de_janeiro") {
    c.fillStyle = fill("basalt", 8);
    c.fillRect(-24, -24, 48, 13);
    c.fillStyle = "#f0cb76";
    for (let x = -24; x < 24; x += 6) c.fillRect(x, -16, 3.5, 0.22);
    c.fillStyle = fill("sand");
    c.fillRect(-24, 10, 48, 14);
    c.strokeStyle = fill("basalt", 9);
    c.lineWidth = 1.65;
    for (let row = -2; row <= 2; row++) {
      c.beginPath();
      for (let i = -24; i <= 24; i += 0.125) c.lineTo(i, row * 3.86 + Math.sin(i * tau / 9.6) * 1.21);
      c.stroke();
    }
  } else if (id === "curitiba") {
    const lawn = fill("park");
    const dark = fill("basalt");
    for (let i = 0; i < 4; i++) {
      c.rotate(tau / 4);
      c.fillStyle = lawn;
      c.beginPath();
      c.roundRect(5, 5, 28, 28, 2.4);
      c.fill();
      c.strokeStyle = "#f1cd94";
      c.lineWidth = 0.32;
      c.stroke();
      for (let y = 6; y < 24; y += 3) {
        for (const side of [-1, 1]) {
          c.fillStyle = dark;
          c.beginPath();
          c.ellipse(side * 3.9, y, 0.3, 1.03, side * 0.52, 0, tau);
          c.fill();
        }
      }
    }
    disk(c, 0, 0, 4.1, "#38696c");
    border(c, 4.3, 0.14, "#38696c");
    star(c, 3.9, "#81bfa3", 12);
  } else if (id === "sao_luis") {
    const blue = fill("blue", 10);
    for (let i = 0; i < 4; i++) {
      c.rotate(tau / 4);
      c.fillStyle = blue;
      c.fillRect(-10, -12.5, 22.5, 2.5);
      c.fillStyle = "#ad7147";
      c.fillRect(-10, -10, 20, 0.12);
    }
    plaza(c, false);
  } else {
    // Jardim da Praça da Estação e os trilhos de Fabriciano.
    const lawn = fill("grass");
    for (let i = 0; i < 2; i++) {
      c.rotate(Math.PI);
      c.fillStyle = lawn;
      c.beginPath();
      c.roundRect(9, -6, 18, 12, 3);
      c.fill();
      c.strokeStyle = "#ab7957";
      c.lineWidth = 0.34;
      c.stroke();
    }
    c.fillStyle = "#775545";
    for (let x = -24; x < 24; x += 1.25) c.fillRect(x, -12, 0.51, 3.4);
    for (const y of [-11.4, -9.6]) {
      c.fillStyle = "#403f4a";
      c.fillRect(-24, y, 48, 0.38);
      c.fillStyle = "#a99889";
      c.fillRect(-24, y, 48, 0.13);
    }
    disk(c, 0, 0, 4.8, "#865542");
    border(c, 5.1, 0.18, "#925f48");
    star(c, 4.48, "#c87b4a", 16);
    disk(c, 0, 0, 2.25, "#d99754");
  }
  c.globalCompositeOperation = "destination-in";
  const rio = id === "rio_de_janeiro";
  const fade = rio ? c.createLinearGradient(0, -24, 0, 24) : c.createRadialGradient(0, 0, 18, 0, 0, 24);
  if (rio) {
    fade.addColorStop(0, "transparent");
    fade.addColorStop(0.1, "white");
    fade.addColorStop(0.9, "white");
  } else fade.addColorStop(0, "white");
  fade.addColorStop(1, "transparent");
  c.fillStyle = fade;
  c.fillRect(-24, -24, 48, 48);
  const texture = new THREE.CanvasTexture(canvas);
  if (rio) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.repeat.x = 5;
  }
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
