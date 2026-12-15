"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useUser } from "@clerk/nextjs";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Building2,
  Church,
  TreePalm,
  Trees,
  Waves,
  Compass,
  Settings2,
  Star,
  Gem,
  Crown,
  Flame,
  Heart,
  MapPin,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Skull,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { submitGameScore } from "@/actions/gameScoreActions";
import { IlhaDoAvoEngine } from "@/lib/games/ilha-do-avo/engine";
import { ENEMY_ARCHETYPES, MAP_DEFINITIONS, MAP_LIST, WEAPON_LIST } from "@/lib/games/ilha-do-avo/content";
import { GAME_SLUG, type HudSnapshot, type MapId, type RunSummary } from "@/lib/games/ilha-do-avo/types";
import { queryKeys } from "@/lib/query-keys";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { SkillArt } from "./SkillArt";
import { SkillChoices, SkillPaths } from "./SkillChoices";
import { VirtualJoystick } from "./VirtualJoystick";
import { GameLeaderboard } from "./GameLeaderboard";

const locationArt = {
  ilha_avo_romeno: TreePalm,
  coronel_fabriciano: Building2,
  rio_de_janeiro: Waves,
  curitiba: Trees,
  sao_luis: Church,
};

const LOCAL_BEST_KEY = "rastaflix_ilha_do_avo_best_score";

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function IlhaDoAvoGame() {
  const { user, isSignedIn } = useUser();
  const queryClient = useQueryClient();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<IlhaDoAvoEngine | null>(null);
  const submittedRunKeyRef = useRef<string | null>(null);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [selectedMap, setSelectedMap] = useState<MapId>("ilha_avo_romeno");
  const [pathsOpen, setPathsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [localBest, setLocalBest] = useState<number>(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveMessage, setSaveMessage] = useState<string>("");

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(LOCAL_BEST_KEY) ?? "0");
      if (Number.isFinite(saved) && saved > 0) setLocalBest(saved);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const engine = new IlhaDoAvoEngine(host, (snapshot) => {
      setHud(snapshot);
      if (snapshot.phase !== "paused") setPathsOpen(false);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Salva o resumo de uma run (recorde local + ranking global). Idempotente por run.
  const persistSummary = useCallback(
    (summary: RunSummary) => {
      const submissionKey = `${summary.seed}:${summary.victory ? "v" : "d"}`;
      if (submittedRunKeyRef.current === submissionKey) return;
      submittedRunKeyRef.current = submissionKey;

      setLocalBest((prev) => {
        const next = Math.max(prev, summary.score);
        try {
          localStorage.setItem(LOCAL_BEST_KEY, String(next));
        } catch {
          /* ignore */
        }
        return next;
      });

      if (!isSignedIn) {
        setSaveState("idle");
        setSaveMessage("");
        return;
      }

      setSaveState("saving");
      void submitGameScore({
        gameSlug: GAME_SLUG,
        score: summary.score,
        kills: summary.kills,
        levelReached: summary.level,
        survivalSeconds: summary.survivalSeconds,
        bossesDefeated: summary.bossesDefeated,
        weaponsUsed: summary.weaponsUsed,
        seed: summary.seed,
      }).then((res) => {
        if (res.success) {
          setSaveState("saved");
          setSaveMessage(res.message ?? "Pontuação salva no ranking.");
          if (res.isNewPersonalBest) {
            toast.success("Novo recorde pessoal no ranking");
          }
          void queryClient.invalidateQueries({
            queryKey: queryKeys.games.leaderboard(GAME_SLUG),
          });
        } else {
          setSaveState("error");
          setSaveMessage(res.message ?? "Não foi possível salvar no ranking.");
        }
      });
    },
    [isSignedIn, queryClient]
  );

  // Auto-salva pontuação ao encerrar a run (gameover ou vitória final)
  useEffect(() => {
    if (!hud || (hud.phase !== "gameover" && hud.phase !== "victory") || !hud.summary) return;
    persistSummary(hud.summary);
  }, [hud, persistSummary]);

  // Salva o progresso de uma run em andamento antes de sair/reiniciar a fase
  const saveInProgressRun = useCallback(() => {
    const summary = engineRef.current?.getInProgressSummary();
    if (summary) persistSummary(summary);
  }, [persistSummary]);

  const handleReturnToTitle = useCallback(() => {
    saveInProgressRun();
    if (hud) setSelectedMap(hud.mapId);
    engineRef.current?.returnToTitle();
  }, [hud, saveInProgressRun]);

  const handleSelectMap = useCallback((mapId: MapId) => {
    setSelectedMap(mapId);
    engineRef.current?.selectMap(mapId);
  }, []);

  const handleStart = useCallback(
    (overrideMapId?: MapId) => {
      // Reiniciar no meio de uma run também conta como abandonar: salva antes
      saveInProgressRun();
      submittedRunKeyRef.current = null;
      setSaveState("idle");
      setSaveMessage("");
      const target = overrideMapId ?? selectedMap;
      setSelectedMap(target);
      engineRef.current?.startNewRun(target);
      if (!document.fullscreenElement) stageRef.current?.scrollIntoView({ block: "center" });
    },
    [selectedMap, saveInProgressRun]
  );

  const handleJoystickMove = useCallback((dx: number, dz: number) => {
    engineRef.current?.setVirtualMove(dx, dz);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      /* navegador sem suporte */
    }
  }, []);

  const hpPct = hud ? Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100)) : 100;
  const xpPct = hud ? Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.xpToNext)) * 100)) : 0;
  const activeMapDef = MAP_DEFINITIONS[hud?.mapId ?? selectedMap];
  const promptAudio = hud?.phase === "title" && hud.needsAudioGesture && !hud.muted && hud.music > 0;

  return (
    <div className="space-y-10">
      {/* Arena 3D + HUD */}
      <div
        ref={stageRef}
        onClick={() => engineRef.current?.enableTitleAudio()}
        className={cn(
          "@container relative overflow-hidden border bg-black shadow-2xl select-none",
          isFullscreen
            ? "h-screen w-screen rounded-none border-0"
            : "h-[min(76svh,840px)] min-h-[565px] w-full rounded-2xl md:min-h-[505px]"
        )}
      >
        {/* Canvas WebGL Three.js */}
        <div ref={canvasHostRef} className="absolute inset-0 h-full w-full" />

        {hud?.phase === "playing" && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(ellipse, transparent 50%, rgba(15,17,37,.19)), radial-gradient(ellipse, transparent 53%, rgba(235,39,53,${hud.hurt * 0.66}))`,
            }}
          />
        )}

        {/* Números de dano flutuantes */}
        {hud && hud.phase === "playing" && hud.damageNumbers.length > 0 && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {hud.damageNumbers.map((d) => (
              <span
                key={d.id}
                style={{
                  left: `${d.x}%`,
                  top: `${d.y}%`,
                  opacity: d.alpha,
                  textShadow: "0 2px 0 #22192b, 1px 0 2px #22192b, -1px 0 2px #22192b",
                  transform: "translate(-50%, -50%)",
                }}
                className={cn(
                  "absolute font-display text-sm font-bold tabular-nums drop-shadow-[0_2px_3px_rgba(0,0,0,0.9)]",
                  d.kind === "crit" && "text-base text-yellow-300",
                  d.kind === "heal" && "text-base text-sky-300",
                  d.kind === "player" && "text-base text-rose-400",
                  d.kind === "normal" && "text-white"
                )}
              >
                {d.text}
              </span>
            ))}
          </div>
        )}

        {/* HUD durante Gameplay */}
        {hud && hud.phase === "playing" && (
          <>
            {/* Barra de XP fina no topo absoluto */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-2 bg-black/60">
              <div
                className="h-full bg-emerald-400 transition-[width] duration-150"
                style={{ width: `${xpPct}%` }}
              />
            </div>

            {/* Zona Superior da HUD */}
            <div className="pointer-events-none absolute inset-x-0 top-3 z-20 grid grid-cols-[1fr_auto_1fr] items-start gap-1 px-2 @min-[720px]:px-4">
              {/* Esquerda: HP + Nível + Armas */}
              <div className="flex min-w-0 flex-col items-start gap-2">
                <div className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/65 px-2.5 py-1.5 text-white backdrop-blur-md">
                  <span className="flex size-7 items-center justify-center rounded-md bg-white font-display text-xs font-bold text-black tabular-nums">
                    {hud.level}
                  </span>
                  <div className="w-17 @min-[550px]:w-28 @min-[920px]:w-36">
                    <div className="mb-0.5 flex items-center justify-between text-[11px] font-semibold">
                      <span className="inline-flex items-center gap-1 text-rose-300 max-[550px]:text-[0px]">
                        <Heart className="size-3 fill-rose-500 text-rose-500" aria-hidden />
                        HP
                      </span>
                      <span className="tabular-nums">
                        {hud.hp}/{hud.maxHp}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-white/15">
                      <div
                        className={cn(
                          "h-full transition-[width] duration-150",
                          hpPct > 45 ? "bg-emerald-400" : hpPct > 22 ? "bg-amber-400" : "bg-rose-500"
                        )}
                        style={{ width: `${hpPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {hud.redBullBoostRemaining > 0 && (
                  <div className="inline-flex w-fit items-center gap-1.5 rounded-md border border-sky-400/50 bg-sky-500/25 px-2 py-0.5 text-xs font-semibold text-sky-200 backdrop-blur-sm">
                    <Zap className="size-3.5 fill-sky-300 text-sky-300" aria-hidden />
                    Red Bull <span className="tabular-nums">{hud.redBullBoostRemaining.toFixed(1)}s</span>
                  </div>
                )}

                <div className="hidden max-w-56 flex-wrap gap-1 @min-[680px]:flex">
                  {[...hud.weapons, ...hud.passives].map((slot) => (
                    <span
                      key={slot.id}
                      title={`${slot.name} · Nível ${slot.level}`}
                      className="relative rounded-lg border bg-[#141527e6] p-1 shadow-md"
                      style={{ borderColor: slot.evolved ? "#ffc535" : slot.color }}
                    >
                      <SkillArt id={slot.id} className="size-6" />
                      <span className="absolute -right-0.5 -bottom-0.5 rounded bg-[#13152b] px-0.5 text-[10px] font-black text-amber-200">
                        {slot.evolved ? <Star className="size-3" fill="currentColor" /> : slot.level}
                      </span>
                    </span>
                  ))}
                </div>
              </div>

              {/* Centro: Fase atual + Cronômetro + Boss + Portal */}
              <div className="relative flex flex-col items-center gap-1.5">
                <div className="flex flex-col items-center justify-center gap-0 rounded-lg border border-white/15 bg-slate-950/80 px-1.5 py-1 @min-[600px]:flex-row @min-[600px]:gap-2 @min-[600px]:px-3 text-white backdrop-blur-md">
                  <span className="hidden items-center gap-1 text-xs font-medium text-white/80 @min-[925px]:inline-flex">
                    <MapPin className="size-3.5" aria-hidden />
                    {hud.mapOrder}/{hud.totalMaps} {hud.mapName}
                  </span>
                  <span className="hidden h-4 w-px bg-white/20 @min-[925px]:block" />
                  <span className="font-display text-sm font-bold tracking-tight tabular-nums @min-[600px]:text-lg">
                    {formatClock(hud.elapsedSeconds)}
                  </span>
                  {hud.bossCountdownSeconds !== null && hud.bossCountdownSeconds > 0 && (
                    <>
                      <span className="hidden h-4 w-px bg-white/20 @min-[600px]:block" />
                      <span className="text-[10px] font-semibold text-amber-300 tabular-nums @min-[600px]:text-xs">
                        <Crown size={12} className="mr-1 inline" aria-hidden />
                        <span className="hidden @min-[600px]:inline">
                          {activeMapDef.isFinalStage ? "Morango" : "Chefe"} em{" "}
                        </span>
                        {formatClock(hud.bossCountdownSeconds)}
                      </span>
                    </>
                  )}
                </div>

                <div className="absolute top-[calc(100%+0.45rem)] flex w-[min(60cqw,420px)] flex-col items-center gap-1.5 text-center">
                  {/* Barra de HP do Boss da Fase / Boss Final Morango */}
                  {hud.boss && (
                    <div
                      className={cn(
                        "w-56 rounded-lg border bg-black/85 px-3 py-1.5 text-white shadow-lg backdrop-blur-md sm:w-80",
                        hud.boss.isFinalBoss ? "border-rose-500/80" : "border-amber-400/70"
                      )}
                    >
                      <div className="mb-1 flex items-center justify-between text-xs font-bold">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1",
                            hud.boss.isFinalBoss ? "text-rose-300" : "text-amber-300"
                          )}
                        >
                          <Crown className="size-3.5" aria-hidden />
                          {hud.boss.name}
                        </span>
                        <span className="tabular-nums text-white/80">
                          {hud.boss.hp}/{hud.boss.maxHp}
                        </span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-white/15">
                        <div
                          className={cn(
                            "h-full transition-[width] duration-150",
                            hud.boss.isFinalBoss ? "bg-rose-500" : "bg-amber-400"
                          )}
                          style={{
                            width: `${Math.max(0, Math.min(100, (hud.boss.hp / Math.max(1, hud.boss.maxHp)) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Botão/Aviso de Portal Aberto para a próxima cidade */}
                  {hud.portal && hud.phase === "playing" && (
                    <button
                      type="button"
                      onClick={() => engineRef.current?.advanceToNextMap()}
                      className="pointer-events-auto inline-flex items-center gap-2 rounded-lg border border-sky-400/70 bg-sky-950/90 px-3.5 py-1.5 text-xs font-semibold text-sky-100 shadow-lg backdrop-blur-md transition-colors hover:bg-sky-900"
                    >
                      <Compass className="size-4 text-sky-300" aria-hidden />
                      Portal para {hud.portal.targetMapName} ({hud.portal.distance}m), clique ou aperte E
                      <ArrowRight className="size-3.5" aria-hidden />
                    </button>
                  )}

                  {/* Banner breve */}
                  {hud.banner && !hud.portal && (
                    <div
                      key={hud.banner.id}
                      className={cn(
                        "rounded-md border px-3 py-1 text-xs font-semibold shadow-lg backdrop-blur-md sm:text-sm",
                        hud.banner.tone === "boss" && "border-rose-400/70 bg-rose-950/85 text-rose-100",
                        hud.banner.tone === "pickup" && "border-sky-400/60 bg-sky-950/85 text-sky-100",
                        hud.banner.tone === "wave" && "border-white/25 bg-black/80 text-white",
                        hud.banner.tone === "info" && "border-white/20 bg-black/75 text-white"
                      )}
                    >
                      {hud.banner.text}
                    </div>
                  )}
                </div>
              </div>

              {/* Direita: Score, Kills, Contagem de Mobs e Ações */}
              <div className="pointer-events-auto flex flex-col items-end gap-1.5">
                <div className="flex items-center gap-1.5">
                  <div className="absolute top-10 right-2 flex items-center gap-2.5 rounded-lg border border-white/15 bg-black/65 px-2 @min-[740px]:static py-1.5 text-xs font-semibold text-white backdrop-blur-md">
                    <span className="hidden font-display text-sm font-bold text-white tabular-nums @min-[550px]:block">
                      {hud.score.toLocaleString("pt-BR")}
                    </span>
                    <span className="inline-flex items-center gap-1 text-white/80 tabular-nums">
                      <Skull className="size-3.5 text-rose-400" aria-hidden />
                      {hud.kills}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleMute()}
                    aria-label={hud.muted ? "Ativar som" : "Silenciar som"}
                    className="flex size-8 items-center justify-center rounded-lg border border-white/15 bg-black/65 text-white backdrop-blur-md transition-colors hover:bg-black/85"
                  >
                    {hud.muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    aria-label={isFullscreen ? "Sair da tela cheia" : "Tela cheia"}
                    className="hidden size-8 items-center justify-center rounded-lg border border-white/15 bg-black/65 text-white backdrop-blur-md transition-colors hover:bg-black/85 @min-[500px]:flex"
                  >
                    {isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => engineRef.current?.togglePause()}
                    aria-label="Pausar"
                    className="flex size-8 items-center justify-center rounded-lg border border-white/15 bg-black/65 text-white backdrop-blur-md transition-colors hover:bg-black/85"
                  >
                    <Pause className="size-4" />
                  </button>
                </div>
              </div>
            </div>

            {hud.combo >= 3 && (
              <div className="pointer-events-none absolute top-26 right-3 text-right font-display font-bold text-yellow-300 italic drop-shadow-[0_2px_1px_#1a1128] @min-[740px]:top-16">
                <div className="text-base leading-none @min-[500px]:text-2xl">{hud.combo}×</div>
                <div className="text-[10px] tracking-widest uppercase">Combo</div>
                <div className="mt-0.5 h-1 overflow-hidden rounded bg-slate-900/60">
                  <div className="h-full bg-yellow-300" style={{ width: `${hud.comboRemaining * 100}%` }} />
                </div>
              </div>
            )}

            {hud.treasure && !hud.portal && !hud.boss && (
              <div className="pointer-events-none absolute right-3 bottom-3 flex max-w-[52%] items-center gap-2 rounded-lg border border-amber-200/50 bg-[#191930de] px-2.5 py-1.5 text-xs font-semibold text-amber-100 shadow-md [@media(pointer:fine)]:sm:right-auto [@media(pointer:fine)]:sm:left-3">
                <Gem className="size-4 shrink-0 text-amber-300" />
                <span className="truncate">
                  <span className="hidden sm:inline">{hud.treasure.label} · </span>Baú a{" "}
                  {hud.treasure.distance} m
                </span>
                <ArrowRight
                  className="size-4 shrink-0 text-amber-300"
                  style={{ transform: `rotate(${hud.treasure.angle}rad)` }}
                />
              </div>
            )}

            {/* Minimapa Radar no canto inferior direito */}
            {hud.phase === "playing" && (
              <div className="pointer-events-none absolute right-3 bottom-3 z-20 hidden flex-col items-end gap-1 sm:flex [@media(pointer:coarse)]:bottom-16">
                <div className="relative size-28 overflow-hidden rounded-full border border-white/25 bg-black/65 shadow-lg backdrop-blur-md">
                  {/* Cruz guia */}
                  <div className="absolute inset-x-0 top-1/2 h-px bg-white/10" />
                  <div className="absolute inset-y-0 left-1/2 w-px bg-white/10" />

                  {/* Marcadores: marcos da cidade, Red Bull, Boss e Portal */}
                  {hud.minimap.markers.map((m, idx) => (
                    <span
                      key={idx}
                      style={{
                        left: `${50 + m.nx * 44}%`,
                        top: `${50 + m.nz * 44}%`,
                        transform: "translate(-50%, -50%)",
                      }}
                      className={cn(
                        "absolute rounded-full",
                        m.kind === "chest" &&
                          "size-2 rotate-45 rounded-none bg-amber-300 ring-1 ring-amber-900",
                        m.kind === "landmark" && "size-1.5 bg-white/45",
                        m.kind === "redbull" && "size-2 bg-sky-400",
                        m.kind === "boss" && "size-3 bg-rose-500 ring-2 ring-rose-300",
                        m.kind === "portal" && "size-3 bg-yellow-300 ring-2 ring-sky-400"
                      )}
                    />
                  ))}

                  {/* Jogador (Ovelhera) */}
                  <span
                    style={{
                      left: `${50 + hud.minimap.playerNx * 44}%`,
                      top: `${50 + hud.minimap.playerNz * 44}%`,
                      transform: "translate(-50%, -50%)",
                    }}
                    className="absolute size-2.5 rounded-full bg-yellow-300 ring-2 ring-white"
                  />
                </div>
                <span className="rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white/75 tabular-nums">
                  Onda {hud.wave} · {hud.enemyCount} inimigos
                </span>
              </div>
            )}

            {/* Controles Touch (Mobile) */}
            {hud.phase === "playing" && (
              <div className="absolute bottom-5 left-5 z-20">
                <VirtualJoystick onMove={handleJoystickMove} />
              </div>
            )}
          </>
        )}

        {/* Seleção de fase, com a própria cena do jogo ao fundo. */}
        {(!hud || hud.phase === "title") && (
          <div className="absolute inset-0 z-30 flex flex-col justify-between bg-[linear-gradient(0deg,#0c1020_0%,#0c1020f7_33%,transparent_65%)] p-4 text-white @min-[690px]:bg-[linear-gradient(0deg,#0c1020f7,transparent_29%),linear-gradient(90deg,#0b101ff5,#101429b8_30%,transparent_63%)] @min-[690px]:p-[3.5cqw]">
            <div className="flex items-center justify-end gap-2">
              {localBest > 0 && (
                <span className="mr-auto inline-flex items-center gap-2 rounded-lg bg-slate-950/75 px-3 py-2 text-xs font-bold tabular-nums">
                  <Trophy className="size-4 text-amber-300" aria-hidden />
                  Recorde {localBest.toLocaleString("pt-BR")}
                </span>
              )}
              <button
                type="button"
                aria-label={promptAudio ? "Ativar música" : hud?.muted ? "Ativar som" : "Silenciar som"}
                onClick={(event) => {
                  event.stopPropagation();
                  if (promptAudio) engineRef.current?.enableTitleAudio();
                  else engineRef.current?.toggleMute();
                }}
                className="flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-xl border border-white/30 bg-slate-950/65 px-2 text-xs font-bold hover:bg-slate-950"
              >
                {hud?.muted || promptAudio ? <VolumeX size={18} /> : <Volume2 size={18} />}
                {promptAudio && <span>Ativar música</span>}
              </button>
              <button
                type="button"
                aria-label={isFullscreen ? "Sair da tela cheia" : "Tela cheia"}
                onClick={() => void toggleFullscreen()}
                className="grid size-10 place-items-center rounded-xl border border-white/30 bg-slate-950/65 hover:bg-slate-950"
              >
                {isFullscreen ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
              </button>
            </div>

            <div className="mt-auto mb-5 text-center @min-[690px]:my-auto @min-[690px]:w-[48%] @min-[690px]:text-left">
              <p className="mb-2 flex items-center justify-center gap-2 text-[11px] font-bold tracking-[.14em] text-amber-300 uppercase drop-shadow @min-[690px]:justify-start @min-[690px]:text-xs">
                <MapPin className="size-4" aria-hidden />
                Fase 0{activeMapDef.order} · {activeMapDef.stateLabel}
              </p>
              <h2 className="font-display text-[clamp(1.5rem,5.6cqw,2.05rem)] leading-[1.12] font-bold tracking-tight text-balance drop-shadow-lg @min-[690px]:text-[clamp(2rem,4.25cqw,4rem)]">
                {activeMapDef.name}
              </h2>
              <p className="mx-auto mt-2 max-w-sm text-xs leading-relaxed text-balance text-slate-100 @min-[690px]:mx-0 @min-[690px]:mt-4 @min-[920px]:text-sm">
                Sobreviva às hordas e derrote{" "}
                {activeMapDef.isFinalStage
                  ? "a Morango para concluir a campanha."
                  : `${activeMapDef.bossDisplayName} para abrir o portal.`}
              </p>
              <Button
                size="lg"
                onClick={() => handleStart(activeMapDef.id)}
                disabled={!hud}
                aria-label={`Jogar em ${activeMapDef.name}`}
                className="mt-4 h-11 rounded-xl border-t border-amber-100 bg-amber-400 px-8 font-display text-base font-bold text-slate-950 shadow-[0_4px_0_#ae570d,0_8px_18px_#0003] hover:bg-amber-300 active:translate-y-0.5 @min-[690px]:mt-6 @min-[920px]:h-13"
              >
                <Play className="size-4 fill-current" aria-hidden />
                {hud ? "Jogar" : "Carregando…"}
              </Button>
              <p className="mt-4 text-[11px] font-medium text-white/80 @min-[920px]:text-xs">
                <span className="[@media(pointer:coarse)]:hidden">WASD ou setas para mover</span>
                <span className="hidden [@media(pointer:coarse)]:inline">Arraste o controle para mover</span>
                {" · "}Ataque automático
              </p>
            </div>
            <nav aria-label="Escolha a fase" className="grid grid-cols-5 gap-1.5 @min-[690px]:gap-2.5">
              {MAP_LIST.map((map) => {
                const active = activeMapDef.id === map.id;
                const Icon = locationArt[map.id];
                return (
                  <button
                    key={map.id}
                    type="button"
                    aria-label={`Fase ${map.order} · ${map.name}`}
                    aria-pressed={active}
                    onClick={() => handleSelectMap(map.id)}
                    className={cn(
                      "flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border p-2 text-left transition-colors @min-[690px]:items-start @min-[920px]:p-3.5",
                      active
                        ? "border-amber-300 bg-amber-300 text-slate-950"
                        : "border-white/25 bg-slate-950/75 text-white hover:bg-slate-800"
                    )}
                  >
                    <span className="flex items-center gap-1.5 font-display text-[10px] font-semibold uppercase @min-[690px]:text-[11px]">
                      <Icon size={16} aria-hidden />
                      <span className="hidden @min-[690px]:inline">Fase</span>0{map.order}
                    </span>
                    <span className="hidden w-full truncate text-xs font-bold @min-[690px]:block @min-[920px]:text-sm">
                      {map.name}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>
        )}

        {hud?.phase === "levelup" && (
          <SkillChoices hud={hud} onSelect={(index) => engineRef.current?.selectUpgrade(index)} />
        )}

        {/* Overlay: Pause */}
        {hud && hud.phase === "paused" && (
          <div className="absolute inset-0 z-30 flex overflow-y-auto bg-slate-950/65 p-3 backdrop-blur-sm">
            <div className="m-auto w-full max-w-sm space-y-3 rounded-2xl border-2 border-amber-200/60 bg-[#191930] p-4 text-white shadow-2xl">
              <div className="space-y-1 text-center">
                <h3 className="font-display text-2xl font-bold">Jogo pausado</h3>
                <p className="flex items-center justify-center gap-3 text-xs text-zinc-400 tabular-nums">
                  <span>{hud.mapName}</span>
                  <span>Tempo {formatClock(hud.elapsedSeconds)}</span>
                  <span>Onda {hud.wave}</span>
                </p>
              </div>

              <div className="flex gap-1 rounded-lg bg-black/25 p-1">
                <button
                  type="button"
                  aria-pressed={!pathsOpen}
                  onClick={() => setPathsOpen(false)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-md p-2 text-xs font-bold aria-pressed:bg-slate-700"
                >
                  <Settings2 size={15} /> Opções
                </button>
                <button
                  type="button"
                  aria-pressed={pathsOpen}
                  onClick={() => setPathsOpen(true)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-md p-2 text-xs font-bold aria-pressed:bg-slate-700"
                >
                  <Star size={15} className="text-amber-300" /> Evoluções
                </button>
              </div>
              <div className="flex flex-col gap-2.5">
                <Button
                  size="lg"
                  className="order-last bg-amber-400 font-display font-bold text-slate-950 hover:bg-amber-300"
                  onClick={() => engineRef.current?.togglePause()}
                >
                  <Play className="mr-2 size-4 fill-current" aria-hidden />
                  Continuar
                </Button>

                {pathsOpen ? (
                  <SkillPaths hud={hud} />
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        variant="outline"
                        onClick={() => engineRef.current?.toggleMute()}
                        className="border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
                      >
                        {hud.muted ? (
                          <>
                            <VolumeX className="mr-1.5 size-4" aria-hidden /> Sem som
                          </>
                        ) : (
                          <>
                            <Volume2 className="mr-1.5 size-4" aria-hidden /> Som ligado
                          </>
                        )}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => engineRef.current?.setQuality(hud.quality === "high" ? "low" : "high")}
                        className="border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
                      >
                        Gráfico: {hud.quality === "high" ? "Alto" : "Leve"}
                      </Button>
                    </div>

                    <div className="space-y-2 rounded-lg bg-white/5 p-3">
                      {(["music", "effects"] as const).map((channel) => (
                        <label
                          key={channel}
                          className="grid grid-cols-[4rem_1fr_2.2rem] items-center gap-2 text-xs text-white/85"
                        >
                          {channel === "music" ? "Música" : "Efeitos"}
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={Math.round(hud[channel] * 100)}
                            onChange={(event) =>
                              engineRef.current?.setVolume(channel, Number(event.target.value) / 100)
                            }
                            className="w-full accent-amber-400"
                          />
                          <span className="text-right tabular-nums">{Math.round(hud[channel] * 100)}%</span>
                        </label>
                      ))}
                    </div>
                    <Button
                      variant="outline"
                      onClick={() => handleStart(hud.mapId)}
                      className="border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
                    >
                      <RotateCcw className="mr-2 size-4" aria-hidden />
                      Reiniciar fase
                    </Button>

                    <Button
                      variant="ghost"
                      onClick={handleReturnToTitle}
                      className="text-zinc-400 hover:bg-white/5 hover:text-white"
                    >
                      Escolher outro mapa
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Overlay: Vitória Final */}
        {hud && hud.phase === "victory" && hud.summary && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md space-y-5 rounded-xl border border-emerald-400/40 bg-zinc-950/95 p-6 text-white shadow-2xl">
              <div className="space-y-1 text-center">
                <Trophy className="mx-auto size-9 text-yellow-400" aria-hidden />
                <p className="text-xs font-medium text-emerald-400">Campanha concluída em São Luís</p>
                <h3 className="font-display text-3xl font-bold">Morango derrotada</h3>
                <p className="text-sm text-zinc-300">
                  Pontuação atual:{" "}
                  <strong className="text-white tabular-nums">
                    {hud.summary.score.toLocaleString("pt-BR")} pts
                  </strong>
                </p>
              </div>

              <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-center text-xs">
                {isSignedIn
                  ? saveState === "saved"
                    ? saveMessage
                    : "Registrando vitória no ranking global..."
                  : "Entre na conta para registrar sua vitória no ranking global."}
              </div>

              <div className="flex flex-col gap-2.5">
                <Button size="lg" onClick={() => engineRef.current?.continueEndlessAfterVictory()}>
                  <Flame className="mr-2 size-4" aria-hidden />
                  Continuar no modo infinito
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => engineRef.current?.finishRunFromVictory()}
                  className="border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
                >
                  Encerrar e ver resumo final
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Overlay: Game Over */}
        {hud && hud.phase === "gameover" && hud.summary && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md space-y-5 rounded-xl border border-white/15 bg-zinc-950/95 p-6 text-white shadow-2xl">
              <div className="space-y-1 text-center">
                <p
                  className={cn(
                    "text-xs font-medium",
                    hud.summary.victory ? "text-emerald-400" : "text-rose-400"
                  )}
                >
                  {hud.summary.victory ? "Vitória na campanha" : `Fim de live em ${hud.summary.mapName}`}
                </p>
                <h3 className="font-display text-3xl font-bold tabular-nums">
                  {hud.summary.score.toLocaleString("pt-BR")} pts
                </h3>
                <p className="text-xs text-zinc-400">
                  {hud.summary.victory ? (
                    "Você chegou até São Luís e derrotou a Morango."
                  ) : (
                    <>
                      Derrotado por <strong className="text-zinc-200">{hud.summary.defeatedBy}</strong>
                    </>
                  )}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-2.5 text-center sm:grid-cols-4">
                <div className="rounded-lg border border-white/10 bg-white/5 p-2.5">
                  <dt className="text-[11px] text-zinc-400">Tempo</dt>
                  <dd className="font-display text-lg font-bold tabular-nums">
                    {formatClock(hud.summary.survivalSeconds)}
                  </dd>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/5 p-2.5">
                  <dt className="text-[11px] text-zinc-400">Abates</dt>
                  <dd className="font-display text-lg font-bold tabular-nums">{hud.summary.kills}</dd>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/5 p-2.5">
                  <dt className="text-[11px] text-zinc-400">Nível</dt>
                  <dd className="font-display text-lg font-bold tabular-nums">{hud.summary.level}</dd>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/5 p-2.5">
                  <dt className="text-[11px] text-zinc-400">Chefes</dt>
                  <dd className="font-display text-lg font-bold tabular-nums">
                    {hud.summary.bossesDefeated}×
                  </dd>
                </div>
              </dl>

              {hud.summary.weaponsUsed.length > 0 && (
                <div className="flex flex-wrap justify-center gap-1.5">
                  {hud.summary.weaponsUsed.map((w) => (
                    <span
                      key={w}
                      className="rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[11px] text-zinc-200"
                    >
                      {w}
                    </span>
                  ))}
                </div>
              )}

              <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-center text-xs">
                {isSignedIn ? (
                  saveState === "saving" ? (
                    <span className="text-zinc-300">Salvando pontuação no ranking global...</span>
                  ) : saveState === "saved" ? (
                    <span className="text-emerald-300">{saveMessage}</span>
                  ) : saveState === "error" ? (
                    <span className="text-amber-300">{saveMessage}</span>
                  ) : null
                ) : (
                  <span className="text-zinc-300">
                    Recorde salvo localmente.{" "}
                    <Link href="/sign-in" className="font-semibold text-white underline">
                      Entre na conta
                    </Link>{" "}
                    para aparecer no ranking global.
                  </span>
                )}
              </div>

              <div className="flex gap-2.5">
                <Button size="lg" onClick={() => handleStart()} className="flex-1 font-semibold">
                  <RotateCcw className="mr-2 size-4" aria-hidden />
                  Jogar de novo
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  onClick={handleReturnToTitle}
                  className="border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
                >
                  Mapas
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Roteiro das 5 Cidades / Fases */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <MapPin className="size-4 text-primary" aria-hidden />
          <h2 className="font-display text-xl font-semibold">Rota das 5 fases</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {MAP_LIST.map((map) => (
            <button
              key={map.id}
              type="button"
              disabled={hud?.phase !== "title"}
              onClick={() => {
                handleSelectMap(map.id);
                stageRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
              className={cn(
                "flex flex-col justify-between gap-3 rounded-xl border bg-card p-4 text-left transition-colors hover:border-primary/60",
                (hud?.mapId ?? selectedMap) === map.id && "border-primary"
              )}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={map.isFinalStage ? "destructive" : "secondary"} className="text-[10px]">
                    {map.isFinalStage ? "Chefe final" : `Fase ${map.order}`}
                  </Badge>
                  <span className="text-[11px] text-muted-foreground">{map.stateLabel}</span>
                </div>
                <h3 className="font-display text-base font-semibold">{map.name}</h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {map.landmarks.slice(0, 3).join(", ")}
                </p>
              </div>
              <span className="text-[11px] font-medium text-muted-foreground">
                Chefe: <strong className="text-foreground">{map.bossDisplayName}</strong>
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Guia rápido das Armas e Inimigos */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-xl border bg-card p-5">
          <div className="flex items-center gap-2">
            <Swords className="size-4 text-primary" aria-hidden />
            <h2 className="font-display text-lg font-semibold">Arsenal do Ovelhera</h2>
          </div>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {WEAPON_LIST.map((w) => (
              <li key={w.id} className="rounded-lg border bg-muted/30 p-3">
                <div className="flex items-center gap-2">
                  <SkillArt id={w.id} className="size-7 shrink-0" />
                  <span className="text-sm font-semibold">{w.name}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{w.tagline}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-3 rounded-xl border bg-card p-5">
          <div className="flex items-center gap-2">
            <ShieldAlert className="size-4 text-primary" aria-hidden />
            <h2 className="font-display text-lg font-semibold">Inimigos e chefe final</h2>
          </div>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {Object.values(ENEMY_ARCHETYPES).map((enemy) => (
              <li
                key={enemy.id}
                className={cn(
                  "rounded-lg border bg-muted/30 p-3",
                  enemy.isBoss && "border-destructive/40 bg-destructive/5 sm:col-span-2"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                    {enemy.isBoss && <Flame className="size-3.5 text-destructive" aria-hidden />}
                    {enemy.name}
                  </span>
                  <Badge variant={enemy.isBoss ? "destructive" : "secondary"} className="text-[10px]">
                    {
                      {
                        chaser: "Perseguidor",
                        bruiser: "Brigão",
                        tank: "Tanque",
                        skirmisher: "Atirador",
                        boss: "Chefe final",
                      }[enemy.role]
                    }
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {enemy.id === "evostt" && "Rápido e agressivo, aparece em horda logo no começo."}
                  {enemy.id === "lucas_podolski" && "Resistente e constante na perseguição."}
                  {enemy.id === "evangelion" && "Tanque pesado que rende bastante XP."}
                  {enemy.id === "zkug" && "Mantém distância média e dispara projéteis."}
                  {enemy.id === "morango" &&
                    "Chefe final em São Luís (MA). Alterna investida telegrafada e chuva de sementes."}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Ranking Global */}
      <GameLeaderboard currentUserId={user?.id} />
    </div>
  );
}
