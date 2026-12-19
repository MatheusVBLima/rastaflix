"use client";

import Link from "next/link";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Award, Check, ChevronDown, Circle, Crown, Flame, Lock, Shield, Skull, Sparkles, Swords, Timer, TriangleAlert, Trophy, UserRound } from "lucide-react";
import { toast } from "sonner";
import { buyGameSkin, buySkillNode } from "@/actions/gameScoreActions";
import { challengeWeekEnd } from "@/lib/games/ilha-do-avo/challenge";
import { formatSnacks, POINTS_PER_SUSHI, SKINS, startWeaponRequirement, SUSHI_PER_BRUTUS } from "@/lib/games/ilha-do-avo/collection";
import { MUTATOR_BY_ID, sanitizeMutators } from "@/lib/games/ilha-do-avo/mutators";
import { HEROES, restoreHero, TALENTS } from "@/lib/games/ilha-do-avo/progression";
import {
  computeSkillBonuses,
  SKILL_BRANCHES,
  SKILL_NODE_BY_ID,
  SKILL_TREE,
  type SkillBranchId,
  type SkillNodeId,
} from "@/lib/games/ilha-do-avo/skillTree";
import { LiveSnacks, SnackIllustration } from "./LiveSnacks";
import { SkillArt } from "./SkillArt";
import { useGameCareer } from "./useGameCareer";
import {
  DIFFICULTIES,
  EVOLUTIONS,
  MAP_DEFINITIONS,
  PASSIVE_DEFINITIONS,
  SYNERGIES,
  WEAPON_DEFINITIONS,
} from "@/lib/games/ilha-do-avo/content";
import { GAME_SLUG, type MapId, type PassiveId, type WeaponId } from "@/lib/games/ilha-do-avo/types";
import { queryKeys } from "@/lib/query-keys";
import type { GameBoard, GameCareer, GameScoreEntry } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { RunAnalysis } from "./RunAnalysis";

const BOARD_LABEL: Record<GameBoard, string> = {
  campaign: "Campanha",
  training: "Treino",
  endless: "Infinito",
  weekly: "Desafio semanal",
  speedrun: "Velocidade",
};

function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${String(mins).padStart(2, "0")}min`;
  return `${mins}min ${String(totalSeconds % 60).padStart(2, "0")}s`;
}

function formatClock(totalSeconds: number): string {
  return `${String(Math.floor(totalSeconds / 60)).padStart(2, "0")}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

function mapName(id?: string | null): string {
  return id && id in MAP_DEFINITIONS ? MAP_DEFINITIONS[id as MapId].name : "-";
}

function weaponName(id: string, evolved = false): string {
  if (!(id in WEAPON_DEFINITIONS)) return id;
  return evolved ? EVOLUTIONS[id as WeaponId].name : WEAPON_DEFINITIONS[id as WeaponId].name;
}

function passiveName(id: string): string {
  return id in PASSIVE_DEFINITIONS ? PASSIVE_DEFINITIONS[id as PassiveId].name : id;
}

function runBoardLabel(run: GameScoreEntry): string {
  if (run.challenge_week) return run.mode === "endless" ? "Semanal · Infinito" : BOARD_LABEL.weekly;
  if (run.start_map === "ilha_avo_romeno" && run.mode === "campaign") return BOARD_LABEL.campaign;
  if (run.start_map === "ilha_avo_romeno" && run.mode === "endless") return BOARD_LABEL.endless;
  if (run.mode === "endless") return "Treino · Infinito";
  return BOARD_LABEL.training;
}

function outcomeLabel(run: GameScoreEntry): { text: string; className: string } {
  if (run.outcome === "victory") return { text: "Vitória", className: "text-emerald-600 dark:text-emerald-400" };
  if (run.outcome === "abandoned") return { text: "Abandonada", className: "text-muted-foreground" };
  return { text: "Derrota", className: "text-rose-600 dark:text-rose-400" };
}

function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

type HistoryFilter = "all" | "victory" | "campaign" | "endless" | "weekly" | "hardplus";

const HISTORY_FILTERS: { id: HistoryFilter; label: string }[] = [
  { id: "all", label: "Todas" },
  { id: "victory", label: "Vitórias" },
  { id: "campaign", label: "Campanha" },
  { id: "endless", label: "Infinito" },
  { id: "weekly", label: "Semanal" },
  { id: "hardplus", label: "Difícil+" },
];

