import type {
  DifficultyDefinition,
  DifficultyId,
  EnemyArchetypeDefinition,
  EnemyArchetypeId,
  MapDefinition,
  MapId,
  PassiveDefinition,
  PassiveId,
  WeaponDefinition,
  WeaponId,
} from "./types";

export const PLAYER_BASE_STATS = {
  maxHp: 110,
  speed: 9.6,
  pickupRadius: 5.35,
  radius: 0.72,
  invulnerabilitySec: 0.76,
} as const;

/**
 * As 5 fases em mundo infinito (bloco que se repete,
 * ver WORLD_TILE em maps.ts). playableRadius agora é só o raio do bairro central.
 * 1. Ilha do Avô Romeno -> 2. Coronel Fabriciano (MG) -> 3. Rio de Janeiro (RJ)
 * -> 4. Curitiba (PR) -> 5. São Luís (MA) [Boss Final: Morango]
 */
export const MAP_DEFINITIONS: Record<MapId, MapDefinition> = {
  ilha_avo_romeno: {
    id: "ilha_avo_romeno",
    order: 1,
    name: "Ilha do Avô Romeno",
    subtitle: "Fase 1 • O Começo",
    stateLabel: "Ilha do Naque",
    description:
      "Ilha gigante cercada pelo mar com a pista de pouso, bandeiras da Romênia, farol e o píer do tesouro.",
    landmarks: ["Praça da Romênia", "Pista do Avião", "Píer do Tesouro", "Farol do Avô"],
    playableRadius: 96,
    difficultyMultiplier: 1.0,
    maxEnemiesBase: 145,
    bossSpawnSecond: 300,
    bossArchetypeId: "evostt",
    bossDisplayName: "Evostt",
    bossTitle: "Piloto da Ilha",
    bossSignature: {
      name: "Sinal dos Anunnaki",
      counter: "Quatro rajadas em cruz. Fique nas diagonais.",
    },
    isFinalStage: false,
    nextMapId: "coronel_fabriciano",
    skyColor: 0x38bdf8,
    fogColor: 0x7dd3fc,
    fogDensity: 0.0052,
    sunColor: 0xfff7ed,
    sunIntensity: 1.65,
    hemiSkyColor: 0xe0f2fe,
    hemiGroundColor: 0x92400e,
    accentColor: "#38bdf8",
  },
  coronel_fabriciano: {
    id: "coronel_fabriciano",
    order: 2,
    name: "Coronel Fabriciano",
    subtitle: "Fase 2 • Terra Mãe do Vale do Aço",
    stateLabel: "Minas Gerais",
    description:
      "Explore o centro de Fabriciano cercado pela Serra dos Cocais: Praça da Estação, Co-Catedral em formato de tenda, Matriz de São Sebastião e Monumento Terra Mãe.",
    landmarks: [
      "Praça da Estação",
      "Co-Catedral de São Sebastião",
      "Matriz de São Sebastião",
      "Sobrado dos Pereira",
      "Monumento Terra Mãe",
    ],
    playableRadius: 96,
    difficultyMultiplier: 1.28,
    maxEnemiesBase: 165,
    bossSpawnSecond: 330,
    bossArchetypeId: "lucas_podolski",
    bossDisplayName: "Lucas Podolski",
    bossTitle: "General do Muro",
    bossSignature: {
      name: "Chamado do Muro",
      counter: "Convoca um cerco com uma brecha. Saia pela abertura.",
    },
    isFinalStage: false,
    nextMapId: "rio_de_janeiro",
    skyColor: 0xf59e0b,
    fogColor: 0xfde68a,
    fogDensity: 0.0046,
    sunColor: 0xffedd5,
    sunIntensity: 1.7,
    hemiSkyColor: 0xfef3c7,
    hemiGroundColor: 0x78350f,
    accentColor: "#f59e0b",
  },
  rio_de_janeiro: {
    id: "rio_de_janeiro",
    order: 3,
    name: "Rio de Janeiro",
    subtitle: "Fase 3 • Cidade Maravilhosa",
    stateLabel: "Rio de Janeiro",
    description:
      "Lute pelo calçadão de ondas de Copacabana e pelos Arcos da Lapa sob o olhar do Cristo Redentor e do Pão de Açúcar.",
    landmarks: [
      "Calçadão de Copacabana",
      "Arcos da Lapa",
      "Cristo Redentor",
      "Pão de Açúcar",
    ],
    playableRadius: 96,
    difficultyMultiplier: 1.55,
    maxEnemiesBase: 185,
    bossSpawnSecond: 360,
    bossArchetypeId: "shady",
    bossDisplayName: "Shady",
    bossTitle: "Playboy Carioca",
    bossSignature: {
      name: "Cobrança de Falta",
      counter: "Três chutes rápidos na linha marcada. Corra para o lado.",
    },
    isFinalStage: false,
    nextMapId: "curitiba",
    skyColor: 0x0ea5e9,
    fogColor: 0xbae6fd,
    fogDensity: 0.0044,
    sunColor: 0xfffbeb,
    sunIntensity: 1.8,
    hemiSkyColor: 0xe0f2fe,
    hemiGroundColor: 0x0369a1,
    accentColor: "#0ea5e9",
  },
  curitiba: {
    id: "curitiba",
    order: 4,
    name: "Curitiba",
    subtitle: "Fase 4 • Capital das Araucárias",
    stateLabel: "Paraná",
    description:
      "Enfrente hordas entre a Estufa do Jardim Botânico, o Museu do Olho (MON), Estação-Tubo com Biarticulado e um bosque de araucárias.",
    landmarks: [
      "Estufa do Jardim Botânico",
      "Museu do Olho (MON)",
      "Estação-Tubo & Biarticulado",
      "Bosque de Araucárias",
    ],
    playableRadius: 96,
    difficultyMultiplier: 1.85,
    maxEnemiesBase: 200,
    bossSpawnSecond: 390,
    bossArchetypeId: "surskity",
    bossDisplayName: "Surskity",
    bossTitle: "Ao vivo em Curitiba",
    bossSignature: {
      name: "Live acelerada",
      counter: "Fica mais rápido e atira sem parar por alguns segundos. Mantenha distância.",
    },
    isFinalStage: false,
    nextMapId: "sao_luis",
    skyColor: 0x94a3b8,
    fogColor: 0xcbd5e1,
    fogDensity: 0.0056,
    sunColor: 0xf1f5f9,
    sunIntensity: 1.4,
    hemiSkyColor: 0xe2e8f0,
    hemiGroundColor: 0x1e3a2f,
    accentColor: "#22c55e",
  },
  sao_luis: {
    id: "sao_luis",
    order: 5,
    name: "São Luís",
    subtitle: "Fase Final • Centro Histórico",
    stateLabel: "Maranhão",
    description:
      "A batalha final no Centro Histórico de São Luís: casarões de azulejos portugueses da Rua Portugal, Palácio dos Leões, Catedral da Sé e o confronto definitivo contra a Boss Morango!",
    landmarks: [
      "Palácio dos Leões",
      "Rua Portugal (Azulejos)",
      "Catedral da Sé",
      "Praça do Bumba Meu Boi",
    ],
    playableRadius: 96,
    difficultyMultiplier: 2.15,
    maxEnemiesBase: 220,
    bossSpawnSecond: 420,
    bossArchetypeId: "morango",
    bossDisplayName: "Morango",
    bossTitle: "Boss Final de São Luís",
    bossSignature: {
      name: "Repertório Completo",
      counter: "Alterna os golpes dos quatro chefes anteriores. Use o que aprendeu em cada fase.",
    },
    isFinalStage: true,
    nextMapId: null,
    skyColor: 0x4c1d95,
    fogColor: 0x7c2d12,
    fogDensity: 0.0052,
    sunColor: 0xfdba74,
    sunIntensity: 1.75,
    hemiSkyColor: 0xfde68a,
    hemiGroundColor: 0x451a03,
    accentColor: "#e11d48",
  },
};

