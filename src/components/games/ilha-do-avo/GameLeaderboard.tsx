"use client";

import { useQuery } from "@tanstack/react-query";
import { getCommunityStats } from "@/actions/gameScoreActions";
import { Fragment, useEffect, useState } from "react";
import { Crown, Medal, Skull, Timer, TriangleAlert, Trophy } from "lucide-react";
import { fetchGameLeaderboard } from "@/lib/queries";
import { queryKeys } from "@/lib/query-keys";
import { DIFFICULTIES, MAP_DEFINITIONS } from "@/lib/games/ilha-do-avo/content";
import { challengeWeekOf } from "@/lib/games/ilha-do-avo/challenge";
import { seasonOf } from "@/lib/games/ilha-do-avo/season";
import { GAME_SLUG, type MapId } from "@/lib/games/ilha-do-avo/types";
import type { GameBoard, GameLeaderboardEntry } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

function formatSurvivalTime(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function GameLeaderboardSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="overflow-x-auto" aria-busy="true" aria-label="Carregando ranking">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
            <th className="w-12 px-4 py-2.5">#</th>
            <th className="px-4 py-2.5">Jogador</th>
            <th className="px-4 py-2.5 text-right">Pontos</th>
            <th className="hidden px-4 py-2.5 text-right sm:table-cell">Tempo</th>
            <th className="hidden px-4 py-2.5 text-right md:table-cell">Abates</th>
            <th className="hidden px-4 py-2.5 text-right md:table-cell">Nível</th>
            <th className="hidden px-4 py-2.5 text-right lg:table-cell">Chegou até</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {Array.from({ length: rows }).map((_, i) => (
            <tr key={i}>
              <td className="px-4 py-3">
                <Skeleton className="h-4 w-5" />
              </td>
              <td className="px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="size-7 shrink-0 rounded-full" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-28" />
                    <Skeleton className="h-3 w-36" />
                  </div>
                </div>
              </td>
              <td className="px-4 py-3">
                <Skeleton className="ml-auto h-5 w-16" />
              </td>
              <td className="hidden px-4 py-3 sm:table-cell">
                <Skeleton className="ml-auto h-4 w-12" />
              </td>
              <td className="hidden px-4 py-3 md:table-cell">
                <Skeleton className="ml-auto h-4 w-10" />
              </td>
              <td className="hidden px-4 py-3 md:table-cell">
                <Skeleton className="ml-auto h-4 w-10" />
              </td>
              <td className="hidden px-4 py-3 lg:table-cell">
                <Skeleton className="ml-auto h-4 w-8" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const BOARDS: { id: GameBoard; label: string; hint: string; empty: string }[] = [
  {
    id: "campaign",
    label: "Campanha",
    hint: "Partidas iniciadas na Ilha do Avô Romeno. Desempate: menor tempo.",
    empty: "Comece na Ilha do Avô Romeno com sua conta para entrar na campanha oficial.",
  },
  {
    id: "training",
    label: "Treino",
    hint: "Partidas iniciadas direto em outra fase. Não contam para a campanha.",
    empty: "Partidas iniciadas direto em outra fase aparecem aqui.",
  },
  {
    id: "endless",
    label: "Infinito",
    hint: "Continuação depois de vencer a campanha oficial.",
    empty: "Vença a Morango e continue no modo infinito para aparecer aqui.",
  },
  {
    id: "weekly",
    label: "Semanal",
    hint: "Desafio da semana: mesma sequência de sorteios para todos, dificuldade normal. Reinicia toda segunda-feira.",
    empty: "Ninguém jogou o desafio desta semana ainda. Use o botão Desafio semanal na tela inicial.",
  },
  {
    id: "speedrun",
    label: "Velocidade",
    hint: "Campanhas oficiais vencidas, da mais rápida para a mais lenta. Desempate: mais pontos.",
    empty: "Ninguém venceu a campanha oficial ainda.",
  },
];

/** Comparação lado a lado entre a melhor partida do jogador e a de outro. */
function CompareRow({ mine, theirs, board }: { mine: GameLeaderboardEntry; theirs: GameLeaderboardEntry; board: GameBoard }) {
  const rows: { label: string; a: number; b: number; format?: (n: number) => string; lowerWins?: boolean }[] = [
    { label: "Pontos", a: mine.score, b: theirs.score, format: (n) => n.toLocaleString("pt-BR") },
    { label: "Tempo", a: mine.survival_seconds, b: theirs.survival_seconds, format: formatSurvivalTime, lowerWins: board !== "endless" },
    { label: "Abates", a: mine.kills, b: theirs.kills },
    { label: "Nível", a: mine.level_reached, b: theirs.level_reached },
    { label: "Chefes", a: mine.bosses_defeated, b: theirs.bosses_defeated },
  ];
  const better = (a: number, b: number, lowerWins?: boolean) => (lowerWins ? a < b : a > b);
  return (
    <tr className="bg-muted/20">
      <td colSpan={7} className="px-4 py-3">
        <div className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr_1fr]">
          <span className="hidden sm:block" />
          <span className="text-xs font-semibold text-primary">Você · {mine.rank}º</span>
          <span className="text-xs font-semibold">
            {theirs.player_name} · {theirs.rank}º
          </span>
          {rows.map((row) => (
            <div key={row.label} className="contents">
              <span className="text-xs text-muted-foreground">{row.label}</span>
              <span className={cn("tabular-nums", better(row.a, row.b, row.lowerWins) && "font-semibold text-emerald-600 dark:text-emerald-400")}>
                {(row.format ?? String)(row.a)}
              </span>
              <span className={cn("tabular-nums", better(row.b, row.a, row.lowerWins) && "font-semibold text-emerald-600 dark:text-emerald-400")}>
                {(row.format ?? String)(row.b)}
              </span>
            </div>
          ))}
          <span className="text-xs text-muted-foreground">Build</span>
          <span className="text-xs text-muted-foreground">{mine.weapons_used.join(", ") || "-"}</span>
          <span className="text-xs text-muted-foreground">{theirs.weapons_used.join(", ") || "-"}</span>
        </div>
      </td>
    </tr>
  );
}

function mapName(id?: string | null): string {
  return id && id in MAP_DEFINITIONS ? MAP_DEFINITIONS[id as MapId].name : "-";
}

/** Até onde a partida foi: vitória, ou a fase em que terminou. */
function ProgressCell({ entry, board }: { entry: GameLeaderboardEntry; board: GameBoard }) {
  if (board === "endless" || entry.mode === "endless") {
    return <>{entry.bosses_defeated > 0 ? `${entry.bosses_defeated} chefes` : "-"}</>;
  }
  if (entry.outcome === "victory") {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
        <Crown className="size-3.5" aria-hidden />
        Zerou
      </span>
    );
  }
  return <>{mapName(entry.reached_map)}</>;
}

function LeaderboardRow({
  entry,
  board,
  isMe,
  detached = false,
  onCompare,
  comparing = false,
}: {
  entry: GameLeaderboardEntry;
  board: GameBoard;
  isMe: boolean;
  detached?: boolean;
  /** Presente quando dá para comparar esta linha com a do próprio jogador */
  onCompare?: () => void;
  comparing?: boolean;
}) {
  const rank = entry.rank;
  return (
    <tr
      onClick={onCompare}
      onKeyDown={
        onCompare
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onCompare();
              }
            }
          : undefined
      }
      tabIndex={onCompare ? 0 : undefined}
      aria-expanded={onCompare ? comparing : undefined}
      title={onCompare ? "Comparar com a sua melhor partida" : undefined}
      className={cn(
        "transition-colors hover:bg-muted/30",
        isMe && "bg-primary/5",
        onCompare && "cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        detached && "border-t-2 border-dashed"
      )}
    >
      <td className="px-4 py-3 font-semibold tabular-nums">
        {rank === 1 ? (
          <Crown className="size-4 text-yellow-500" aria-label="1º lugar" />
        ) : rank === 2 ? (
          <Medal className="size-4 text-slate-400" aria-label="2º lugar" />
        ) : rank === 3 ? (
          <Medal className="size-4 text-amber-600" aria-label="3º lugar" />
        ) : (
          <span className="text-muted-foreground">{rank}º</span>
        )}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Avatar className="size-7">
            {entry.player_avatar && <AvatarImage src={entry.player_avatar} alt={entry.player_name} />}
            <AvatarFallback className="text-xs">
              {entry.player_name.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <span className="block truncate font-medium">
              {entry.player_name}
              {isMe && <span className="ml-1.5 text-xs text-primary">(você)</span>}
              {entry.difficulty && entry.difficulty !== "normal" && (
                <span className="ml-1.5 rounded border px-1 py-px text-[10px] font-medium text-muted-foreground">
                  {DIFFICULTIES[entry.difficulty].label}
                </span>
              )}
            </span>
            {entry.weapons_used.length > 0 && (
              <span className="block truncate text-xs text-muted-foreground">
                {entry.weapons_used.slice(0, 3).join(", ")}
              </span>
            )}
          </div>
        </div>
      </td>
      <td className="px-4 py-3 text-right font-display text-base font-semibold tabular-nums">
        {entry.score.toLocaleString("pt-BR")}
      </td>
      <td
        className={cn(
          "px-4 py-3 text-right tabular-nums",
          // Na classificação de velocidade o tempo é o resultado, então aparece sempre
          board === "speedrun" ? "font-semibold" : "hidden text-muted-foreground sm:table-cell"
        )}
      >
        <span className="inline-flex items-center gap-1">
          <Timer className="size-3.5" aria-hidden />
          {formatSurvivalTime(entry.survival_seconds)}
        </span>
      </td>
      <td className="hidden px-4 py-3 text-right tabular-nums text-muted-foreground md:table-cell">
        <span className="inline-flex items-center gap-1">
          <Skull className="size-3.5" aria-hidden />
          {entry.kills}
        </span>
      </td>
      <td className="hidden px-4 py-3 text-right tabular-nums text-muted-foreground md:table-cell">
        Nv.{entry.level_reached}
      </td>
      <td className="hidden px-4 py-3 text-right text-muted-foreground lg:table-cell">
        <ProgressCell entry={entry} board={board} />
      </td>
    </tr>
  );
}

type Friend = { id: string; name: string };

function FriendBoard({ userId, entries, board, week, since, me }: {
  userId: string;
  entries: GameLeaderboardEntry[];
  board: GameBoard;
  week: string | null;
  since: string | null;
  me: GameLeaderboardEntry | null;
}) {
  const key = `ovelhera:friends:${userId}`;
  const [open, setOpen] = useState(false);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [temporary, setTemporary] = useState(false);
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (Array.isArray(stored)) setFriends(stored.filter(f =>
        typeof f?.id === "string" && typeof f.name === "string" && f.id !== userId
      ).slice(0, 8));
    } catch { setTemporary(true); }
  }, [key, userId]);

  function update(next: Friend[]) {
    setFriends(next);
    try { localStorage.setItem(key, JSON.stringify(next)); }
    catch { setTemporary(true); }
  }

  const outside = friends.filter(f => !entries.some(row => row.user_id === f.id)).map(f => f.id);
  const { data, isError, isLoading, refetch } = useQuery({
    queryKey: ["games", GAME_SLUG, "friends", userId, board, week, since, outside],
    queryFn: () => Promise.all(outside.map(async id =>
      (await fetchGameLeaderboard(GAME_SLUG, 0, board, id, week, since)).me
    )),
    enabled: open && outside.length > 0,
    staleTime: 60_000,
    retry: 1,
  });
  const available = entries.filter(e => e.user_id !== userId && !friends.some(f => f.id === e.user_id));
  const rows = friends.map(f => entries.find(row => row.user_id === f.id) ?? data?.find(row => row?.user_id === f.id));
  if (me) rows.push(me);
  const ranked = rows.filter((r): r is GameLeaderboardEntry => !!r).sort((a, b) => a.rank - b.rank);

  return (
    <details className="rounded-lg border p-3 text-sm" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">Ranking entre amigos · {friends.length}/8</summary>
      <p className="my-2 text-xs text-muted-foreground">
        Adicione jogadores do Top 15 em qualquer classificação. {temporary ? "Lista temporária nesta aba." : "Lista privada neste navegador."}
      </p>
      <select aria-label="Adicionar amigo" className="max-w-full rounded border bg-background p-2" value=""
        disabled={!available.length || friends.length >= 8}
        onChange={event => {
          const row = available.find(entry => entry.user_id === event.target.value);
          if (row) update([...friends, { id: row.user_id, name: row.player_name }]);
        }}>
        <option value="">Adicionar do ranking</option>
        {available.map(row => <option key={row.user_id} value={row.user_id}>{row.player_name}</option>)}
      </select>
      <div className="mt-2 flex flex-wrap gap-2">
        {friends.map(f => <button key={f.id} type="button" className="rounded-full bg-muted px-2 py-1 text-xs"
          aria-label={`Remover ${f.name}`} onClick={() => update(friends.filter(item => item.id !== f.id))}>
          {f.name} ×
        </button>)}
      </div>
      {isError ? <Button variant="link" onClick={() => refetch()}>Falha ao carregar. Tentar novamente</Button> :
        isLoading ? <p>Consultando posições…</p> :
        friends.length > 0 && (
          <ol className="mt-2 divide-y">
            {ranked.map((row, index) => (
              <li key={row.user_id} className="flex gap-2 py-2 tabular-nums">
                <span>{index + 1}º</span>
                <span className="flex-1 truncate">{row.user_id === userId ? "Você" : row.player_name}</span>
                <span className="text-muted-foreground">{row.rank}º global</span>
                <strong>{board === "speedrun" ? formatSurvivalTime(row.survival_seconds) : row.score.toLocaleString("pt-BR")}</strong>
              </li>
            ))}
            {!ranked.length && <li>Ninguém do grupo pontuou nesta classificação.</li>}
          </ol>
        )}
    </details>
  );
}