function matchesHistoryFilter(run: GameScoreEntry, filter: HistoryFilter): boolean {
  if (filter === "all") return true;
  if (filter === "victory") return run.outcome === "victory";
  if (filter === "campaign") return run.mode === "campaign" && run.start_map === "ilha_avo_romeno" && !run.challenge_week;
  if (filter === "endless") return run.mode === "endless";
  if (filter === "weekly") return Boolean(run.challenge_week);
  return run.difficulty === "hard" || run.difficulty === "nightmare";
}

function RunRow({ run }: { run: GameScoreEntry }) {
  const outcome = outcomeLabel(run);
  const weapons = run.loadout?.weapons ?? [];
  const passives = run.loadout?.passives ?? [];
  const mutators = sanitizeMutators(run.stats?.mutators);
  const skillsCount = run.stats?.skills?.length ?? 0;
  const triggeredSynergies = (run.stats?.synergiesTriggered ?? [])
    .map((id) => SYNERGIES.find((s) => s.id === id))
    .filter((s): s is (typeof SYNERGIES)[number] => Boolean(s));
  return (
    <details className="group border-b last:border-b-0">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted/30 [&::-webkit-details-marker]:hidden">
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium">
            <span className={outcome.className}>{outcome.text}</span>
            <span className="text-muted-foreground">·</span>
            <span className="truncate">{mapName(run.reached_map)}</span>
            <Badge variant="outline" className="text-[10px]">
              {runBoardLabel(run)}
            </Badge>
            {run.difficulty && run.difficulty !== "normal" && (
              <Badge variant="outline" className="text-[10px]">
                {DIFFICULTIES[run.difficulty].label}
              </Badge>
            )}
            {mutators.length > 0 && (
              <Badge variant="outline" className="border-purple-500/40 text-[10px] text-purple-600 dark:text-purple-400">
                <Flame className="mr-0.5 size-2.5" aria-hidden />
                {mutators.length} {mutators.length === 1 ? "mutador" : "mutadores"}
              </Badge>
            )}
            {run.verified === false && (
              <Badge variant="outline" className="border-amber-500/50 text-[10px] text-amber-600 dark:text-amber-400">
                Fora do ranking
              </Badge>
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            {new Date(run.created_at).toLocaleDateString("pt-BR", {
              day: "2-digit",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        </div>
        <span className="hidden items-center gap-1 text-xs tabular-nums text-muted-foreground sm:inline-flex">
          <Timer className="size-3.5" aria-hidden />
          {formatClock(run.survival_seconds)}
        </span>
        <span className="hidden items-center gap-1 text-xs tabular-nums text-muted-foreground sm:inline-flex">
          <Skull className="size-3.5" aria-hidden />
          {run.kills}
        </span>
        <span className="w-20 text-right font-display font-semibold tabular-nums">
          {run.score.toLocaleString("pt-BR")}
        </span>
      </summary>
      <div className="space-y-3 bg-muted/20 px-4 py-3 pl-11 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium">
            {HEROES[restoreHero(run.stats?.hero)].name} · {TALENTS[run.stats?.talent ?? "neutro"]?.name}
          </p>
          {skillsCount > 0 && (
            <Badge variant="outline" className="text-[11px] tabular-nums">
              Árvore: {skillsCount}/12
            </Badge>
          )}
        </div>
        {mutators.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {mutators.map((id) => {
              const m = MUTATOR_BY_ID[id];
              return (
                <Badge key={id} variant="outline" className="text-[11px]" style={{ borderColor: m.color, color: m.color }}>
                  {m.name} (+{m.sushiBonusPct}%)
                </Badge>
              );
            })}
          </div>
        )}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
          <div>
            <dt className="text-xs text-muted-foreground">Começou em</dt>
            <dd className="font-medium">{mapName(run.start_map)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Nível</dt>
            <dd className="font-medium tabular-nums">{run.level_reached}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Chefes derrotados</dt>
            <dd className="font-medium tabular-nums">{run.bosses_defeated}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">
              {run.outcome === "defeat" ? "Derrotado por" : "Como terminou"}
            </dt>
            <dd className="font-medium">{run.defeated_by || "-"}</dd>
          </div>
        </dl>
        {(weapons.length > 0 || passives.length > 0) && (
          <div className="flex flex-wrap gap-1.5">
            {weapons.map((w) => (
              <Badge key={w.id} variant={w.evolved ? "default" : "secondary"} className="gap-1 tabular-nums">
                {w.id in WEAPON_DEFINITIONS && <SkillArt id={w.id as WeaponId} className="size-3.5 shrink-0" />}
                {weaponName(w.id, w.evolved)}
                {!w.evolved && ` Nv.${w.level}`}
              </Badge>
            ))}
            {passives.map((p) => (
              <Badge key={p.id} variant="outline" className="gap-1 tabular-nums">
                {p.id in PASSIVE_DEFINITIONS && <SkillArt id={p.id as PassiveId} className="size-3.5 shrink-0" />}
                {passiveName(p.id)} Nv.{p.level}
              </Badge>
            ))}
          </div>
        )}
        {triggeredSynergies.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {triggeredSynergies.map((syn) => (
              <Badge key={syn.id} variant="outline" className="text-[11px]" style={{ borderColor: syn.color, color: syn.color }}>
                ✦ {syn.name}
              </Badge>
            ))}
          </div>
        )}
        <RunAnalysis stats={run.stats} loadout={run.loadout} />
      </div>
    </details>
  );
}

function CareerBody({ career }: { career: GameCareer }) {
  const { totals, best, season, personalStats, difficultyRewards } = career;
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");
  const topScore = Math.max(best.campaign?.score ?? 0, best.training?.score ?? 0, best.endless?.score ?? 0);
  const favorite = career.favoriteWeapons[0];
  const filteredRuns = career.recentRuns.filter((run) => matchesHistoryFilter(run, historyFilter));
  const trendMax = Math.max(1, ...(personalStats?.recentTrend.map((p) => p.score) ?? [1]));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Melhor pontuação"
          value={topScore.toLocaleString("pt-BR")}
          hint={
            best.campaign
              ? `Campanha: ${best.campaign.score.toLocaleString("pt-BR")}`
              : "Ainda sem campanha oficial"
          }
        />
        <StatTile
          label="Campanhas vencidas"
          value={String(totals.campaignVictories)}
          hint={`Mais longe: ${mapName(career.furthestMap)}`}
        />
        <StatTile
          label="Tempo jogado"
          value={formatDuration(totals.playSeconds)}
          hint={`${totals.runs} ${totals.runs === 1 ? "partida" : "partidas"}`}
        />
        <StatTile
          label="Chefes derrotados"
          value={String(totals.bossesDefeated)}
          hint={`${totals.kills.toLocaleString("pt-BR")} abates`}
        />
      </div>

      {season && (
        <section className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium tracking-wide text-amber-600 uppercase dark:text-amber-400">
                Temporada {season.season.number} · {season.season.name}
              </p>
              <p className="text-xs text-muted-foreground">{season.season.subtitle}</p>
            </div>
            <div className="flex items-center gap-2">
              {season.tier ? (
                <Badge style={{ borderColor: season.tier.color, color: season.tier.color }} variant="outline" className="font-semibold">
                  <Trophy className="mr-1 size-3" aria-hidden />
                  {season.tier.name}
                </Badge>
              ) : (
                <Badge variant="outline">Sem patente ainda</Badge>
              )}
              <Badge variant="secondary" className="tabular-nums">
                {season.season.daysLeft === 1 ? "1 dia restante" : `${season.season.daysLeft} dias restantes`}
              </Badge>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
            <span>Partidas: <strong className="text-foreground">{season.runsCount}</strong></span>
            <span>Vitórias oficiais: <strong className="text-foreground">{season.victories}</strong></span>
            <span>Melhor da temporada: <strong className="text-foreground">{season.bestScore.toLocaleString("pt-BR")}</strong></span>
            {season.nextTier && (
              <span className="ml-auto">
                Próxima patente (<strong className="text-foreground">{season.nextTier.name}</strong>): {season.nextTier.requirement}
              </span>
            )}
          </div>
        </section>
      )}

      {difficultyRewards && difficultyRewards.length > 0 && (
        <section className="rounded-xl border bg-card p-4">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Recompensas por zerar a campanha oficial
          </p>
          <ul className="mt-2.5 grid gap-2 sm:grid-cols-3">
            {difficultyRewards.map((item) => (
              <li
                key={item.difficulty}
                className={cn(
                  "rounded-lg border p-3",
                  item.unlocked ? "border-emerald-500/45 bg-emerald-500/5" : "opacity-75"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase text-muted-foreground">
                    {DIFFICULTIES[item.difficulty].label}
                  </span>
                  {item.unlocked ? (
                    <Badge variant="secondary" className="gap-1 text-[10px]">
                      <Check className="size-3" aria-hidden />
                      Concluída
                    </Badge>
                  ) : (
                    <Lock className="size-3.5 text-muted-foreground" aria-label="Pendente" />
                  )}
                </div>
                <p className="mt-1 text-sm font-semibold">{item.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{item.rewardDetail}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {personalStats && (
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Estatísticas detalhadas
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border bg-muted/15 p-3">
              <p className="text-[11px] font-medium uppercase text-muted-foreground">DPS médio na carreira</p>
              <p className="mt-1 font-display text-xl font-bold tabular-nums">
                {personalStats.averageDps > 0 ? `${personalStats.averageDps.toLocaleString("pt-BR")} /s` : "-"}
              </p>
            </div>
            <div className="rounded-lg border bg-muted/15 p-3">
              <p className="text-[11px] font-medium uppercase text-muted-foreground">Arma mais letal</p>
              {personalStats.deadliestWeapon ? (
                <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold tabular-nums">
                  {personalStats.deadliestWeapon.id in WEAPON_DEFINITIONS && (
                    <SkillArt id={personalStats.deadliestWeapon.id as WeaponId} className="size-4 shrink-0" />
                  )}
                  {weaponName(personalStats.deadliestWeapon.id)} ·{" "}
                  {personalStats.deadliestWeapon.totalDamage.toLocaleString("pt-BR")} dano
                </p>
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">-</p>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-right text-xs tabular-nums">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-1.5 text-left">Dificuldade</th>
                  <th>Partidas</th>
                  <th>Vitórias</th>
                  <th>Taxa</th>
                  <th>Melhor pontuação</th>
                  <th>Mais rápida</th>
                </tr>
              </thead>
              <tbody>
                {personalStats.byDifficulty.map((row) => (
                  <tr key={row.id} className="border-t">
                    <th className="py-1.5 pr-3 text-left font-medium">{DIFFICULTIES[row.id].label}</th>
                    <td>{row.runs}</td>
                    <td>{row.victories}</td>
                    <td>{row.runs > 0 ? `${Math.round(row.winRate * 100)}%` : "-"}</td>
                    <td>{row.bestScore > 0 ? row.bestScore.toLocaleString("pt-BR") : "-"}</td>
                    <td>{row.fastestVictorySeconds !== null ? formatClock(row.fastestVictorySeconds) : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {personalStats.recentTrend.length >= 2 && (
            <div>
              <p className="mb-1.5 text-[11px] font-medium uppercase text-muted-foreground">
                Tendência das últimas {personalStats.recentTrend.length} partidas
              </p>
              <div className="flex h-16 items-end gap-1.5 rounded-lg border bg-muted/15 px-2.5 py-2" aria-label="Evolução de pontuação">
                {personalStats.recentTrend.map((pt, idx) => {
                  const pct = Math.max(10, Math.round((pt.score / trendMax) * 100));
                  return (
                    <div key={`${pt.createdAt}-${idx}`} className="flex h-full flex-1 flex-col justify-end">
                      <div
                        title={`${pt.score.toLocaleString("pt-BR")} pts`}
                        className={cn(
                          "w-full rounded-t transition-all",
                          pt.outcome === "victory" ? "bg-emerald-500" : "bg-amber-400/80"
                        )}
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {career.progress && (
        <section>
          <h3 className="text-sm font-medium">Desempenho por fase</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full whitespace-nowrap text-right text-xs tabular-nums">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="py-2 text-left">Fase</th>
                  <th>Visitas</th>
                  <th>Vitórias</th>
                  <th>Derrotas</th>
                  <th>Saídas</th>
                  {personalStats && <th>Recorde pts</th>}
                  {personalStats && <th>Recorde abates</th>}
                </tr>
              </thead>
              <tbody>
                {career.progress.stages.map((stage) => {
                  const rec = personalStats?.stageRecords.find((r) => r.id === stage.id);
                  return (
                    <tr className="border-t" key={stage.id}>
                      <th className="py-2 pr-3 text-left font-medium">{mapName(stage.id)}</th>
                      <td>{stage.visits}</td>
                      <td>{stage.victories}</td>
                      <td>{stage.defeats}</td>
                      <td>{stage.abandoned}</td>
                      {personalStats && <td>{rec && rec.bestScore > 0 ? rec.bestScore.toLocaleString("pt-BR") : "-"}</td>}
                      {personalStats && <td>{rec && rec.bestKills > 0 ? rec.bestKills.toLocaleString("pt-BR") : "-"}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <h3 className="mt-3 text-sm font-medium">Medalhas de temporada</h3>
          <p className="text-xs text-muted-foreground">Vença a campanha oficial para ganhar a medalha do mês.</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {career.progress.medals.map(month => (
              <span key={month} className="rounded-full bg-amber-500/15 px-2 py-1 text-xs font-semibold">
                🏅 {month.split("-").reverse().join("/")}
              </span>
            ))}
          </div>
        </section>
      )}

      {favorite && (
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Armas mais usadas</p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {career.favoriteWeapons.slice(0, 6).map((w) => (
              <li key={w.id}>
                <Badge variant="secondary" className="tabular-nums">
                  {weaponName(w.id)} · {w.runs}×
                  {w.evolvedRuns > 0 && (
                    <span className="ml-1 inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                      <Crown className="size-3" aria-hidden />
                      {w.evolvedRuns}
                    </span>
                  )}
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-xl border bg-card p-4">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Conquistas · {career.achievements.filter((a) => a.unlocked).length} de {career.achievements.length}
        </p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {career.achievements.map((a) => (
            <li
              key={a.id}
              className={cn(
                "flex items-start gap-2.5 rounded-lg border p-2.5",
                a.unlocked ? "border-amber-500/40 bg-amber-500/5" : "opacity-70"
              )}
            >
              {a.unlocked ? (
                <Award className="mt-0.5 size-4 shrink-0 text-amber-500" aria-label="Conquistada" />
              ) : (
                <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Bloqueada" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{a.name}</p>
                <p className="text-xs text-muted-foreground">{a.description}</p>
                {!a.unlocked && a.goal > 1 && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1 flex-1 rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${(a.progress / a.goal) * 100}%` }}
                      />
                    </div>
                    <span className="text-[11px] tabular-nums text-muted-foreground">
                      {a.progress}/{a.goal}
                    </span>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
          <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
            Histórico de builds · {filteredRuns.length}
          </p>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar partidas">
            {HISTORY_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={historyFilter === f.id}
                onClick={() => setHistoryFilter(f.id)}
                className={cn(
                  "rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                  historyFilter === f.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-background/70 text-muted-foreground hover:text-foreground"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        {filteredRuns.length > 0 ? (
          filteredRuns.map((run) => <RunRow key={run.id} run={run} />)
        ) : (
          <p className="px-4 py-6 text-center text-xs text-muted-foreground">
            Nenhuma partida recente corresponde a esse filtro.
          </p>
        )}
      </div>
    </div>
  );
}

const BRANCH_STYLE: Record<SkillBranchId, { border: string; bg: string; text: string; line: string; Icon: typeof Swords }> = {
  ataque: {
    border: "border-rose-500/45",
    bg: "bg-rose-500/10",
    text: "text-rose-500 dark:text-rose-400",
    line: "bg-rose-500/60",
    Icon: Swords,
  },
  sobrevivencia: {
    border: "border-emerald-500/45",
    bg: "bg-emerald-500/10",
    text: "text-emerald-600 dark:text-emerald-400",
    line: "bg-emerald-500/60",
    Icon: Shield,
  },
  caos: {
    border: "border-amber-500/45",
    bg: "bg-amber-500/10",
    text: "text-amber-600 dark:text-amber-400",
    line: "bg-amber-500/60",
    Icon: Sparkles,
  },
};

const TIER_ROMAN = ["I", "II", "III", "IV"] as const;

function activeBonusPills(skillNodes: readonly SkillNodeId[]): string[] {
  const b = computeSkillBonuses(skillNodes);
  const pills: string[] = [];
  if (b.damageMult > 1) pills.push(`+${Math.round((b.damageMult - 1) * 100)}% dano`);
  if (b.critChance > 0) pills.push(`+${Math.round(b.critChance * 100)}% crítico`);
  if (b.bossDamageMult > 1) pills.push(`+${Math.round((b.bossDamageMult - 1) * 100)}% dano em chefes/elites`);
  if (b.cooldownMult < 1) pills.push(`-${Math.round((1 - b.cooldownMult) * 100)}% recarga`);
  if (b.bonusMaxHp > 0) pills.push(`+${b.bonusMaxHp} HP máx.`);
  if (b.moveSpeedMult > 1) pills.push(`+${Math.round((b.moveSpeedMult - 1) * 100)}% velocidade`);
  if (b.damageTakenMult < 1) pills.push(`-${Math.round((1 - b.damageTakenMult) * 100)}% dano recebido · +${b.bonusInvuln.toFixed(2).replace(".", ",")}s invuln.`);
  if (b.hasRevive) pills.push("1× revive (40% HP)");
  if (b.pickupRangeMult > 1) pills.push(`+${Math.round((b.pickupRangeMult - 1) * 100)}% coleta`);
  if (b.bonusRerolls > 0) pills.push(`+${b.bonusRerolls} sorteio / +${b.bonusBanishes} ban.`);
  if (b.lanchassoMult > 1) pills.push(`+${Math.round((b.lanchassoMult - 1) * 100)}% Sushis`);
  if (b.extraChoices > 0) pills.push(`${3 + b.extraChoices} cartas · +${Math.round((b.synergyEvoMult - 1) * 100)}% evo/sinergia`);
  return pills;
}

function Collection({
  career,
  skinId,
  onSelectSkin,
}: {
  career: GameCareer;
  skinId: string;
  onSelectSkin: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const [buying, setBuying] = useState<string | null>(null);
  const { coins, ownedSkins, skillNodes = [], startWeapons, bestiary, missions } = career.collection;
  const activePills = activeBonusPills(skillNodes);

  const buy = async (id: string) => {
    setBuying(`skin:${id}`);
    try {
      const res = await buyGameSkin(GAME_SLUG, id);
      if (res.success) {
        toast.success(res.message ?? "Visual liberado!");
        await queryClient.invalidateQueries({ queryKey: queryKeys.games.all });
        onSelectSkin(id);
      } else {
        toast.error(res.message ?? "Não foi possível comprar.");
      }
    } catch {
      toast.error("Sem conexão. Tente de novo.");
    } finally {
      setBuying(null);
    }
  };

  const unlockSkill = async (id: SkillNodeId) => {
    setBuying(`skill:${id}`);
    try {
      const res = await buySkillNode(GAME_SLUG, id);
      if (res.success) {
        toast.success(res.message ?? "Habilidade desbloqueada!");
        await queryClient.invalidateQueries({ queryKey: queryKeys.games.all });
      } else {
        toast.error(res.message ?? "Não foi possível desbloquear.");
      }
    } catch {
      toast.error("Sem conexão. Tente de novo.");
    } finally {
      setBuying(null);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/25 bg-amber-400/5 p-3">
        <div>
          <h3 className="font-display text-base font-bold">Lanchaços da live</h3>
          <p className="text-xs text-muted-foreground">
            A cada {POINTS_PER_SUSHI.toLocaleString("pt-BR")} pontos por partida, você ganha 1 Sushi.
            {" "}{SUSHI_PER_BRUTUS} Sushis viram 1 Brutus automaticamente.
          </p>
        </div>
        <div className="text-sm font-bold">
          <span className="sr-only">Saldo disponível</span>
          <LiveSnacks amount={coins.balance} large />
          <p className="text-xs font-normal text-muted-foreground">Total ganho na carreira · {formatSnacks(coins.earned)}</p>
        </div>
      </div>

      <div>
        <p className="text-sm font-medium">Missões de hoje</p>
        <p className="text-xs text-muted-foreground">
          Os lanches entram no saldo ao cumprir a missão. As missões mudam às 21h (horário de Brasília).
        </p>
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-3">
          {missions.map((mission) => (
            <li
              key={mission.id}
              className={cn(
                "flex items-start gap-2 rounded-lg border px-2.5 py-2 text-sm",
                mission.done && "border-emerald-500/40 bg-emerald-500/5"
              )}
            >
              {mission.done ? (
                <Check className="mt-0.5 size-4 shrink-0 text-emerald-500" aria-label="Cumprida" />
              ) : (
                <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Pendente" />
              )}
              <span className="min-w-0 flex-1">
                {mission.label}
                <span className="mt-1 flex items-center gap-1 text-xs font-semibold">
                  + <LiveSnacks amount={mission.reward} />
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {career.collection.weekly && (
        <section>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-medium">Missões da semana</h3>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              Reinicia em {Math.max(1, Math.ceil((challengeWeekEnd().getTime() - Date.now()) / 86_400_000))}d
            </span>
          </div>
          <p className="text-xs text-muted-foreground">Acumule progresso até domingo às 21h (Brasília). O infinito fica de fora.</p>
          <ul className="mt-2 grid gap-2 sm:grid-cols-3">
            {career.collection.weekly.map(goal => (
              <li key={goal.label} className="grid content-between gap-2 rounded-lg border p-2.5 text-sm">
                <span>{goal.done && "✓ "}{goal.label}</span>
                <progress aria-label={goal.label} value={goal.progress} max={goal.goal} className="h-1.5 w-full accent-emerald-500" />
                <div className="flex items-center justify-between text-xs">
                  <span>{goal.progress} / {goal.goal}</span>
                  <span className="flex items-center gap-1">+ <LiveSnacks amount={goal.reward} /></span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="arvore-habilidades-title" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 id="arvore-habilidades-title" className="text-sm font-semibold">
              Árvore de habilidades · {skillNodes.length}/{SKILL_TREE.length}
            </h3>
            <p className="text-xs text-muted-foreground">
              Melhorias permanentes para Campanha, Treino e Infinito (desativadas no Desafio Semanal e na Maratona).
            </p>
          </div>
        </div>

        <div className="rounded-lg border bg-muted/20 px-3 py-2">
          <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Bônus ativos</p>
          {activePills.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {activePills.map((pill) => (
                <Badge key={pill} variant="secondary" className="text-[11px] font-medium">
                  {pill}
                </Badge>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">
              Desbloqueie nós com seus Lanchaços para acumular bônus permanentes entre partidas.
            </p>
          )}
        </div>

        <div className="grid gap-3 lg:grid-cols-3">
          {SKILL_BRANCHES.map((branch) => {
            const style = BRANCH_STYLE[branch.id];
            const BranchIcon = style.Icon;
            const nodes = SKILL_TREE.filter((node) => node.branch === branch.id);
            const branchOwned = nodes.filter((node) => skillNodes.includes(node.id)).length;
            return (
              <div key={branch.id} className="rounded-xl border bg-muted/10 p-3">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BranchIcon className={cn("size-4 shrink-0", style.text)} aria-hidden />
                    <div>
                      <p className="text-sm font-semibold leading-tight">{branch.name}</p>
                      <p className="text-[11px] text-muted-foreground">{branch.subtitle}</p>
                    </div>
                  </div>
                  <Badge variant="outline" className="shrink-0 tabular-nums text-[11px]">
                    {branchOwned}/{nodes.length}
                  </Badge>
                </div>

                <ol className="flex flex-col">
                  {nodes.map((node, index) => {
                    const owned = skillNodes.includes(node.id);
                    const prereqMet = !node.requires || skillNodes.includes(node.requires);
                    const canAfford = coins.balance >= node.cost;
                    const prereqName = node.requires ? SKILL_NODE_BY_ID[node.requires].name : null;
                    const isUnlocking = buying === `skill:${node.id}`;
                    return (
                      <li key={node.id} className="flex flex-col">
                        {index > 0 && (
                          <span
                            aria-hidden
                            className={cn(
                              "mx-auto h-3 w-0.5 transition-colors",
                              prereqMet ? style.line : "bg-border"
                            )}
                          />
                        )}
                        <div
                          className={cn(
                            "rounded-lg border p-2.5 transition-colors",
                            owned
                              ? cn(style.border, style.bg)
                              : prereqMet
                                ? "border-border bg-card"
                                : "border-border/60 bg-muted/20 opacity-70"
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className={cn("text-[10px] font-bold tracking-wider uppercase", style.text)}>
                                Nível {TIER_ROMAN[node.tier - 1]}
                              </span>
                              <p className="text-sm font-semibold leading-tight">{node.name}</p>
                            </div>
                            {owned ? (
                              <Badge variant="secondary" className="shrink-0 gap-1 text-[10px]">
                                <Check className="size-3" aria-hidden />
                                Ativa
                              </Badge>
                            ) : !prereqMet ? (
                              <Lock className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-label="Bloqueada" />
                            ) : null}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{node.detail}</p>
                          {!owned && (
                            <div className="mt-2">
                              {prereqMet ? (
                                <Button
                                  size="sm"
                                  className="w-full"
                                  onClick={() => void unlockSkill(node.id)}
                                  disabled={buying !== null || !canAfford}
                                >
                                  {isUnlocking ? (
                                    "Desbloqueando..."
                                  ) : (
                                    <>Desbloquear · <LiveSnacks amount={node.cost} /></>
                                  )}
                                </Button>
                              ) : (
                                <p className="text-[11px] font-medium text-muted-foreground">
                                  Requer: {prereqName} · <span className="tabular-nums">{formatSnacks(node.cost)}</span>
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            );
          })}
        </div>
      </section>

      <div>
        <p className="text-sm font-medium">Visuais do Ovelhera</p>
        <p className="text-xs text-muted-foreground">Só mudam a aparência. Nenhum dá vantagem.</p>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {SKINS.map((skin) => {
            const owned = ownedSkins.includes(skin.id);
            const equipped = skinId === skin.id;
            return (
              <li key={skin.id} className={cn("rounded-lg border p-2.5", equipped && "border-primary bg-primary/5")}>
                <div className="flex items-center gap-2">
                  <span
                    className="size-5 shrink-0 rounded-full border"
                    style={{ background: skinSwatch(skin.shirt) }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{skin.name}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{skin.description}</p>
                <div className="mt-2">
                  {equipped ? (
                    <Badge variant="secondary">Em uso</Badge>
                  ) : owned ? (
                    <Button size="sm" variant="outline" onClick={() => onSelectSkin(skin.id)}>
                      Usar
                    </Button>
                  ) : skin.earnedBy === "nightmare" ? (
                    <Badge variant="outline" className="gap-1 text-[11px] opacity-80">
                      <Lock className="size-3" aria-hidden />
                      Zere no Pesadelo
                    </Badge>
                  ) : (
                    <Button
                      size="sm"
                      onClick={() => void buy(skin.id)}
                      disabled={buying !== null || coins.balance < skin.cost}
                    >
                      {buying === `skin:${skin.id}` ? "Comprando..." : <>Comprar · <LiveSnacks amount={skin.cost} /></>}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <p className="text-sm font-medium">Armas iniciais</p>
        <p className="text-xs text-muted-foreground">
          Descubra a evolução da arma para começar com ela. Em Preparar partida, escolha o Ovelhera clássico e a arma inicial.
        </p>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {(Object.keys(WEAPON_DEFINITIONS) as WeaponId[]).map((id) => {
            const unlocked = startWeapons.includes(id);
            return (
              <li key={id} className="max-w-full">
                <Badge variant={unlocked ? "secondary" : "outline"} className={cn("max-w-full whitespace-normal", !unlocked && "opacity-70")}>
                  {!unlocked && <Lock className="mr-1 size-3" aria-hidden />}
                  {WEAPON_DEFINITIONS[id].name}
                  {!unlocked && <span className="ml-1 font-normal">· {startWeaponRequirement(id)}</span>}
                </Badge>
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <p className="text-sm font-medium">
          Registro de inimigos · {bestiary.filter((b) => b.discovered).length} de {bestiary.length}
        </p>
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {bestiary.map((entry) => (
            <li
              key={entry.id}
              className={cn("rounded-lg border px-2.5 py-1.5 text-sm", !entry.discovered && "opacity-60")}
            >
              <span className="font-medium">{entry.discovered ? entry.name : "???"}</span>
              <span className="block text-xs text-muted-foreground">
                {entry.kind === "chefe"
                  ? `Chefe · ${entry.discovered ? entry.place : "não encontrado"}${entry.defeated ? " · derrotado" : ""}`
                  : entry.discovered
                    ? "Inimigo comum"
                    : "Ainda não te acertou"}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Cor aproximada da camiseta com o visual aplicado (a textura original é amarela). */
function skinSwatch(tint: number): string {
  const base = [0xf2, 0xc2, 0x3a];
  const channels = [(tint >> 16) & 255, (tint >> 8) & 255, tint & 255].map((c, i) => Math.round((c / 255) * base[i]!));
  return `rgb(${channels.join(",")})`;
}

export function PlayerCareer({
  userId,
  isLoaded,
  skinId,
  onSelectSkin,
}: {
  userId?: string | null;
  isLoaded: boolean;
  skinId: string;
  onSelectSkin: (id: string) => void;
}) {
  const { data, isLoading, isError, refetch, isFetching } = useGameCareer(userId);

  return (
    <section aria-labelledby="carreira-title" className="space-y-4">
      <div className="flex items-center gap-2.5">
        <UserRound className="size-5 text-primary" aria-hidden />
        <h2 id="carreira-title" className="font-display text-2xl font-semibold tracking-tight">
          Minha carreira
        </h2>
      </div>

      {!isLoaded || (userId && isLoading) ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true" aria-label="Carregando carreira">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : !userId ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border bg-card px-6 py-8 text-center">
          <SnackIllustration />
          <p className="font-medium">Entre para ganhar os lanchaços da live</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Guarde seu histórico, dispute o ranking e ganhe Sushi e Brutus para liberar visuais do Ovelhera.
          </p>
          <Button asChild size="sm">
            <Link href="/sign-in">Entrar</Link>
          </Button>
        </div>
      ) : isError || !data ? (
        <div className={cn("flex flex-col items-center gap-3 rounded-xl border bg-card px-6 py-8 text-center")}>
          <TriangleAlert className="size-7 text-amber-500" aria-hidden />
          <p className="font-medium">Não foi possível carregar sua carreira</p>
          <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching}>
            {isFetching ? "Tentando..." : "Tentar de novo"}
          </Button>
        </div>
      ) : (
        <>
          {data.recentRuns.length > 0 ? (
            <CareerBody career={data} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Seu histórico começa quando você terminar a primeira partida. A maratona é um treino sem registro.
            </p>
          )}
          <Collection career={data} skinId={skinId} onSelectSkin={onSelectSkin} />
        </>
      )}
    </section>
  );
}
