import type { SharedAssetLibrary } from "./models";
import { PaintedMesh } from "./scenery";
import type { EnemyArchetypeDefinition } from "./types";

// Um corpo por arquétipo, compartilhado por toda a horda. Frente em +Z.
export function buildEnemyBody(def: EnemyArchetypeDefinition, lib: SharedAssetLibrary) {
  const p = new PaintedMesh();
  const part = p.part.bind(p);
  const { sphereLow: ball, boxUnit: box, cylinderUnit: tube, coneUnit: cone, dodecahedron: gem, octahedron: oct } = lib;
  // Chefes mantêm toda a malha detalhada; horda comum (até 220 instâncias) troca esferas
  // minúsculas de rosto/extremidades por poliedros leves preservando exatamente a silhueta.
  const round = def.isBoss ? ball : gem;
  const tiny = def.isBoss ? ball : oct;
  const headGeo = def.isBoss ? lib.curl : ball;
  const ink = 0x191522, white = 0xfff9e9, gold = 0xffbd22, navy = 0x1d2c46;
  const id = def.id;
  const sides = [-1, 1];

  if (id === "paraiba") {
    // Lado preto junto ao mastro. Inclinação para leitura na câmera de cima.
    const flag = (c: number, x: number, y: number, w: number, h: number, z = 0) =>
      part(box, c, x, 1.18 + y * 0.8 + z * 0.6, z * 0.8 - y * 0.6, w, h, 0.055, -0.6435);
    flag(0x0d0c16, -0.66, 0, 0.66, 1.32);
    flag(0xf20c2a, 0.33, 0, 1.32, 1.32);
    const letters = ["10001/11001/10101/10011/10001", "1111/1000/1110/1000/1111",
      "1111/1000/1011/1001/1111", "1111/1001/1001/1001/1111"];
    let start = -0.19;
    for (const letter of letters) {
      letter.split("/").forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
          if (row[i] === "1") flag(white, start + i * 0.054, (2 - j) * 0.073, 0.055, 0.074, 0.04);
        }
      });
      start += (letter.indexOf("/") + 1) * 0.054;
    }
    return p.bake();
  }

  const skin = {
    fubass: 0x986246, marcao: 0x995534, pastor_binaldo: 0xc98555,
    tecladista: 0xbf7747, zkug: 0xffcf95, evangelion: 0xe6a583,
    evostt: 0x965235, lucas_podolski: 0xc98a65, shady: 0xffcfac,
    surskity: 0xe8ac89, morango: 0xb76e4d,
  }[id];
  const hair = id === "shady" ? 0xffc24c : id === "pastor_binaldo" ? 0x635858 : 0x201922;
  const heavy = id === "evangelion";
  const monkey = id === "fubass";
  const general = id === "lucas_podolski";
  const keys = id === "tecladista";
  const beard = () => {
    for (const s of sides) {
      part(tiny, ink, s * 0.074, 1.593, 0.458, 0.19, 0.068, 0.07, 0, 0, -s * 0.3);
    }
    part(round, ink, 0, 1.388, 0.295, 0.32, 0.135, 0.19);
  };
  const watch = (x: number) => {
    part(tube, gold, x, 0.8, 0.134, 0.287, 0.099, 0.28);
    part(tiny, white, x, 0.805, 0.275, 0.12, 0.12, 0.052);
  };
  const sweptHair = () => {
    part(round, hair, 0, 2.01, -0.09, 1.09, 0.655, 0.97);
    for (const s of sides) part(round, hair, s * 0.423, 1.921, -0.02, 0.21, 0.48, 0.66);
    part(def.isBoss ? lib.curl : round, hair, -0.08, 2.122, 0.242, 0.89, 0.364, 0.516, 0, 0, 0.22);
    part(round, hair, 0.32, 2.067, 0.174, 0.354, 0.31, 0.47, 0, 0, -0.6);
  };
  const jacket = (color: number, tie?: number) => {
    part(box, white, 0, 1.027, 0.309, 0.257, 0.575, 0.05);
    for (const s of sides) {
      part(box, color, s * 0.181, 1.036, 0.35, 0.15, 0.6, 0.076, 0, 0, -s * 0.32);
      part(box, white, s * 0.105, 1.245, 0.363, 0.105, 0.174, 0.06, 0, 0, s * 0.46);
    }
    if (tie) {
      part(gem, tie, 0, 1.16, 0.376, 0.18, 0.19, 0.11);
      part(box, tie, 0, 0.965, 0.36, 0.095, 0.322, 0.075);
    }
  };

  // Tronco e mangas
  const shirt = { fubass: 0xa89e92, marcao: 0xf56b0b, pastor_binaldo: navy, tecladista: 0x1e2030,
    zkug: ink, evangelion: 0x802d57, evostt: 0x322a41, lucas_podolski: 0x505d39,
    shady: 0x88c6f4, surskity: 0x215785, morango: 0x048752 }[id];
  const armX = heavy ? 0.64 : 0.487;
  part(lib.softBox, shirt, 0, 0.966, 0, heavy ? 1.1 : 0.826, 0.829, 0.656);
  part(lib.softBox, id === "zkug" ? 0xb31f30 : navy, 0, 0.522, 0, 0.715, 0.297, 0.566);
  for (const s of sides) {
    const x = armX * s;
    part(round, shirt, x, 1.109, 0, 0.37, 0.551, 0.48, 0, 0, 0.18 * s);
    const short = id === "zkug" || id === "morango";
    part(tube, short ? skin : shirt, x, 0.937, keys ? 0.246 : 0.079, 0.292,
      keys ? 0.615 : 0.399, 0.3, keys ? -1.43 : -0.342);
    part(round, id === "marcao" ? navy : skin, x, keys ? 0.952 : 0.649, keys ? 0.57 : 0.195, 0.295, 0.318, 0.3);
  }

  part(headGeo, monkey ? 0x694333 : skin, 0, 1.785, 0, 1.04, 0.995, 0.95);
  for (const s of sides) {
    part(round, skin, s * 0.49, 1.709, 0, monkey ? 0.339 : 0.183, monkey ? 0.406 : 0.235, 0.207);
    if (monkey) {
      part(tiny, 0x563128, s * 0.556, 1.722, 0.073, 0.185, 0.24, 0.11);
      part(def.isBoss ? lib.softBox : box, 0x131321, s * 0.23, 1.846, 0.416, 0.443, 0.312, 0.143, 0, s * 0.305, s * 0.1);
      part(box, 0x63708a, s * 0.24, 1.895, 0.503, 0.16, 0.039, 0.02, 0, s * 0.305, 0.23);
      continue;
    }
    if (general && s < 0) continue;
    const iris = id === "zkug" ? 0xfcbf19 : general || id === "shady" ? 0x3899ca : 0x382124;
    part(tiny, white, s * 0.189, 1.758, 0.431, 0.193, 0.224, 0.077);
    part(tiny, iris, s * 0.173, 1.759, 0.461, 0.147, 0.2, 0.067);
    part(tiny, ink, s * 0.17, 1.753, 0.49, 0.081, 0.132, 0.034);
    part(tiny, white, s * 0.17 - 0.024, 1.797, 0.511, 0.059, 0.063, 0.048);
    part(tiny, id === "shady" ? 0xa45d28 : ink, s * 0.194, 1.905, 0.421, 0.243, 0.061, 0.065,
      0, s * 0.3, (id === "morango" ? -0.1 : 0.22) * s);
  }
  part(tiny, skin, 0, 1.662, 0.463, 0.103, 0.101, 0.093);
  part(tiny, id === "morango" ? 0xab3047 : 0x56232a, 0, 1.531, 0.411, 0.19, id === "morango" ? 0.072 : 0.037, 0.053);

  switch (id) {
    case "fubass":
      jacket(0x857e78, ink);
      part(round, 0xd09568, 0, 1.579, 0.404, 0.674, 0.473, 0.37);
      part(box, ink, 0, 1.874, 0.5, 0.144, 0.05, 0.071);
      for (const s of sides) {
        part(tiny, 0x482517, s * 0.079, 1.726, 0.532, 0.044, 0.067, 0.05);
        part(tiny, 0x62361f, s * 0.108, 1.592, 0.582, 0.264, 0.085, 0.04, 0, 0, -s * 0.12);
      }
      part(tube, white, 0.313, 1.491, 0.66, 0.048, 0.346, 0.048, -0.51, 0, 0.84);
      part(tube, gold, 0.208, 1.57, 0.583, 0.053, 0.11, 0.053, -0.51, 0, 0.84);
      break;
    case "marcao":
      beard();
      part(round, ink, 0, 1.989, -0.092, 1.053, 0.628, 0.944);
      part(round, gold, 0, 2.073, 0, 1.164, 0.838, 1.115);
      part(tube, gold, 0, 2.035, 0.085, 1.275, 0.096, 1.306);
      for (const s of sides) {
        part(tiny, 0xffd938, 0.145 * s, 2.261, 0.003, 0.101, 0.485, 0.909);
        part(box, 0xe7f966, 0.249 * s, 0.98, 0.334, 0.146, 0.739, 0.041);
        part(box, navy, 0.136 * s, 1.024, 0.371, 0.083, 0.69, 0.06, 0, 0, -0.41 * s);
      }
      part(box, navy, 0, 0.705, 0.316, 0.78, 0.14, 0.15);
      part(box, white, 0, 0.705, 0.399, 0.177, 0.135, 0.067);
      break;
    case "pastor_binaldo":
      sweptHair();
      jacket(0x354463, 0xd9213a);
      part(box, 0x602c26, 0.363, 0.881, 0.395, 0.381, 0.53, 0.159);
      part(box, gold, 0.363, 0.912, 0.48, 0.063, 0.3, 0.022);
      part(box, gold, 0.363, 0.968, 0.48, 0.208, 0.06, 0.022);
      break;
    case "tecladista":
      sweptHair();
      jacket(0x323241);
      part(box, white, 0.29, 1.109, 0.358, 0.138, 0.043, 0.044, 0, 0, 0.18);
      part(tiny, 0xe31a2a, 0.546, 1.734, 0.087, 0.156, 0.165, 0.123);
      part(box, ink, 0, 0.758, 0.634, 1.874, 0.202, 0.589, 0.16);
      part(box, white, 0, 0.877, 0.692, 1.58, 0.064, 0.335, 0.16);
      for (let k = 0; k < 16; k++) {
        if (![2, 6].includes(k % 7)) {
          part(box, ink, (k - 8) * 0.093 + 0.045, 0.918, 0.75, 0.053, 0.059, 0.198, 0.16);
        }
      }
      part(box, 0x27d3f9, 0, 0.91, 0.441, 0.313, 0.038, 0.113);
      break;
    case "evangelion":
      part(round, shirt, 0, 0.869, 0.106, 1.345, 1.047, 1.003);
      part(tube, ink, 0, 1.348, 0, 0.659, 0.135, 0.685);
      part(round, hair, 0, 1.885, -0.211, 1.091, 0.832, 0.69);
      watch(armX);
      break;
    case "zkug":
      part(round, ink, 0, 1.972, -0.13, 1.2, 0.826, 1.123);
      for (let i = -2; i <= 2; i++) {
        part(cone, ink, i * 0.167, 2.021, 0.432 - i * i * 0.029, 0.29, i % 2 ? 0.43 : 0.517, 0.26, 3.09, 0, i * 0.2 - 0.24);
      }
      for (const s of sides) {
        for (let i = 0; i < 3; i++) {
          part(cone, gold, s * 0.511, 1.654 + i * 0.132, -0.124, 0.352, 0.455, 0.408, 3, 0, -s * 0.76);
          part(cone, ink, s * 0.49, 1.768 + i * 0.121, 0.031, 0.396, 0.433, 0.49, 3, 0, -s * 0.65);
        }
        part(tube, gold, armX * s, 0.976, 0.047, 0.359, 0.09, 0.42);
        part(tube, white, armX * s, 0.77, 0.145, 0.294, 0.104, 0.304);
        part(box, gold, s * 0.085, 1.26, 0.353, 0.071, 0.265, 0.063, 0, 0, -s * 0.73);
        part(box, 0xb21b2d, 0, 0.941 + s * 0.143, 0, 0.817, 0.153, 0.677);
      }
      for (const y of [0.509, 0.58]) part(lib.torusUnit, gold, -0.193, y, 0.291, 0.086, 0.075, 0.078);
      break;
    case "evostt":
      beard();
      part(ball, hair, 0, 1.998, -0.086, 1.081, 0.683, 0.974);
      part(tube, white, 0.536, 1.687, 0.096, 0.078, 0.201, 0.077);
      for (const s of sides) part(box, gold, s * 0.082, 1.23, 0.346, 0.029, 0.36, 0.04, 0, 0, -s * 0.531);
      part(ball, 0x5bf6ba, 0, 0.626, 0, 1.476, 0.925, 1.476);
      part(ball, 0x424868, 0, 0.811, 0, 2.267, 0.839, 2.267);
      part(tube, 0xa7bcd6, 0, 0.858, 0, 2.34, 0.189, 2.34);
      part(tube, 0x272546, 0, 1.011, 0, 1.525, 0.179, 1.525);
      for (let i = 0; i < 12; i++) {
        const a = Math.PI * i / 6;
        part(ball, i % 2 ? 0x73ff65 : 0x35ebff, Math.sin(a) * 1.091, 0.919, Math.cos(a) * 1.091, 0.232, 0.163, 0.232);
      }
      break;
    case "lucas_podolski":
      beard();
      part(ball, hair, 0, 1.716, -0.252, 1.172, 1.127, 0.85);
      part(tube, ink, 0, 2.041, 0, 1.082, 0.161, 1.092, 0.08, 0, -0.107);
      part(lib.curl, shirt, 0.075, 2.167, 0, 1.336, 0.602, 1.229, 0, 0, -0.225);
      part(ball, gold, -0.19, 2.186, 0.561, 0.322, 0.322, 0.117);
      part(ball, ink, -0.19, 2.186, 0.599, 0.264, 0.268, 0.097);
      part(ball, white, -0.19, 2.199, 0.637, 0.164, 0.166, 0.066);
      for (const s of sides) {
        part(gem, ink, -0.19 + s * 0.04, 2.196, 0.674, 0.064, 0.074, 0.048);
        part(box, 0x273222, s * 0.375, 1.323, 0.086, 0.213, 0.445, 0.48, 0, 0, -s * 0.577);
        part(box, ink, s * 0.266, 0.948, 0.343, 0.102, 0.661, 0.057);
      }
      part(box, ink, 0, 1.898, 0.51, 0.68, 0.041, 0.043, 0, 0, 0.61);
      part(ball, 0x0b0b14, -0.195, 1.763, 0.445, 0.374, 0.318, 0.16);
      part(box, gold, 0.148, 1.087, 0.382, 0.19, 0.063, 0.045);
      break;
    case "shady":
      sweptHair();
      part(box, skin, 0, 1.239, 0.317, 0.131, 0.231, 0.043);
      for (const s of sides) {
        part(box, white, s * 0.118, 1.251, 0.354, 0.139, 0.255, 0.087, 0, 0, -0.467 * s);
        part(tube, white, armX * s, 0.864, 0.111, 0.309, 0.138, 0.312);
      }
      for (const y of [0.77, 0.894, 1.018]) part(gem, white, 0, y, 0.336, 0.049, 0.049, 0.046);
      part(box, 0xbb2837, 0.25, 1.025, 0.337, 0.162, 0.058, 0.053);
      part(box, 0x81421f, 0, 0.607, 0, 0.751, 0.119, 0.65);
      part(box, gold, 0, 0.607, 0.331, 0.145, 0.103, 0.049);
      watch(armX);
      break;
    case "surskity":
      beard();
      part(ball, 0xff89bf, 0, 2.069, 0, 1.151, 0.764, 1.154);
      part(lib.curl, 0xff79ad, 0, 1.989, 0.494, 1.161, 0.109, 0.818, 0.095);
      for (const s of sides) {
        part(lib.torusUnit, 0xb0a8b9, s * 0.203, 1.77, 0.506, 0.342, 0.29, 0.071);
      }
      part(box, 0xb0a8b9, 0, 1.804, 0.513, 0.101, 0.026, 0.04);
      break;
    case "morango":
      part(lib.curl, hair, 0, 1.672, -0.287, 1.21, 1.419, 0.983);
      for (const s of sides) {
        part(lib.curl, hair, s * 0.296, 2.095, 0.134, 0.692, 0.47, 0.561, 0, 0, -0.799 * s);
        part(box, ink, s * 0.277, 1.823, 0.468, 0.105, 0.034, 0.04, 0, 0, 0.48 * s);
        for (let i = 0; i < 5; i++) {
          part(ball, i % 2 ? 0x291b24 : hair, s * (0.504 + 0.053 * Math.sin(i * 2)),
            1.826 - i * 0.206, 0.094 + i * 0.059, 0.389, 0.611, 0.505, 0, 0, s * Math.sin(i * 2) * 0.576);
        }
      }
      part(cone, 0xed1f48, 0, 0.797, 0, 1.36, 1.048, 1.36);
      part(tube, gold, 0, 0.804, 0, 0.867, 0.087, 0.876);
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6;
        const r = i % 2 ? 0.506 : 0.606;
        part(gem, gold, Math.cos(a) * r, i % 2 ? 0.552 : 0.405, Math.sin(a) * r, 0.089, 0.133, 0.089);
      }
      part(ball, 0xf51e41, 0.508, 2.125, 0.367, 0.224, 0.257, 0.229);
      for (const s of sides) part(ball, 0x4eda59, 0.512 + s * 0.062, 2.248, 0.376, 0.176, 0.085, 0.115, 0, 0, 0.52 * s);
      break;
  }
  const geometry = p.bake();
  if (id === "surskity") geometry.scale(0.96, 1.23, 0.96);
  return geometry;
}