export const MAP_LIST: readonly MapDefinition[] = [
  MAP_DEFINITIONS.ilha_avo_romeno,
  MAP_DEFINITIONS.coronel_fabriciano,
  MAP_DEFINITIONS.rio_de_janeiro,
  MAP_DEFINITIONS.curitiba,
  MAP_DEFINITIONS.sao_luis,
];

export const WEAPON_LIMIT = 6;
export const PASSIVE_LIMIT = 4;

export const WEAPON_DEFINITIONS: Record<WeaponId, WeaponDefinition> = {
  pedra: {
    id: "pedra",
    name: "Pedra",
    shortName: "Pedra",
    tagline: "Arremesso certeiro no inimigo mais próximo.",
    color: "#cbd5e1",
    accentHex: 0x94a3b8,
    maxLevel: 5,
    levelDescriptions: [
      "Arremessa uma pedra pesada no inimigo mais próximo.",
      "+1 pedra por disparo e +25% de dano.",
      "Pedras maiores com knockback forte e recarga mais rápida.",
      "Lança 3 pedras em leque que atravessam 1 alvo.",
      "Lança 4 pedras que atravessam até 2 inimigos.",
    ],
  },
  surto: {
    id: "surto",
    name: "Surto",
    shortName: "Surto",
    tagline: "Explosões caóticas de energia ao redor do Ovelhera.",
    color: "#f97316",
    accentHex: 0xf97316,
    maxLevel: 5,
    levelDescriptions: [
      "Libera uma onda de surto ao seu redor causando dano em área.",
      "O raio sobe para 6,2 m e o dano passa de 29 para 39.",
      "Pulsos mais frequentes com empurrão em toda a área.",
      "Raio expandido + dano crítico aumentado.",
      "Surto máximo: explosão gigante de alta frequência ao redor.",
    ],
  },
  engrossar_voz: {
    id: "engrossar_voz",
    name: "Engrossar a Voz",
    shortName: "Voz Grossa",
    tagline: "Onda sonora grave que varre e empurra hordas.",
    color: "#a855f7",
    accentHex: 0xa855f7,
    maxLevel: 5,
    levelDescriptions: [
      "Dispara um cone sonoro grave na direção do inimigo mais próximo.",
      "Cone mais largo e empurrão bem mais forte.",
      "Mais alcance e 47 de dano sísmico.",
      "Gera eco duplo (frente e costas) em cada disparo.",
      "Ondas mais largas com alcance de 20 metros e recarga de 1,12 s.",
    ],
  },
  professor_maconha: {
    id: "professor_maconha",
    name: "Professor Maconha",
    shortName: "Prof. Maconha",
    tagline: "Névoa verde que dá dano contínuo e deixa inimigos lentos.",
    color: "#22c55e",
    accentHex: 0x22c55e,
    maxLevel: 5,
    levelDescriptions: [
      "Conjura uma nuvem verde que desacelera (-40%) e causa dano contínuo.",
      "Nuvem maior e duração estendida.",
      "Cria 2 zonas de névoa simultâneas com dano reforçado.",
      "Lentidão sobe para -55% e dano por segundo maior.",
      "Aula completa: 3 nuvens gigantes cobrindo a área.",
    ],
  },
  chuva_tempero: {
    id: "chuva_tempero",
    name: "Chuva de Tempero",
    shortName: "Tempero",
    tagline: "Chuva de tempero mineiro explodindo em áreas aleatórias.",
    color: "#eab308",
    accentHex: 0xfacc15,
    maxLevel: 5,
    levelDescriptions: [
      "Faz cair 2 meteoros de tempero mineiro ao redor causando explosão.",
      "Cai 3 impactos de tempero com área maior.",
      "Cada impacto passa a causar 52 de dano.",
      "A chuva ganha um quarto impacto.",
      "Tempestade de Sazon com 6 impactos em sequência.",
    ],
  },
  esculacho: {
    id: "esculacho",
    name: "Esculacho",
    shortName: "Esculacho",
    tagline: "Orbes teleguiados que perseguem e ricocheteiam nos alvos.",
    color: "#ef4444",
    accentHex: 0xef4444,
    maxLevel: 5,
    levelDescriptions: [
      "Dispara 1 orbe de esculacho teleguiado que ricocheteia 1 vez.",
      "Dispara 2 orbes teleguiados com mais velocidade.",
      "Cada esculacho ricocheteia até 3 inimigos.",
      "Dispara 3 orbes com dano elevado.",
      "Esculacho sem freio: 4 orbes com 4 ricochetes rápidos.",
    ],
  },
  cadeira: {
    id: "cadeira", name: "Cadeira do Cantinho", shortName: "Cadeira", color: "#fb923c", accentHex: 0xfb923c,
    tagline: "Abre caminho com uma cadeirada em leque.", maxLevel: 5,
    levelDescriptions: Array.from({ length: 5 }, (_, i) =>
      `Empurra inimigos à frente e causa ${40 + 14 * i} de dano num arco de ${6 + i} m.`),
  },
  bilu: {
    id: "bilu", name: "Sinal do Bilu", shortName: "Bilu", color: "#67e8f9", accentHex: 0x67e8f9,
    tagline: "Uma descarga alienígena salta entre inimigos próximos.", maxLevel: 5,
    levelDescriptions: Array.from({ length: 5 }, (_, i) =>
      `Liga até ${3 + i} alvos com raios de ${31 + i * 9} de dano. Cada salto alcança 8 m.`),
  },
  raid: {
    id: "raid", name: "Raid do Chat", shortName: "Raid", color: "#f472b6", accentHex: 0xf472b6,
    tagline: "O chat foca o alvo mais ferido e espalha o impacto.", maxLevel: 5,
    levelDescriptions: Array.from({ length: 5 }, (_, i) =>
      `Causa ${54 + 17 * i} de dano ao alvo e metade aos vizinhos num raio de ${3 + i * 0.5} m.`),
  },
  muro: {
    id: "muro", name: "Muro do Discord", shortName: "Muro", color: "#a5b4fc", accentHex: 0xa5b4fc,
    tagline: "Uma faixa atravessa a horda e freia os perseguidores.", maxLevel: 5,
    levelDescriptions: Array.from({ length: 5 }, (_, i) =>
      `Varre uma faixa de ${4 + i} m de largura, causa ${42 + i * 14} de dano e reduz a velocidade por 1 s.`),
  },
};

