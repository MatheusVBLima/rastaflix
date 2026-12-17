import { challengeWeekOf } from "./challenge";

/**
 * Missões diárias. As três missões do dia saem da data (UTC), iguais para todos.
 * Uma missão está cumprida quando alguma partida verificada daquele dia a satisfaz,
 * então o progresso e as moedas de recompensa são calculados pelo histórico:
 * não há nada para "resgatar" nem para forjar.
 */
export interface MissionRun {
  created_at: string;
  verified?: boolean;
  mode?: string | null;
  kills: number;
  bosses_defeated: number;
  survival_seconds: number;
  difficulty?: string | null;
  challenge_week?: string | null;
  loadout?: { weapons: { id: string; evolved: boolean }[] } | null;
  stats?: {
    chestsOpened?: number;
    minibossesDefeated?: number;
    objectivesCompleted?: number;
    flawlessBosses?: number;
  } | null;
}

export interface MissionStatus {
  id: string;
  label: string;
  done: boolean;
  reward: number;
}

interface MissionRule {
  id: string;
  label: string;
  check(run: MissionRun): boolean;
}

export const MISSION_REWARD = 15;
const MISSIONS_PER_DAY = 3;

const POOL: MissionRule[] = [
  { id: "abates_400", label: "Abata 400 inimigos em uma partida", check: (run) => run.kills >= 400 },
  { id: "abates_900", label: "Abata 900 inimigos em uma partida", check: (run) => run.kills >= 900 },
  { id: "chefe", label: "Derrote um chefe", check: (run) => run.bosses_defeated >= 1 },
  { id: "dois_chefes", label: "Derrote dois chefes em uma partida", check: (run) => run.bosses_defeated >= 2 },
  { id: "objetivo", label: "Complete um objetivo de fase", check: (run) => (run.stats?.objectivesCompleted ?? 0) >= 1 },
  { id: "miniboss", label: "Derrote um miniboss", check: (run) => (run.stats?.minibossesDefeated ?? 0) >= 1 },
  { id: "baus", label: "Abra 2 baús em uma partida", check: (run) => (run.stats?.chestsOpened ?? 0) >= 2 },
  {
    id: "evolucao",
    label: "Termine uma partida com uma arma evoluída",
    check: (run) => (run.loadout?.weapons ?? []).some((w) => w.evolved),
  },
  {
    id: "dificil_5min",
    label: "Sobreviva 5 minutos no Difícil ou no Pesadelo",
    check: (run) => run.difficulty !== "normal" && Boolean(run.difficulty) && run.survival_seconds >= 300,
  },
  { id: "desafio", label: "Jogue o desafio semanal", check: (run) => Boolean(run.challenge_week) },
  { id: "dez_minutos", label: "Sobreviva 10 minutos em uma partida", check: (run) => run.survival_seconds >= 600 },
];

/** Dia (UTC) no formato AAAA-MM-DD. */
export function missionDay(date: Date | string = new Date()): string {
  return (typeof date === "string" ? new Date(date) : date).toISOString().slice(0, 10);
}

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** As missões de um dia: sempre as mesmas para a mesma data, sem repetição. */
export function missionsOf(day: string): MissionRule[] {
  // O conjunto anterior continua gerando exatamente as mesmas recompensas históricas.
  const remaining = day < "2026-12-17" ? [...POOL] : [...POOL, ...EXTRA_DAILY];
  const picked: MissionRule[] = [];
  let seed = hash(`missoes:${day}`);
  while (picked.length < MISSIONS_PER_DAY && remaining.length > 0) {
    seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) >>> 0;
    picked.push(remaining.splice(seed % remaining.length, 1)[0]!);
  }
  return picked;
}

// A continuação no infinito repete os números da campanha, então não conta de novo
const eligible = (run: MissionRun) => run.verified !== false && run.mode !== "endless";

export function missionStatus(allRuns: MissionRun[], day: string = missionDay()): MissionStatus[] {
  const runs = allRuns.filter((run) => eligible(run) && missionDay(run.created_at) === day);
  return missionsOf(day).map((mission) => ({
    id: mission.id,
    label: mission.label,
    done: runs.some((run) => mission.check(run)),
    reward: MISSION_REWARD,
  }));
}

/** Moedas de todas as missões já cumpridas no histórico. */
export function missionCoins(allRuns: MissionRun[]): number {
  const byDay = new Map<string, MissionRun[]>();
  for (const run of allRuns) {
    if (!eligible(run)) continue;
    const day = missionDay(run.created_at);
    byDay.set(day, [...(byDay.get(day) ?? []), run]);
  }
  let coins = 0;
  for (const [day, runs] of byDay) {
    coins += missionStatus(runs, day).filter((mission) => mission.done).length * MISSION_REWARD;
  }
  return coins;
}

const EXTRA_DAILY: MissionRule[] = [
  { id: "limpo", label: "Vença um chefe sem levar dano", check: (r) => !!r.stats?.flawlessBosses },
  { id: "dupla", label: "Evolua duas armas na mesma partida", check: (r) => (r.loadout?.weapons.filter(w => w.evolved).length ?? 0) >= 2 },
  { id: "tour", label: "Abra quatro baús e complete um objetivo", check: (r) =>
    (r.stats?.chestsOpened ?? 0) >= 4 && !!r.stats?.objectivesCompleted },
];

export function weeklyMissions(history: MissionRun[], week = challengeWeekOf()) {
  const runs = history.filter(r => eligible(r) && challengeWeekOf(new Date(r.created_at)) === week);
  const goals = [
    { label: "Abata 5.000 inimigos", goal: 5000, progress: runs.reduce((n, r) => n + r.kills, 0) },
    { label: "Vença cinco chefes", goal: 5, progress: runs.reduce((n, r) => n + r.bosses_defeated, 0) },
    { label: "Evolua três armas diferentes", goal: 3,
      progress: new Set(runs.flatMap(r => (r.loadout?.weapons ?? []).filter(w => w.evolved).map(w => w.id))).size },
  ];
  return goals.map(g => ({ ...g, progress: Math.min(g.goal, g.progress), done: g.progress >= g.goal, reward: 50 }));
}

export function weeklyRewards(history: MissionRun[]) {
  const weeks = new Map<string, MissionRun[]>();
  for (const run of history) {
    if (!eligible(run)) continue;
    const week = challengeWeekOf(new Date(run.created_at));
    if (week < "2026-W51") continue;
    if (!weeks.has(week)) weeks.set(week, []);
    weeks.get(week)!.push(run);
  }
  let reward = 0;
  for (const [week, runs] of weeks) {
    for (const goal of weeklyMissions(runs, week)) if (goal.done) reward += goal.reward;
  }
  return reward;
}
