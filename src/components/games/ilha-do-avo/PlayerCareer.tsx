"use client";

import Link from "next/link";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Award, Check, ChevronDown, Circle, Coins, Crown, Lock, Skull, Timer, TriangleAlert, UserRound } from "lucide-react";
import { toast } from "sonner";
import { buyGameSkin } from "@/actions/gameScoreActions";
import { SKINS, startWeaponRequirement } from "@/lib/games/ilha-do-avo/collection";
import { useGameCareer } from "./useGameCareer";
import {
  DIFFICULTIES,
  EVOLUTIONS,
  MAP_DEFINITIONS,
  PASSIVE_DEFINITIONS,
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

function boardOf(run: GameScoreEntry): GameBoard {
  if (run.challenge_week) return "weekly";
  if (run.start_map === "ilha_avo_romeno" && run.mode === "campaign") return "campaign";
  if (run.start_map === "ilha_avo_romeno" && run.mode === "endless") return "endless";
  return "training";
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

function RunRow({ run }: { run: GameScoreEntry }) {
  const outcome = outcomeLabel(run);
  const weapons = run.loadout?.weapons ?? [];
  const passives = run.loadout?.passives ?? [];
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
              {BOARD_LABEL[boardOf(run)]}
            </Badge>
            {run.difficulty && run.difficulty !== "normal" && (
              <Badge variant="outline" className="text-[10px]">
                {DIFFICULTIES[run.difficulty].label}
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
              <Badge key={w.id} variant={w.evolved ? "default" : "secondary"} className="tabular-nums">
                {weaponName(w.id, w.evolved)}
                {!w.evolved && ` Nv.${w.level}`}
              </Badge>
            ))}
            {passives.map((p) => (
              <Badge key={p.id} variant="outline" className="tabular-nums">
                {passiveName(p.id)} Nv.{p.level}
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
  const { totals, best } = career;
  const topScore = Math.max(best.campaign?.score ?? 0, best.training?.score ?? 0, best.endless?.score ?? 0);
  const favorite = career.favoriteWeapons[0];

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
        <p className="border-b bg-muted/40 px-4 py-2.5 text-xs font-medium tracking-wider text-muted-foreground uppercase">
          Últimas partidas
        </p>
        {career.recentRuns.map((run) => (
          <RunRow key={run.id} run={run} />
        ))}
      </div>
    </div>
  );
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
  const { coins, ownedSkins, startWeapons, bestiary, missions } = career.collection;

  const buy = async (id: string) => {
    setBuying(id);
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

  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Coleção</p>
        <p className="inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums">
          <Coins className="size-4 text-amber-500" aria-hidden />
          {coins.balance.toLocaleString("pt-BR")} moedas
          <span className="text-xs font-normal text-muted-foreground">
            (1 a cada mil pontos, mais missões · {coins.earned.toLocaleString("pt-BR")} ganhas)
          </span>
        </p>
      </div>

      <div>
        <p className="text-sm font-medium">Missões de hoje</p>
        <p className="text-xs text-muted-foreground">
          Valem moedas assim que uma partida do dia as cumpre. Trocam todo dia às 21h (horário de Brasília).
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
                <span className="block text-xs text-muted-foreground tabular-nums">+{mission.reward} moedas</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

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
                  ) : (
                    <Button
                      size="sm"
                      onClick={() => void buy(skin.id)}
                      disabled={buying !== null || coins.balance < skin.cost}
                    >
                      {buying === skin.id ? "Comprando..." : `Comprar · ${skin.cost}`}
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
          Descobrir a evolução de uma arma libera começar a partida com ela. Escolha na tela inicial do jogo.
        </p>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {(Object.keys(WEAPON_DEFINITIONS) as WeaponId[]).map((id) => {
            const unlocked = startWeapons.includes(id);
            return (
              <li key={id}>
                <Badge variant={unlocked ? "secondary" : "outline"} className={cn(!unlocked && "opacity-70")}>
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
          <p className="font-medium">Entre para guardar seu histórico</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Com uma conta, cada partida fica registrada com fase alcançada, tempo e build, e você disputa o
            ranking global.
          </p>
          <Button asChild size="sm">
            <Link href="/sign-in">Entrar</Link>
          </Button>
        </div>
      ) : isError ? (
        <div className={cn("flex flex-col items-center gap-3 rounded-xl border bg-card px-6 py-8 text-center")}>
          <TriangleAlert className="size-7 text-amber-500" aria-hidden />
          <p className="font-medium">Não foi possível carregar sua carreira</p>
          <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching}>
            {isFetching ? "Tentando..." : "Tentar de novo"}
          </Button>
        </div>
      ) : !data || data.totals.runs === 0 ? (
        <div className="rounded-xl border bg-card px-6 py-8 text-center">
          <p className="font-medium">Nenhuma partida registrada ainda</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Jogue uma partida: ela aparece aqui assim que terminar.
          </p>
        </div>
      ) : (
        <>
          <CareerBody career={data} />
          <Collection career={data} skinId={skinId} onSelectSkin={onSelectSkin} />
        </>
      )}
    </section>
  );
}