export const WEAPON_LIST: readonly WeaponDefinition[] = Object.values(WEAPON_DEFINITIONS);

export const PASSIVE_DEFINITIONS: Record<PassiveId, PassiveDefinition> = {
  velocidade_rasta: {
    id: "velocidade_rasta",
    name: "Passada do Rasta",
    shortName: "Velocidade",
    tagline: "Corre mais rápido pelos mapas.",
    color: "#38bdf8",
    maxLevel: 5,
    levelDescriptions: [
      "+12% velocidade de movimento.",
      "+24% velocidade de movimento.",
      "+36% velocidade de movimento.",
      "+48% velocidade de movimento.",
      "+60% velocidade de movimento.",
    ],
  },
  estoque_redbull: {
    id: "estoque_redbull",
    name: "Estoque de Red Boy",
    shortName: "Red Boy+",
    tagline: "Mais vida máxima e regeneração constante.",
    color: "#2563eb",
    maxLevel: 5,
    levelDescriptions: [
      "+25 HP máximo e +0.4 HP/s de regeneração.",
      "+50 HP máximo e +0.8 HP/s de regeneração.",
      "+75 HP máximo e +1.2 HP/s de regeneração.",
      "+100 HP máximo e +1.6 HP/s de regeneração.",
      "+125 HP máximo e +2.0 HP/s de regeneração.",
    ],
  },
  ima_xp: {
    id: "ima_xp",
    name: "Ímã da Live",
    shortName: "Ímã XP",
    tagline: "Puxa gemas de XP e latinhas de Red Boy de bem mais longe.",
    color: "#14b8a6",
    maxLevel: 5,
    levelDescriptions: [
      "+35% alcance de coleta.",
      "+70% alcance de coleta.",
      "+105% alcance de coleta.",
      "+140% alcance de coleta.",
      "+180% alcance de coleta.",
    ],
  },
  capacete: {
    id: "capacete", name: "Capacete do Markaum", shortName: "Capacete", color: "#facc15",
    tagline: "Amortece os impactos da horda.", maxLevel: 5,
    levelDescriptions: [4, 8, 12, 16, 20].map((n) => `Reduz em ${n}% o dano recebido.`),
  },
  conhecimento: {
    id: "conhecimento", name: "Busquem Conhecimento", shortName: "Conhecimento", color: "#5eead4",
    tagline: "Revela o ponto fraco dos chefes e minibosses.", maxLevel: 5,
    levelDescriptions: [5, 10, 15, 20, 25].map((n) => `+${n}% de dano contra chefes e minibosses.`),
  },
  plateia: {
    id: "plateia", name: "Plateia Fiel", shortName: "Plateia", color: "#f9a8d4",
    tagline: "O combo mantém o chat na live.", maxLevel: 5,
    levelDescriptions: [3, 6, 9, 12, 15].map((n) => `+${n}% de dano enquanto o combo estiver em 10 ou mais.`),
  },
  corte: {
    id: "corte", name: "Corte da Live", shortName: "Corte", color: "#c4b5fd",
    tagline: "Finaliza inimigos comuns com pouca vida.", maxLevel: 5,
    levelDescriptions: [4, 8, 12, 16, 20].map((n) => `Elimina o inimigo comum se o golpe deixar até ${n}% de vida.`),
  },
  hype_live: {
    id: "hype_live",
    name: "Hype do Chat",
    shortName: "Recarga",
    tagline: "Dispara todas as armas mais rápido.",
    color: "#f43f5e",
    maxLevel: 5,
    levelDescriptions: [
      "-10% tempo de recarga das armas.",
      "-19% tempo de recarga das armas.",
      "-27% tempo de recarga das armas.",
      "-34% tempo de recarga das armas.",
      "-40% tempo de recarga das armas.",
    ],
  },
};

