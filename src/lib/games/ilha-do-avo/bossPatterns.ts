import type { MapId } from "./types";

// Os ângulos são relativos à mira travada no aviso. A parede usa deslocamento
// lateral em unidades do mundo, para a brecha manter a largura até o fim.
export const PATTERNS = {
  ilha_avo_romeno: { primary: "flyby", waves: 2, interval: 0.6, hint: "Saia da faixa da nave e evite o rastro. Passe entre os dois anéis alternados." },
  coronel_fabriciano: { primary: "ice", waves: 1, interval: 0, hint: "Abandone os círculos de gelo antes de congelarem. Atravesse a brecha no muro de tijolos." },
  rio_de_janeiro: { primary: "double", waves: 2, interval: 0.55, hint: "Desvie duas vezes. A segunda arrancada muda de direção. Saia do leque de estrelas." },
  curitiba: { primary: "record", waves: 5, interval: 0.34, hint: "A live marca seus passos. Evite voltar pelo mesmo caminho e corra de lado durante as rajadas." },
  sao_luis: { primary: "kiss", waves: 7, interval: 0.24, hint: "Fuja da atração do beijo. Gire ao redor da Morango pelas aberturas da espiral de fogo." },
} as const;

export function volley(map: MapId, wave: number, tier: number, options?: { gapOffset?: number; enraged?: boolean }) {
  const shots: { angle: number; offset: number; speed: number }[] = [];
  const speed = 10 + Math.min(6, Math.max(1, tier)) * 0.7;
  const add = (angle: number, offset = 0, velocity = speed) => shots.push({ angle, offset, speed: velocity });
  switch (map) {
    case "ilha_avo_romeno":
      for (let i = 0; i < 8; i++) add((i + wave * 0.5) * Math.PI / 4);
      break;
    case "coronel_fabriciano": {
      // Dois tijolos ausentes formando uma abertura larga; muda de lado por disparo.
      const gap = Math.max(-4, Math.min(3, options?.gapOffset ?? 1));
      for (let i = -6; i <= 6; i++) if (i !== gap && i !== gap + 1) add(0, i * 1.8, speed * 0.84);
      break;
    }
    case "rio_de_janeiro":
      for (let i = -3; i <= 3; i++) add((i + wave * 0.5) * 0.26, 0, speed + 3 * wave);
      break;
    case "curitiba": {
      const fan = options?.enraged ? [-2, -1, 0, 1, 2] : [-1, 0, 1];
      const step = options?.enraged ? 0.24 : 0.3;
      for (const side of fan) add(side * step, 0, speed + 2);
      break;
    }
    case "sao_luis": {
      const dir = options?.enraged ? -1 : 1;
      for (let arm = 0; arm < 4; arm++) add(arm * Math.PI / 2 + dir * wave * 0.235);
      break;
    }
  }
  return shots;
}