export function GameLeaderboard({ currentUserId }: { currentUserId?: string | null }) {
  const [board, setBoard] = useState<GameBoard>("campaign");
  const boardInfo = BOARDS.find((b) => b.id === board)!;
  const week = board === "weekly" ? challengeWeekOf() : null;
  const season = seasonOf();
  const [period, setPeriod] = useState<"all" | "month">("all");
  // O desafio semanal já tem o próprio período
  const since = period === "month" && board !== "weekly" ? season.startsAtIso : null;
  const boardKey = since || week ? `${board}:${since ?? week}` : board;
  const { data: community } = useQuery({
    queryKey: ["games", GAME_SLUG, "community"],
    queryFn: () => getCommunityStats(),
    staleTime: 300_000,
    retry: 1,
  });
  const [compareId, setCompareId] = useState<string | null>(null);

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: queryKeys.games.leaderboard(GAME_SLUG, boardKey),
    queryFn: () => fetchGameLeaderboard(GAME_SLUG, 15, board, null, week, since),
    staleTime: 60_000,
  });
  const entries = data?.entries ?? [];

  // Posição do jogador mesmo fora do Top 15 (consulta separada para não invalidar o prefetch do servidor)
  const { data: mine } = useQuery({
    queryKey: queryKeys.games.myRank(GAME_SLUG, boardKey, currentUserId ?? ""),
    queryFn: () => fetchGameLeaderboard(GAME_SLUG, 0, board, currentUserId, week, since),
    enabled: Boolean(currentUserId),
    staleTime: 60_000,
  });
  const me = mine?.me ?? null;
  const meOutsideTop = me && !entries.some((e) => e.user_id === me.user_id) ? me : null;

  return (
    <section aria-labelledby="ranking-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Trophy className="size-5 text-primary" aria-hidden />
          <h2 id="ranking-title" className="font-display text-2xl font-semibold tracking-tight">
            Ranking global
          </h2>
          {me && (
            <Badge variant="secondary" className="tabular-nums">
              Você: {me.rank}º de {me.total_players}
            </Badge>
          )}
        </div>
        <div
          role="tablist"
          aria-label="Classificações"
          className="flex max-w-full overflow-x-auto rounded-lg border bg-muted/40 p-0.5"
        >
          {BOARDS.map((b) => (
            <button
              key={b.id}
              type="button"
              role="tab"
              aria-selected={board === b.id}
              onClick={() => setBoard(b.id)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                board === b.id
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {boardInfo.hint}
          {me && " Clique em um jogador para comparar com a sua melhor partida."}
        </p>
        {board !== "weekly" && (
          <div role="radiogroup" aria-label="Período" className="flex rounded-lg border bg-muted/40 p-0.5">
            {(["all", "month"] as const).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={period === p}
                onClick={() => setPeriod(p)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  period === p ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {p === "all" ? "Sempre" : "Este mês"}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3.5 py-2.5 text-xs">
        <div className="min-w-0">
          <p className="font-semibold text-foreground">
            Temporada {season.number} · {season.name}
          </p>
          <p className="text-muted-foreground">{season.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="tabular-nums">
            {season.daysLeft === 1 ? "Falta 1 dia" : `Faltam ${season.daysLeft} dias`}
          </Badge>
          {board !== "weekly" && period !== "month" && (
            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setPeriod("month")}>
              Ver ranking da temporada
            </Button>
          )}
        </div>
      </div>

      {community && (
        <p className="text-sm text-muted-foreground">
          {community.total.toLocaleString("pt-BR")} campanhas oficiais registradas · {community.victories.toLocaleString("pt-BR")} vitórias no total
          {data && ` · ${data.totalPlayers.toLocaleString("pt-BR")} jogadores nesta classificação`}
        </p>
      )}
      {since && board === "campaign" && <p className="text-xs">Vença a campanha neste mês para ganhar a medalha da temporada.</p>}
      {currentUserId && <FriendBoard key={currentUserId} userId={currentUserId} entries={entries}
        board={board} week={week} since={since} me={me} />}

      <div className="overflow-hidden rounded-xl border bg-card">
        {isLoading ? (
          <GameLeaderboardSkeleton rows={6} />
        ) : isError ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-10 text-center">
            <TriangleAlert className="size-8 text-amber-500" aria-hidden />
            <p className="font-medium">Não foi possível carregar o ranking</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Isso é um problema de conexão, não um ranking vazio. Suas pontuações continuam guardadas.
            </p>
            <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching}>
              {isFetching ? "Tentando..." : "Tentar de novo"}
            </Button>
          </div>
        ) : entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
            <Trophy className="size-8 text-muted-foreground/60" aria-hidden />
            <p className="font-medium">Nenhum recorde registrado ainda</p>
            <p className="max-w-md text-sm text-muted-foreground">{boardInfo.empty}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="w-12 px-4 py-2.5">#</th>
                  <th className="px-4 py-2.5">Jogador</th>
                  <th className="px-4 py-2.5 text-right">Pontos</th>
                  <th className={cn("px-4 py-2.5 text-right", board !== "speedrun" && "hidden sm:table-cell")}>Tempo</th>
                  <th className="hidden px-4 py-2.5 text-right md:table-cell">Abates</th>
                  <th className="hidden px-4 py-2.5 text-right md:table-cell">Nível</th>
                  <th className="hidden px-4 py-2.5 text-right lg:table-cell">
                    {board === "endless" ? "Chefes" : "Chegou até"}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {entries.map((entry) => {
                  const isMe = Boolean(currentUserId) && entry.user_id === currentUserId;
                  const canCompare = Boolean(me) && !isMe;
                  return (
                    <Fragment key={entry.id}>
                      <LeaderboardRow
                        entry={entry}
                        board={board}
                        isMe={isMe}
                        comparing={compareId === entry.id}
                        onCompare={
                          canCompare ? () => setCompareId((id) => (id === entry.id ? null : entry.id)) : undefined
                        }
                      />
                      {me && compareId === entry.id && <CompareRow mine={me} theirs={entry} board={board} />}
                    </Fragment>
                  );
                })}
                {meOutsideTop && <LeaderboardRow entry={meOutsideTop} board={board} isMe detached />}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