export const DIFFICULTIES: Record<DifficultyId, DifficultyDefinition> = {
  normal: {
    id: "normal",
    label: "Normal",
    description: "A campanha como foi desenhada.",
    enemyHp: 1,
    enemyDamage: 1,
    enemySpeed: 1,
    spawnRate: 1,
    scoreMultiplier: 1,
  },
  hard: {
    id: "hard",
    label: "Difícil",
    description: "Inimigos mais fortes e mais numerosos. Pontuação x1,5.",
    enemyHp: 1.27,
    enemyDamage: 1.25,
    enemySpeed: 1.06,
    spawnRate: 1.12,
    scoreMultiplier: 1.5,
  },
  nightmare: {
    id: "nightmare",
    label: "Pesadelo",
    description: "Hordas maiores, golpes que doem e chefes resistentes. Pontuação x2,2.",
    enemyHp: 1.55,
    enemyDamage: 1.48,
    enemySpeed: 1.12,
    spawnRate: 1.25,
    scoreMultiplier: 2.2,
  },
};
export const DIFFICULTY_LIST: readonly DifficultyDefinition[] = Object.values(DIFFICULTIES);

/** O miniboss da fase aparece nesta fração do tempo até o chefe. */
export const MINIBOSS_TIME_FRACTION = 0.45;
/** Segundos de fase até o objetivo secundário aparecer. */
export const OBJECTIVE_START_SECOND = 75;
export const OBJECTIVE_HOLD_SECONDS = 14;
export const OBJECTIVE_TIME_LIMIT = 50;

