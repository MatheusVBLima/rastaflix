import * as THREE from "three";
import type { EnemyArchetypeId } from "./types";

// Ícones alinhados com a câmera fixa, desenhados uma vez por tipo de disparo.
export function boltTexture(id: EnemyArchetypeId) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const c = canvas.getContext("2d")!;
  c.translate(64, 64);
  c.lineJoin = "round";
  c.lineWidth = 8;
  c.strokeStyle = "#241632";
  const paint = (fill: string) => {
    c.fillStyle = fill;
    c.fill();
    c.stroke();
  };
  c.beginPath();
  switch (id) {
    case "lucas_podolski":
      c.roundRect(-58, -34, 116, 68, 7);
      paint("#ec532d");
      c.fillStyle = "#ffbc79";
      for (const x of [-46, -12, 22]) c.fillRect(x, -21, 24, 19);
      break;
    case "shady":
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const r = i % 2 ? 27 : 59;
        c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.closePath();
      paint("#2382fb");
      c.strokeStyle = "#fde047";
      c.lineWidth = 5;
      c.stroke();
      break;
    case "surskity":
      c.rotate(-0.76);
      c.roundRect(-58, -26, 116, 52, 26);
      paint("#ff354e");
      c.fillStyle = "#ffffff";
      c.beginPath();
      c.roundRect(0, -22, 54, 44, [0, 22, 22, 0]);
      c.fill();
      break;
    case "morango":
      c.moveTo(-1, -57);
      c.bezierCurveTo(-5, -30, -55, -18, -43, 22);
      c.bezierCurveTo(-31, 78, 62, 63, 39, -19);
      c.lineTo(23, -7);
      c.closePath();
      paint("#ff4123");
      c.fillStyle = "#ffdc2c";
      c.beginPath();
      c.ellipse(0, 22, 20, 26, 0, 0, 2 * Math.PI);
      c.fill();
      break;
    case "marcao":
      c.moveTo(-52, 9);
      c.lineTo(-26, -35);
      c.lineTo(24, -43);
      c.lineTo(52, -9);
      c.lineTo(33, 37);
      c.lineTo(-27, 42);
      c.closePath();
      paint("#a0a4b6");
      c.fillStyle = "#dae0fc";
      c.fillRect(-22, -26, 34, 16);
      break;
    default: {
      const code = id === "zkug";
      c.arc(0, 0, 55, 0, 2 * Math.PI);
      paint(code ? "#184796" : "#6d2299");
      c.fillStyle = code ? "#80faff" : "#dfff78";
      c.font = code ? "bold 56px monospace" : "bold 96px Arial";
      c.textAlign = "center";
      c.fillText(code ? "</>" : "?", 0, code ? 17 : 33);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}
