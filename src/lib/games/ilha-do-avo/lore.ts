import { MAP_DEFINITIONS } from "./content";
import type { EnemyArchetypeId, MapId } from "./types";

// Texto jogável adaptado do documento original em docs/ovelhera-survivors/lore.json.
export const RUN_STORY = {
  subtitle: "A Vingança contra a Morango",
  motto: "Só de cantinho",
  opening: "Ovelhera largou as drogas por amor. Cruzou o país até São Luís, gastou o que tinha e ganhou só uns beijinhos e uma cadeira de cantinho. Aí veio a traição: um tecladista e o pastor Binaldo. Agora o chat virou Muro, os haters viraram horda, e só resta uma coisa: provar que boi também cobra.",
  defeat: "O Muro venceu desta vez.",
  victory: "A Morango caiu. Ovelhera voltou pra Minas sem beijinho, mas com a dignidade de volta. O boi cobrou.",
  endless: "Modo Infinito liberado! O Muro nunca acaba.",
};

export const OVELHERA = {
  start: "Só uma live rapidinha e já vou esticar as pernas.",
  level: "Eita, os bots estão contando como view!",
  hurt: "Isso é hater vindo do Muro, sô!",
  win: "Falei que te matava com um soco!",
  defeat: "Isso é tudo culpa do Muro, aquele grupo fascista!",
};

export const MORANGO_LINES = ["Ele tá lindo, mesmo com o cabelo lixo e com a barba torta", "Já chega, cabeça grávida"];

export const STAGE_STORY = {
  ilha_avo_romeno: {
    why: "Na ilha do avô romeno, Ovelhera volta aos dias da infância. No céu, Evostt viu uma ligação entre Naque e os Anunnaki. Vai sobrar até pro Sérgio Sacani.",
    bossAppear: "Maldito Sérgio Sacani! Isso é tudo mentira, você tá preso na Matrix!",
    bossDefeat: "Minha família tem brasão, você é aldeão!",
    dash: "Biluzada",
    burst: "Chuva de Conspiração",
  },
  coronel_fabriciano: {
    why: "De volta a Fabriciano, Ovelhera encontra o amigo de infância que esvaziou seu Discord. Podolski levou o chat inteiro para o Muro.",
    bossAppear: "Cadê todo mundo? Ah, é, tá tudo no Muro!",
    bossDefeat: "Uai, sô... perdi pro Ovelhera? Isso aí é pior que o Chelsea tomando de três!",
    dash: "Frieza do Palmer",
    burst: "Tijolada do Muro",
  },
  rio_de_janeiro: {
    why: "Ovelhera sempre arruma uma desculpa pra vir ao Rio. Dessa vez, Shady perdeu a paciência com o amigo mineiro.",
    bossAppear: "Ovelhera, seu porco! Você é um merda, nojento!",
    bossDefeat: "Tá bom, tá bom... mas pelo menos eu sou mais rico que você! E pelo menos o Flamengo tá ganhando!",
    dash: "Rage de Playboy",
    burst: "Herança do Vovô",
  },
  curitiba: {
    why: "Da última vez, Surskity chamou o Ovelhera pra Curitiba e transmitiu a vergonha ao vivo. A câmera já está ligada outra vez.",
    bossAppear: "Ovelha! Vem pra Curitiba de novo, ovelha! Prometo que eu não vou fazer aquilo de novo!",
    bossDefeat: "Cadê meus remédios, mamãe Nana?",
    dash: "Humilhação ao Vivo",
    burst: "Chuva de Venvance",
  },
  sao_luis: {
    why: "Foi aqui que o Ovelhera ficou só de cantinho. Agora o Tecladista e o pastor Binaldo protegem a Morango. Chegou a hora de acertar as contas.",
    bossAppear: "Gabriel, gordo maldito!",
    bossDefeat: "Você tá perdido na sua própria existência.",
    dash: "Aula de Beijo",
    burst: "Foguinho no Varão",
  },
} satisfies Record<MapId, Record<"why" | "bossAppear" | "bossDefeat" | "dash" | "burst", string>>;

export const FIELD_GUIDE: Record<EnemyArchetypeId, string> = {
  fubass: "Ninguém conhece o rosto desse hater da Paraíba. Chega correndo desde a primeira onda.",
  paraiba: "Era amigo íntimo do Ovelhera até a briga. Agora abre caminho na marra. Não vai até São Luís.",
  marcao: "O primo do Ovelhera resolve briga de família atirando pedras. Só aparece antes de São Luís.",
  evangelion: "O ex-moderador virou líder do Muro. Aguenta muito dano e rende bastante XP.",
  zkug: "O programador cansou de levar a culpa por tudo. Ataca de longe com erros de código.",
  pastor_binaldo: "Na igreja da Morango, em São Luís, o pastor recupera a vida dos haters próximos.",
  tecladista: "Só aparece em São Luís. Quando começa a tocar, a horda ao redor dele ganha velocidade.",
  evostt: "O conspiracionista de Niterói sobrevoa a ilha em seu disco voador. Cuidado com a Biluzada.",
  lucas_podolski: "Amigo de infância e fundador do Muro. O general de Fabriciano convoca reforços e lança tijolos.",
  shady: "O amigo carioca perde a cabeça no Rio. Desvie do chute marcado e da chuva de estrelas azuis.",
  surskity: "Em Curitiba, o streamer transforma a humilhação em conteúdo. Mantenha distância quando ele acelerar.",
  morango: "No acerto de contas em São Luís, a Morango ferve a Caranguejada, espalha foguinhos e alterna os golpes especiais dos quatro chefes anteriores.",
};

export function stageIntro(mapId: MapId) {
  const map = MAP_DEFINITIONS[mapId];
  const next = map.nextMapId && MAP_DEFINITIONS[map.nextMapId];
  return {
    mapId,
    kicker: `Fase ${map.order} · ${map.stateLabel}`,
    title: map.name,
    body: STAGE_STORY[mapId].why,
    objective: next
      ? `Derrote ${map.bossDisplayName} para abrir o portal para ${next.name}.`
      : "Derrote a Morango para concluir a campanha.",
  };
}
export type StageIntro = ReturnType<typeof stageIntro>;