export const EVOLUTION_LIMIT = 2;
/** Por partida: quantas vezes dá para sortear as cartas de novo e quantas melhorias dá para banir. */
export const REROLLS_PER_RUN = 2;
export const BANISHES_PER_RUN = 2;
export const PASSIVE_REQUIRED = 2;

export const EVOLUTIONS: Record<WeaponId, { passive: PassiveId; name: string; effect: string }> = {
  cadeira: { passive: "capacete", name: "Giro da Cadeira", effect: "A cadeirada acerta em todas as direções." },
  bilu: { passive: "conhecimento", name: "Contato Imediato", effect: "A descarga atinge até 12 inimigos e cada salto alcança 14 m." },
  raid: { passive: "plateia", name: "Chat em Peso", effect: "A explosão da raid causa dano integral a todos os vizinhos." },
  muro: { passive: "corte", name: "Muro de Volta", effect: "A varredura também alcança os inimigos atrás do Ovelhera." },
  pedra: { passive: "velocidade_rasta", name: "Avalanche", effect: "Dispara 6 pedras em leque. Cada uma atravessa até 4 inimigos." },
  surto: { passive: "estoque_redbull", name: "Surto Duplo", effect: "Um segundo pulso explode após 0,45 s com metade do dano." },
  engrossar_voz: { passive: "hype_live", name: "Coro da Live", effect: "A voz também atinge os dois lados do Ovelhera." },
  professor_maconha: { passive: "ima_xp", name: "Recreio", effect: "A primeira nuvem acompanha o Ovelhera e retarda perseguidores." },
  chuva_tempero: { passive: "hype_live", name: "Tempero em Dobro", effect: "Mais 3 impactos por chuva, com explosões 25% maiores." },
  esculacho: { passive: "velocidade_rasta", name: "Sem Freio", effect: "Os orbes saltam até 7 vezes e viajam 40% mais rápido." },
};

export const PASSIVE_LIST: readonly PassiveDefinition[] = Object.values(PASSIVE_DEFINITIONS);

const stageBoss = {
  isBoss: true, role: "boss", baseHp: 2240, damage: 18, radius: 0.8, xpValue: 0, scoreValue: 1200,
  scale: 1.1, minSpawnSecond: Infinity, spawnWeight: 0,
} as const;

/**
 * Definições imutáveis de inimigos (fáceis de expandir ou trocar visuais depois).
 */
export const ENEMY_ARCHETYPES: Record<EnemyArchetypeId, EnemyArchetypeDefinition> = {
  fubass: {
    id: "fubass", name: "Fubass", isBoss: false, role: "chaser",
    baseHp: 22, speed: 3.88, damage: 8, radius: 0.65, xpValue: 2, scoreValue: 25,
    primaryColor: 0x966149, secondaryColor: 0x918984, accentColor: 0xfff9e9,
    scale: 0.95, minSpawnSecond: 0, spawnWeight: 1.4,
  },
  paraiba: {
    id: "paraiba", name: "Paraíba", isBoss: false, role: "bruiser",
    baseHp: 38, speed: 3.5, damage: 13, radius: 0.78, xpValue: 3, scoreValue: 40,
    primaryColor: 0xe52034, secondaryColor: 0x131216, accentColor: 0xfff9e9,
    scale: 1.08, minSpawnSecond: 6, spawnWeight: 1.05,
  },
  marcao: {
    id: "marcao", name: "Markaum", isBoss: false, role: "skirmisher",
    baseHp: 32, speed: 3.35, damage: 12, radius: 0.71, xpValue: 3, scoreValue: 42,
    primaryColor: 0xf28e1d, secondaryColor: 0x482d27, accentColor: 0xe5e8ff,
    scale: 1, minSpawnSecond: 20, spawnWeight: 0.42, rangedCooldown: 3.8, rangedDistance: 10,
  },
  pastor_binaldo: {
    id: "pastor_binaldo", name: "Pastor Binaldo", isBoss: false, role: "support",
    baseHp: 44, speed: 3.4, damage: 9, radius: 0.75, xpValue: 4, scoreValue: 55,
    primaryColor: 0xfff6d9, secondaryColor: 0x263959, accentColor: 0xffbe35,
    scale: 1.06, minSpawnSecond: 10, spawnWeight: 0.32, rangedCooldown: 4.8,
  },
  tecladista: {
    id: "tecladista", name: "Tecladista", isBoss: false, role: "support",
    baseHp: 37, speed: 3.55, damage: 9, radius: 0.77, xpValue: 4, scoreValue: 55,
    primaryColor: 0x212130, secondaryColor: 0xffffff, accentColor: 0xff2635,
    scale: 1.04, minSpawnSecond: 16, spawnWeight: 0.4, rangedCooldown: 5.2,
  },
  evangelion: {
    id: "evangelion",
    name: "Evangelion",
    isBoss: false,
    role: "tank",
    baseHp: 76,
    speed: 2.8,
    damage: 18,
    radius: 0.95,
    xpValue: 6,
    scoreValue: 85,
    primaryColor: 0x7e22ce,
    secondaryColor: 0x4ade80,
    accentColor: 0xf97316,
    scale: 1.32,
    minSpawnSecond: 24,
    spawnWeight: 0.7,
  },
  zkug: {
    id: "zkug",
    name: "Zkug",
    isBoss: false,
    role: "skirmisher",
    baseHp: 30,
    speed: 4.0,
    damage: 11,
    radius: 0.7,
    xpValue: 4,
    scoreValue: 55,
    primaryColor: 0xb52639,
    secondaryColor: 0x0f172a,
    accentColor: 0x38bdf8,
    scale: 1.0,
    minSpawnSecond: 40,
    spawnWeight: 0.8,
    rangedCooldown: 3.1,
    rangedDistance: 13.5,
  },
  evostt: {
    ...stageBoss, id: "evostt", name: "Evostt", speed: 2.8, radius: 0.95, scale: 1.24,
    primaryColor: 0x47eda8, secondaryColor: 0x2b2651, accentColor: 0xeaff65,
  },
  lucas_podolski: {
    ...stageBoss, id: "lucas_podolski", name: "Lucas Podolski", speed: 3.88,
    primaryColor: 0x5b683d, secondaryColor: 0x2b3022, accentColor: 0xf3cb54,
  },
  shady: {
    ...stageBoss, id: "shady", name: "Shady", speed: 3.5,
    primaryColor: 0xaddefb, secondaryColor: 0x1d3051, accentColor: 0xd53149,
  },
  surskity: {
    ...stageBoss, id: "surskity", name: "Surskity", speed: 4,
    primaryColor: 0xff89bf, secondaryColor: 0x215785, accentColor: 0x1eefef,
  },
  morango: {
    id: "morango",
    name: "Morango",
    title: "Boss Final de São Luís",
    isBoss: true,
    role: "boss",
    baseHp: 1350,
    speed: 3.9,
    damage: 26,
    radius: 1.55,
    xpValue: 80,
    scoreValue: 5000,
    primaryColor: 0xe11d48,
    secondaryColor: 0x16a34a,
    accentColor: 0xfde047,
    scale: 2.55,
    minSpawnSecond: 9999,
    spawnWeight: 0,
  },
};

const roadHorde = ["fubass", "paraiba", "marcao", "evangelion", "zkug"] as const;
export const HORDE_BY_MAP: Record<MapId, readonly EnemyArchetypeId[]> = {
  ilha_avo_romeno: roadHorde,
  coronel_fabriciano: roadHorde,
  rio_de_janeiro: roadHorde,
  curitiba: roadHorde,
  sao_luis: ["fubass", "evangelion", "zkug", "pastor_binaldo", "tecladista"],
};

/** Curva de XP necessária por nível (ritmo estilo Vampire Survivors). */
export function xpRequiredForLevel(level: number): number {
  // Curva mais íngreme (inspirada no Vampire Survivors: custo cresce de forma linear+ a cada nível).
  // As primeiras duas escolhas chegam cedo para que o jogador monte sua combinação.
  const progress = Math.max(0, level - 1);
  return Math.round(8 + progress * 6 + progress ** 1.5 * 2.6 + Math.max(0, progress - 14) ** 2 * 1.58);
}
