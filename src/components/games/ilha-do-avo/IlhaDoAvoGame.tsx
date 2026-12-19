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
  Shirt,
  Star,
  Gem,
  Crown,
  Flame,
  GraduationCap,
  Heart,
  LogOut,
  MapPin,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Shield,
  ShieldAlert,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { submitGameScore } from "@/actions/gameScoreActions";
import { HERO_TRIAL } from "@/lib/games/ilha-do-avo/heroTrial";
import { bossVulnerability, GUARD_SPECIALS } from "@/lib/games/ilha-do-avo/combatBalance";
import {
  loadAccessibilitySettings,
  saveAccessibilitySettings,
  type AccessibilitySettings,
} from "@/lib/games/ilha-do-avo/accessibility";
import {
  MUTATOR_BY_ID,
  mutatorSushiBonusPct,
  sanitizeMutators,
  type MutatorId,
} from "@/lib/games/ilha-do-avo/mutators";
import { bossRushRules } from "@/lib/games/ilha-do-avo/stageEvents";
import { clearGameRun, syncGameRun, uploadGameRun } from "@/actions/gameSaveActions";
import { IlhaDoAvoEngine } from "@/lib/games/ilha-do-avo/engine";
import {
  DIFFICULTIES,
  DIFFICULTY_LIST,
  MAP_DEFINITIONS,
  MAP_LIST,
  SYNERGIES,
} from "@/lib/games/ilha-do-avo/content";
import { challengeSeed, challengeWeekOf } from "@/lib/games/ilha-do-avo/challenge";
import { OVELHERA, RUN_STORY, STAGE_STORY, stageIntro, type StageIntro } from "@/lib/games/ilha-do-avo/lore";
import { HEROES, restoreHero, TALENTS, type Hero, type Talent } from "@/lib/games/ilha-do-avo/progression";
import { DEFAULT_SKIN_ID, skinById } from "@/lib/games/ilha-do-avo/collection";
import { useGameCareer } from "./useGameCareer";
import {
  GAME_SLUG,
  MAP_IDS,
  type DifficultyId,
  type WeaponId,
  type HudSnapshot,
  type MapId,
  type RunSummary,
  type SavedRun,
} from "@/lib/games/ilha-do-avo/types";
import {
  clearSavedRun,
  GUEST_PROFILE,
  loadSavedRun,
  newerSave,
  storeSavedRun,
} from "@/lib/games/ilha-do-avo/savedRun";
import {
  addPendingScore,
  listPendingScores,
  removePendingScore,
  type PendingScore,
} from "@/lib/games/ilha-do-avo/pendingScores";
import type { GameScoreActionResponse } from "@/lib/types";
import { queryKeys } from "@/lib/query-keys";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AudioSettings } from "./AudioSettings";
import { SkillArt } from "./SkillArt";
import { SkillChoices, SkillPaths } from "./SkillChoices";
import { VirtualJoystick } from "./VirtualJoystick";
import { GameGuide } from "./GameGuide";
import { RunSetup } from "./RunSetup";
import { RunAnalysis } from "./RunAnalysis";
import { isTutorialDone, TutorialOverlay } from "./TutorialOverlay";
import { GameSpeech } from "./GameSpeech";

const locationArt = {
  ilha_avo_romeno: TreePalm,
  coronel_fabriciano: Building2,
  rio_de_janeiro: Waves,
  curitiba: Trees,
  sao_luis: Church,
};

/** Visual e arma inicial escolhidos, por perfil. */
const PREFERENCES_KEY = "rastaflix_ovelhera_prefs_v1:";
/** Fases cuja abertura o jogador já viu: nas próximas vezes ela não aparece. */
const SEEN_INTROS_KEY = "rastaflix_ovelhera_seen_intros_v2";
/** Intervalo mínimo entre cópias do save na conta durante o jogo. */
const CLOUD_SAVE_INTERVAL_MS = 60_000;
const LOCAL_BEST_KEY = "rastaflix_ilha_do_avo_best_score";

function isChallengeWeekExpired(week?: string | null): boolean {
  if (!week) return false;
  const accepted = [challengeWeekOf(), challengeWeekOf(new Date(Date.now() - 86_400_000))];
  return !accepted.includes(week);
}

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function IlhaDoAvoGame() {
  const { user, isSignedIn, isLoaded } = useUser();
  const queryClient = useQueryClient();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<IlhaDoAvoEngine | null>(null);
  const submittedRunKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef(new Map<string, Promise<GameScoreActionResponse>>());
  const userId = user?.id;
  // Perfil dono do save local: a conta, ou "guest" para visitante. null enquanto o Clerk carrega.
  const saveProfile = isLoaded ? (userId ?? GUEST_PROFILE) : null;
  const saveProfileRef = useRef<string | null>(saveProfile);
  // Perfil fixado ao iniciar/retomar a partida, para evitar que login no meio de uma run de visitante sobrescreva a nuvem da conta.
  const runProfileRef = useRef<string | null>(null);
  const [confirmSave, setConfirmSave] = useState<"discard" | "weekly" | "free" | "tutorial" | null>(null);
  const [tutorialActive, setTutorialActive] = useState(false);
  const [tutorialMoved, setTutorialMoved] = useState(false);
  const [accessibility, setAccessibility] = useState<AccessibilitySettings>(() => loadAccessibilitySettings());
  const [syncing, setSyncing] = useState(false);
  const [savedRun, setSavedRun] = useState<SavedRun | null>(null);
  const activeRunIdRef = useRef<string | null>(null);
  const lastCloudUploadRef = useRef(0);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [selectedMap, setSelectedMap] = useState<MapId>("ilha_avo_romeno");
  const [difficulty, setDifficulty] = useState<DifficultyId>("normal");
  // Desbloqueios da conta. Visitante joga com o visual clássico e a Pedra.
  const { data: career, isLoading: loadingCareer } = useGameCareer(userId);
  const priorUnlocks = useRef<{ userId: string; heroes: Hero[] } | null>(null);
  useEffect(() => {
    if (!userId || !career?.progress) {
      priorUnlocks.current = null;
      return;
    }
    const before = priorUnlocks.current;
    const { heroes } = career.progress;
    priorUnlocks.current = { userId, heroes };
    if (before?.userId !== userId) return;
    for (const id of heroes) {
      if (!before.heroes.includes(id)) {
        toast.success(`${HEROES[id].name} liberado!`, {
          description: "Escolha a nova versão em Preparar partida no menu do jogo.",
        });
      }
    }
  }, [userId, career?.progress]);
  const [preview, setPreview] = useState<Hero | null>(null);
  const setupButton = useRef<HTMLButtonElement>(null);
  const [preferredHero, setPreferredHero] = useState<Hero>("ovelhera");
  const [preferredTalent, setPreferredTalent] = useState<Talent>("neutro");
  const hero = career?.progress?.heroes.includes(preferredHero) ? preferredHero : "ovelhera";
  const talent = career?.progress?.talents.includes(preferredTalent) ? preferredTalent : "neutro";
  const [preferredSkin, setPreferredSkin] = useState(DEFAULT_SKIN_ID);
  const [preferredStart, setPreferredStart] = useState<WeaponId>("pedra");
  const [preferredMutators, setPreferredMutators] = useState<MutatorId[]>([]);
  const ownedSkins = career?.collection.ownedSkins ?? [DEFAULT_SKIN_ID];
  const unlockedStarts = (career?.collection.startWeapons ?? ["pedra"]) as WeaponId[];
  const skillNodes = career?.collection.skillNodes ?? [];
  const skinId = ownedSkins.includes(preferredSkin) ? preferredSkin : DEFAULT_SKIN_ID;
  const startWeapon = unlockedStarts.includes(preferredStart) ? preferredStart : "pedra";

  useEffect(() => {
    if (!saveProfile) return;
    try {
      const stored = JSON.parse(localStorage.getItem(PREFERENCES_KEY + saveProfile) ?? "{}") as {
        skin?: string;
        startWeapon?: WeaponId;
        hero?: Hero;
        talent?: Talent;
        mutators?: MutatorId[];
      };
      setPreferredHero(restoreHero(stored.hero));
      setPreferredTalent(stored.talent ?? "neutro");
      setPreferredSkin(stored.skin ?? DEFAULT_SKIN_ID);
      setPreferredStart(stored.startWeapon ?? "pedra");
      setPreferredMutators(sanitizeMutators(stored.mutators));
    } catch {
      setPreferredHero("ovelhera");
      setPreferredTalent("neutro");
      setPreferredSkin(DEFAULT_SKIN_ID);
      setPreferredStart("pedra");
      setPreferredMutators([]);
    }
  }, [saveProfile]);

  const savePreferences = useCallback(
    (next: { skin?: string; startWeapon?: WeaponId; hero?: Hero; talent?: Talent; mutators?: MutatorId[] }) => {
      if (!saveProfile) return;
      try {
        localStorage.setItem(PREFERENCES_KEY + saveProfile, JSON.stringify({
          skin: preferredSkin,
          startWeapon: preferredStart,
          hero: preferredHero,
          talent: preferredTalent,
          mutators: preferredMutators,
          ...next,
        }));
      } catch {
        /* ignore */
      }
    },
    [saveProfile, preferredSkin, preferredStart, preferredHero, preferredTalent, preferredMutators]
  );
  const selectSkin = useCallback(
    (id: string) => {
      setPreferredSkin(id);
      savePreferences({ skin: id, startWeapon: preferredStart });
    },
    [preferredStart, savePreferences]
  );
  const engineReady = hud !== null;
  useEffect(() => {
    if (engineReady) engineRef.current?.setSkin(skinById(skinId));
  }, [skinId, engineReady]);

  useEffect(() => {
    if (engineReady) engineRef.current?.setAccessibility(accessibility);
  }, [accessibility, engineReady]);

  const handleAccessibilityChange = useCallback((next: AccessibilitySettings) => {
    setAccessibility(next);
    saveAccessibilitySettings(next);
    engineRef.current?.setAccessibility(next);
  }, []);

  useEffect(() => {
    if (!tutorialActive || tutorialMoved || hud?.phase !== "playing") return;
    const onMoveKey = (e: KeyboardEvent) => {
      if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
        setTutorialMoved(true);
      }
    };
    window.addEventListener("keydown", onMoveKey);
    return () => window.removeEventListener("keydown", onMoveKey);
  }, [tutorialActive, tutorialMoved, hud?.phase]);

  useEffect(() => {
    if (hud?.phase === "title") engineRef.current?.previewHero(preview ?? hero, preview !== null);
  }, [hero, preview, hud?.phase]);

  const [intro, setIntro] = useState<StageIntro | null>(null);
  const openingMap = hud?.phase === "playing" && !hud.bossRush && !hud.trial && hud.stageElapsedSeconds < 2 ? hud.mapId : null;
  useEffect(() => {
    if (!openingMap) {
      setIntro(null);
      return;
    }
    try {
      const seen: unknown = JSON.parse(localStorage.getItem(SEEN_INTROS_KEY) ?? "[]");
      const maps = Array.isArray(seen) ? seen : [];
      if (maps.includes(openingMap)) return;
      localStorage.setItem(SEEN_INTROS_KEY, JSON.stringify([...maps, openingMap]));
    } catch {
      // Continua disponível quando o armazenamento do navegador está bloqueado.
    }
    setIntro(stageIntro(openingMap));
  }, [openingMap]);

  useEffect(() => {
    if (!intro || intro.mapId !== openingMap) return;
    const engine = engineRef.current;
    engine?.setReadingIntro(true);
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      setIntro(null);
    }
    window.addEventListener("keydown", dismiss, true);
    return () => {
      engine?.setReadingIntro(false);
      window.removeEventListener("keydown", dismiss, true);
    };
  }, [intro, openingMap]);
  const [audioOpen, setAudioOpen] = useState(false);
  const [pathsOpen, setPathsOpen] = useState(false);
  const [pauseAction, setPauseAction] = useState<"restart" | "end" | null>(null);
  const [exitFailed, setExitFailed] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
  const inRun = Boolean(hud && hud.phase !== "title");
  const [fitLandscape, setFitLandscape] = useState(false);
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

    const engine = new IlhaDoAvoEngine(
      host,
      (snapshot) => {
        setHud(snapshot);
        if (snapshot.phase !== "paused") {
          setPathsOpen(false);
          setPauseAction(null);
          setExitFailed(false);
        }
        if (snapshot.phase !== "paused" && snapshot.phase !== "title") setAudioOpen(false);
      },
      (save, reason) => {
        const profile = runProfileRef.current ?? saveProfileRef.current ?? GUEST_PROFILE;
        const signedIn =
          profile !== GUEST_PROFILE &&
          saveProfileRef.current !== null &&
          profile === saveProfileRef.current;
        if (save) {
          const stored = storeSavedRun(profile, save);
          activeRunIdRef.current = save.runId;
          // Cópia na conta: nos momentos-chave, e no máximo a cada minuto durante o jogo
          const now = Date.now();
          if (signedIn && (reason === "checkpoint" || now - lastCloudUploadRef.current >= CLOUD_SAVE_INTERVAL_MS)) {
            lastCloudUploadRef.current = now;
            void uploadGameRun(GAME_SLUG, save).catch(() => undefined);
          }
          return stored;
        } else {
          clearSavedRun(profile);
          setSavedRun(null);
          const runId = activeRunIdRef.current;
          runProfileRef.current = null;
          if (signedIn && runId) void clearGameRun(GAME_SLUG, runId).catch(() => undefined);
          return true;
        }
      }
    );
    engineRef.current = engine;
    if (process.env.NODE_ENV !== "production") {
      // Acesso ao motor pelo console, só em desenvolvimento
      (window as unknown as { __ovelhera?: IlhaDoAvoEngine }).__ovelhera = engine;
    }

    // Fechar ou recarregar a aba: grava o estado mais recente antes de sair
    const onPageHide = () => engine.persistNow();
    window.addEventListener("pagehide", onPageHide);

    return () => {
      window.removeEventListener("pagehide", onPageHide);
      if (process.env.NODE_ENV !== "production") {
        delete (window as unknown as { __ovelhera?: IlhaDoAvoEngine }).__ovelhera;
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Procura uma partida salva deste perfil (a conta e o visitante têm saves separados)
  useEffect(() => {
    setConfirmSave(null);
    setPreview(null);
    setSyncing(false);
    saveProfileRef.current = saveProfile;
    if (!saveProfile) return;
    const local = loadSavedRun(saveProfile);
    setSavedRun(local);
    if (saveProfile === GUEST_PROFILE) return;

    // Com conta: compara com a cópia guardada no servidor (outro aparelho ou aba)
    let cancelled = false;
    const initialRunId = activeRunIdRef.current;
    setSyncing(true);
    const unavailable = () => {
      if (cancelled) return;
      cancelled = true;
      setSyncing(false);
      toast.warning("Sincronização indisponível. Usando o progresso deste navegador.");
    };
    const timeout = window.setTimeout(unavailable, 8000);
    void syncGameRun(
      GAME_SLUG,
      local ? { runId: local.runId, phase: local.phase, endlessMode: local.endlessMode } : null
    )
      .then((res) => {
        // Não sobrescreva uma partida iniciada ou retomada durante a consulta.
        if (cancelled || activeRunIdRef.current !== initialRunId) return;
        if (!res.success) return unavailable();
        let current = local;
        if (current && res.localFinished) {
          // A partida já terminou em outro lugar: não pode ser reaberta
          clearSavedRun(saveProfile);
          current = null;
        }
        const latest = newerSave(current, res.cloud ?? null);
        if (latest && latest !== current) {
          storeSavedRun(saveProfile, latest);
        } else if (
          latest &&
          current &&
          latest === current &&
          (!res.cloud ||
            res.cloud.runId !== latest.runId ||
            res.cloud.savedAt < latest.savedAt ||
            res.cloud.elapsedSeconds < latest.elapsedSeconds ||
            res.cloud.endlessMode !== latest.endlessMode)
        ) {
          // O save local venceu a nuvem (ou a nuvem estava vazia): reenvia para sincronizar entre aparelhos.
          lastCloudUploadRef.current = Date.now();
          void uploadGameRun(GAME_SLUG, latest).catch(() => undefined);
        }
        current = latest;
        // Só oferece o save se o jogador ainda está na tela inicial
        if (engineRef.current?.serializeRun() === null) setSavedRun(current);
      })
      .catch(unavailable)
      .finally(() => {
        window.clearTimeout(timeout);
        if (!cancelled) setSyncing(false);
      });
    return () => {
      window.clearTimeout(timeout);
      cancelled = true;
    };
  }, [saveProfile]);

  useEffect(() => {
    const onFsChange = () => {
      const nativeFs = Boolean(document.fullscreenElement);
      setIsFullscreen(nativeFs);
      if (nativeFs) setPseudoFullscreen(false);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Ao girar o celular, o cabeçalho do site não pode empurrar o controle
  // para fora da tela. Sair manualmente continua valendo até a próxima rotação.
  useEffect(() => {
    const shortScreen = window.matchMedia("(orientation: landscape) and (max-height: 500px) and (any-pointer: coarse)");
    const fit = () => setFitLandscape(inRun && shortScreen.matches && !document.fullscreenElement);
    fit();
    shortScreen.addEventListener("change", fit);
    return () => shortScreen.removeEventListener("change", fit);
  }, [inRun]);

  const cssFullscreen = pseudoFullscreen || fitLandscape;
  useEffect(() => {
    if (!cssFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [cssFullscreen]);

  // Envia um resultado e o remove da fila local, a menos que a falha seja temporária.
  const sendPendingScore = useCallback(
    (pending: PendingScore): Promise<GameScoreActionResponse> => {
      const { runId, mode } = pending.payload;
      const key = `${pending.userId}:${runId}:${mode}`;
      const requests = inFlightRef.current;
      const existing = requests.get(key);
      if (existing) return existing;
      const send = async (): Promise<GameScoreActionResponse> => {
        // Um resultado do infinito depende da campanha confirmada, inclusive após ficar offline.
        if (mode === "endless") {
          const campaign = requests.get(`${pending.userId}:${runId}:campaign`);
          if (campaign) await campaign;
          if (listPendingScores(pending.userId).some((p) => p.payload.runId === runId && p.payload.mode === "campaign")) {
            return { success: false, retryable: true };
          }
        }
        const res = await submitGameScore(pending.payload);
        if (res.success || !res.retryable) removePendingScore(pending);
        if (res.success) void queryClient.invalidateQueries({ queryKey: queryKeys.games.all });
        return res;
      };
      const request = send()
        .catch(() => ({ success: false, retryable: true }))
        .finally(() => requests.delete(key));
      requests.set(key, request);
      return request;
    },
    [queryClient]
  );

  // Salva o resumo de uma run (recorde local + ranking global). Idempotente por run.
  const persistSummary = useCallback(
    (summary: RunSummary) => {
      setLocalBest((prev) => {
        const next = Math.max(prev, summary.score);
        try {
          localStorage.setItem(LOCAL_BEST_KEY, String(next));
        } catch {
          /* ignore */
        }
        return next;
      });

      if (!isSignedIn || !userId) {
        setSaveState("idle");
        setSaveMessage("");
        return;
      }

      // Uma submissão por partida e modalidade (a campanha vencida e sua
      // continuação no infinito compartilham o runId). Só trava após confirmar conta.
      const submissionKey = `${summary.runId}:${summary.mode}`;
      if (submittedRunKeyRef.current === submissionKey) return;
      submittedRunKeyRef.current = submissionKey;

      const pending: PendingScore = {
        userId,
        payload: {
          gameSlug: GAME_SLUG,
          score: summary.score,
          kills: summary.kills,
          levelReached: summary.level,
          survivalSeconds: summary.survivalSeconds,
          bossesDefeated: summary.bossesDefeated,
          weaponsUsed: summary.weaponsUsed,
          seed: summary.seed,
          runId: summary.runId,
          rulesVersion: summary.rulesVersion,
          mode: summary.mode,
          outcome: summary.outcome,
          startMap: summary.startMapId,
          reachedMap: summary.mapId,
          defeatedBy: summary.defeatedBy.slice(0, 80),
          loadout: summary.loadout,
          stats: summary.stats,
          difficulty: summary.difficulty,
          challengeWeek: summary.challengeWeek,
          startWeapon: summary.startWeapon,
        },
      };
      // Grava antes de enviar: se a rede cair ou a aba fechar, o resultado é reenviado depois
      addPendingScore(pending);

      setSaveState("saving");
      void sendPendingScore(pending).then((res) => {
        if (submittedRunKeyRef.current !== submissionKey) return;
        if (res.success) {
          setSaveState("saved");
          setSaveMessage(res.message ?? "Pontuação salva no ranking.");
          if (res.isNewPersonalBest) {
            toast.success("Novo recorde pessoal no ranking");
          }
        } else {
          setSaveState("error");
          setSaveMessage(
            res.retryable
              ? "Sem conexão com o ranking. Sua pontuação está guardada e será enviada automaticamente."
              : (res.message ?? "Não foi possível salvar no ranking.")
          );
        }
      });
    },
    [isSignedIn, userId, sendPendingScore]
  );

  // Reenvia resultados que ficaram pendentes (queda de rede, aba fechada no meio do envio)
  useEffect(() => {
    if (!isSignedIn || !userId) return;
    const flush = () => {
      const queue = listPendingScores(userId);
      queue.sort((a, b) => Number(a.payload.mode === "endless") - Number(b.payload.mode === "endless"));
      for (const pending of queue) void sendPendingScore(pending);
    };
    flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [isSignedIn, userId, sendPendingScore]);

  // Auto-salva pontuação ao encerrar a run (gameover ou vitória final)
  useEffect(() => {
    if (!hud || hud.bossRush || hud.trial || (hud.phase !== "gameover" && hud.phase !== "victory") || !hud.summary) return;
    persistSummary(hud.summary);
  }, [hud, persistSummary]);

  // Registra o abandono somente ao encerrar ou reiniciar a partida.
  const saveInProgressRun = useCallback(() => {
    const summary = engineRef.current?.getInProgressSummary();
    if (summary) persistSummary(summary);
  }, [persistSummary]);

  const handleReturnToTitle = useCallback(() => {
    saveInProgressRun();
    runProfileRef.current = null;
    setTutorialActive(false);
    if (hud) setSelectedMap(hud.mapId);
    engineRef.current?.returnToTitle();
  }, [hud, saveInProgressRun]);

  const handleSaveAndExit = useCallback(() => {
    const save = engineRef.current?.saveAndExit();
    if (!save) {
      setExitFailed(true);
      return;
    }
    runProfileRef.current = null;
    setTutorialActive(false);
    setSavedRun(save);
    setSelectedMap(save.mapId);
  }, []);

  const handleSelectMap = useCallback((mapId: MapId) => {
    setSelectedMap(mapId);
    engineRef.current?.selectMap(mapId);
  }, []);

  const selectFromGuide = useCallback((id: MapId) => {
    handleSelectMap(id);
    stageRef.current?.scrollIntoView({
      block: "center",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }, [handleSelectMap]);

  const closeSetup = (map?: MapId) => {
    setPreview(null);
    if (map) handleSelectMap(map);
    requestAnimationFrame(() => setupButton.current?.focus({ preventScroll: true }));
  };

  const tryHero = (id: Hero, weapon: WeaponId) => {
    setTutorialActive(false);
    engineRef.current?.startNewRun(HERO_TRIAL.map, { trial: true, hero: id, startWeapon: weapon });
    if (!document.fullscreenElement && !pseudoFullscreen) stageRef.current?.scrollIntoView({ block: "center" });
  };

  const leaveTrial = () => {
    engineRef.current?.returnToTitle();
    engineRef.current?.selectMap(selectedMap);
    requestAnimationFrame(() => {
      const selected = stageRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      selected?.focus({ preventScroll: true });
    });
  };

  const handleResume = useCallback(() => {
    if (!savedRun) return;
    submittedRunKeyRef.current = null;
    setSaveState("idle");
    setSaveMessage("");
    setTutorialActive(false);
    runProfileRef.current = saveProfileRef.current ?? GUEST_PROFILE;
    const resumed = engineRef.current?.resumeRun(savedRun);
    if (resumed) {
      activeRunIdRef.current = savedRun.runId;
      setSelectedMap(savedRun.mapId);
      setSavedRun(null);
      if (!document.fullscreenElement && !pseudoFullscreen) stageRef.current?.scrollIntoView({ block: "center" });
    } else {
      runProfileRef.current = null;
      // Save de uma versão antiga das regras: não dá para retomar
      if (saveProfile) clearSavedRun(saveProfile);
      setSavedRun(null);
      toast.error("Essa partida foi salva em uma versão antiga do jogo e não pode ser retomada.");
    }
  }, [savedRun, saveProfile, pseudoFullscreen]);

  // Descartar encerra a partida salva: ela é registrada como abandonada, uma única vez
  const discardSavedRun = useCallback(() => {
    if (!savedRun) return;
    const summary = savedRun.abandonSummary;
    if (summary && savedRun.phase !== "victory" && (summary.score > 0 || summary.kills > 0)) persistSummary(summary);
    if (saveProfile) clearSavedRun(saveProfile);
    if (saveProfile && saveProfile !== GUEST_PROFILE) {
      void clearGameRun(GAME_SLUG, savedRun.runId).catch(() => undefined);
    }
    setSavedRun(null);
  }, [savedRun, saveProfile, persistSummary]);

  const handleStart = useCallback(
    (overrideMapId?: MapId, mode: "free" | "weekly" | "same" | "rush" | "tutorial" = "free") => {
      if (mode === "rush" || (mode === "same" && hud?.bossRush)) {
        setTutorialActive(false);
        setSelectedMap(MAP_IDS[0]);
        engineRef.current?.startNewRun(MAP_IDS[0], { bossRush: true });
        if (!document.fullscreenElement && !pseudoFullscreen) stageRef.current?.scrollIntoView({ block: "center" });
        return;
      }
      // Começar outra partida encerra a que estava salva
      discardSavedRun();
      // Reiniciar no meio de uma run também conta como abandonar: salva antes
      saveInProgressRun();
      submittedRunKeyRef.current = null;
      setSaveState("idle");
      setSaveMessage("");
      runProfileRef.current = saveProfileRef.current ?? GUEST_PROFILE;
      // "same" repete as regras da partida atual (reiniciar fase, jogar de novo)
      const isTutorialRun = mode === "tutorial";
      const weekly = !isTutorialRun && (mode === "weekly" || (mode === "same" && Boolean(hud?.challengeWeek)));
      const week = challengeWeekOf();
      // O desafio semanal tem regras fixas: primeira fase, dificuldade normal, semente da semana.
      // Em "Jogar de novo" após retomada, preserva startMapId para manter Campanha como Campanha.
      const target =
        isTutorialRun || weekly
          ? MAP_IDS[0]
          : (overrideMapId ?? (mode === "same" ? (hud?.summary?.startMapId ?? hud?.startMapId ?? selectedMap) : selectedMap));
      setSelectedMap(target);
      const runDifficulty = isTutorialRun || weekly ? "normal" : mode === "same" && hud ? hud.difficulty : difficulty;
      const runMutators =
        isTutorialRun || weekly
          ? []
          : mode === "same" && hud
            ? sanitizeMutators(hud.mutators ?? preferredMutators)
            : preferredMutators;
      const shouldShowTutorial =
        isTutorialRun ||
        (mode === "free" && target === MAP_IDS[0] && runDifficulty === "normal" && !isTutorialDone());
      setTutorialActive(shouldShowTutorial);
      setTutorialMoved(false);
      engineRef.current?.startNewRun(
        target,
        weekly
          ? { seed: challengeSeed(week), difficulty: "normal", challengeWeek: week }
          : isTutorialRun
            ? { difficulty: "normal", startWeapon, hero, talent, skills: skillNodes, mutators: [] }
            : mode === "same" && hud
              ? {
                  difficulty: hud.difficulty,
                  startWeapon: hud.startWeapon,
                  hero: hud.hero,
                  talent: hud.talent,
                  skills: skillNodes,
                  mutators: runMutators,
                }
              : { difficulty, startWeapon, hero, talent, skills: skillNodes, mutators: runMutators }
      );
      if (!document.fullscreenElement && !pseudoFullscreen) stageRef.current?.scrollIntoView({ block: "center" });
    },
    [selectedMap, difficulty, startWeapon, hero, talent, skillNodes, preferredMutators, hud, pseudoFullscreen, saveInProgressRun, discardSavedRun]
  );

  const handleJoystickMove = useCallback((dx: number, dz: number) => {
    if (Math.hypot(dx, dz) > 0.1) setTutorialMoved(true);
    engineRef.current?.setVirtualMove(dx, dz);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const el = stageRef.current;
    if (!el) return;
    if (cssFullscreen) {
      setFitLandscape(false);
      setPseudoFullscreen(false);
      return;
    }
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        setIsFullscreen(false);
      }
      return;
    }
    if (typeof el.requestFullscreen === "function") {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        /* Fallback CSS para navegadores móveis (ex.: iOS Safari) */
      }
    }
    setPseudoFullscreen(true);
  }, [cssFullscreen]);

  const bossHud = hud?.boss ?? null;
  const minibossHud = hud?.miniboss ?? null;
  const expanded = isFullscreen || cssFullscreen;
  const savedChallengeExpired = isChallengeWeekExpired(savedRun?.challengeWeek);
  const hpPct = hud ? Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100)) : 100;
  const xpPct = hud ? Math.max(0, Math.min(100, (hud.xp / Math.max(1, hud.xpToNext)) * 100)) : 0;
  const activeMapDef = MAP_DEFINITIONS[hud?.mapId ?? selectedMap];
  const promptAudio = hud?.phase === "title" && hud.needsAudioGesture && !hud.muted && hud.music > 0;
  const stageWidth = stageRef.current?.clientWidth ?? 0;
  const stageHeight = stageRef.current?.clientHeight ?? 0;
  const compactTutorial = stageWidth < 640 || stageHeight < 500;

  return (
    <div className="space-y-4">
      {/* Arena 3D + HUD */}
      <div
        ref={stageRef}
        onClick={() => engineRef.current?.enableTitleAudio()}
        style={
          expanded
            ? {
                paddingTop: "env(safe-area-inset-top)",
                paddingBottom: "env(safe-area-inset-bottom)",
                paddingLeft: "env(safe-area-inset-left)",
                paddingRight: "env(safe-area-inset-right)",
              }
            : undefined
        }
        className={cn(
          "@container relative overflow-hidden border bg-black shadow-2xl select-none",
          hud?.phase === "playing" && "overscroll-none [-webkit-touch-callout:none]",
          expanded
            ? "fixed inset-0 z-[100] h-dvh w-full rounded-none border-0"
            : "h-[min(76svh,840px)] min-h-[min(565px,calc(100svh-1rem))] w-full rounded-2xl md:min-h-[min(505px,calc(100svh-1rem))]"
        )}
      >
        {/* Canvas WebGL Three.js */}
        <div ref={canvasHostRef} className="absolute inset-0 h-full w-full" />

        {hud?.phase === "playing" && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(ellipse, transparent 50%, rgba(15,17,37,.19)), radial-gradient(ellipse, transparent 53%, rgba(235,39,53,${accessibility.reduceFlash ? 0 : hud.hurt * 0.66}))`,
            }}
          />
        )}

        {/* Números de dano flutuantes (posicionamento via translate3d sem filtro CSS caro) */}
        {hud && hud.phase === "playing" && accessibility.showDamageNumbers && hud.damageNumbers.length > 0 && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {hud.damageNumbers.map((d) => {
              const style =
                stageWidth > 0 && stageHeight > 0
                  ? {
                      left: 0,
                      top: 0,
                      opacity: d.alpha,
                      textShadow: "0 2px 0 #22192b, 1px 0 2px #22192b, -1px 0 2px #22192b",
                      transform: `translate3d(${((d.x * stageWidth) / 100).toFixed(1)}px, ${((d.y * stageHeight) / 100).toFixed(1)}px, 0) translate(-50%, -50%)`,
                      willChange: "transform, opacity",
                    }
                  : {
                      left: `${d.x}%`,
                      top: `${d.y}%`,
                      opacity: d.alpha,
                      textShadow: "0 2px 0 #22192b, 1px 0 2px #22192b, -1px 0 2px #22192b",
                      transform: "translate3d(-50%, -50%, 0)",
                    };
              return (
                <span
                  key={d.id}
                  style={style}
                  className={cn(
                    "absolute font-display text-sm font-bold tabular-nums",
                    d.kind === "crit" && "text-base text-yellow-300",
                    d.kind === "heal" && "text-base text-sky-300",
                    d.kind === "player" && "text-base text-rose-400",
                    d.kind === "normal" && "text-white"
                  )}
                >
                  {d.text}
                </span>
              );
            })}
          </div>
        )}

        {/* HUD durante Gameplay */}
        {hud && hud.phase === "playing" && (
          <>
            {/* Barra de XP fina no topo absoluto */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-2 bg-black/60">
              <div
                className={cn("h-full transition-[width] duration-150", hud.trial ? "bg-amber-300" : "bg-emerald-400")}
                style={{ width: `${hud.trial ? 100 * (1 - hud.elapsedSeconds / HERO_TRIAL.duration) : xpPct}%` }}
              />
            </div>

            {/* Zona Superior da HUD */}
            <div
              style={expanded ? { top: "calc(0.75rem + env(safe-area-inset-top))", left: "env(safe-area-inset-left)", right: "env(safe-area-inset-right)" } : undefined}
              className="pointer-events-none absolute inset-x-0 top-3 z-20 grid grid-cols-[auto_1fr_auto] items-start gap-1 px-1 @min-[400px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] @min-[400px]:px-2 @min-[720px]:px-4"
            >
              {/* Vida, habilidades e passivas */}
              <div className="flex min-w-0 flex-col items-start gap-2 @max-[400px]:w-[clamp(5rem,30cqw,7.5rem)]">
                <div className="flex items-center gap-1 rounded-lg border border-white/15 bg-black/75 px-1 py-1.5 text-white @min-[400px]:gap-1.5 @min-[400px]:px-2.5 [@media(hover:hover)_and_(pointer:fine)]:bg-black/65 [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-md">
                  <span className="flex size-6 items-center justify-center rounded-md bg-white font-display text-xs font-bold text-black tabular-nums @min-[400px]:size-7">
                    {hud.level}
                  </span>
                  <div className="w-13 @min-[350px]:w-17 @min-[550px]:w-28 @min-[920px]:w-36">
                    <div className="mb-0.5 flex items-center justify-between text-[11px] font-semibold">
                      <span className="hidden items-center gap-1 text-rose-300 @min-[350px]:inline-flex @max-[550px]:text-[0px]">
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

                <div className="flex flex-col items-start gap-1">
                  {([
                    { label: "Habilidades", slots: hud.weapons, Icon: Swords, color: "text-amber-300" },
                    { label: "Passivas", slots: hud.passives, Icon: Gem, color: "text-teal-300" },
                  ] as const).map(({ label, slots, Icon, color }) =>
                    slots.length > 0 && (
                      <div key={label} role="group" aria-label={label} className="flex items-center gap-0.5 rounded-lg bg-slate-950/75 p-0.5 @min-[680px]:gap-1 @min-[680px]:p-1">
                        <Icon aria-hidden className={cn("mx-0.5 size-3 @min-[680px]:size-4", color)} />
                        {slots.map((slot) => (
                          <span
                            key={slot.id}
                            title={`${slot.name} · Nível ${slot.level}`}
                            className="relative grid size-[22px] shrink-0 place-items-center rounded-md border bg-[#141527] @min-[480px]:size-7 @min-[680px]:size-8"
                            style={{ borderColor: slot.evolved ? "#ffc535" : slot.color }}
                          >
                            <SkillArt id={slot.id} className="size-[18px] @min-[480px]:size-6" />
                            <span className="sr-only">{slot.name}, nível {slot.level}</span>
                            <span aria-hidden className="absolute -right-0.5 -bottom-0.5 rounded bg-[#13152b] px-0.5 text-[9px] leading-tight font-black text-amber-200 @min-[680px]:text-[11px]">
                              {slot.evolved ? <Star className="size-3" fill="currentColor" /> : slot.level}
                            </span>
                          </span>
                        ))}
                      </div>
                    )
                  )}
                </div>

                {(hud.redBullBoostRemaining > 0 || hud.reviveReady || (hud.activeSynergies && hud.activeSynergies.length > 0)) && (
                  <div className="flex flex-wrap items-center gap-1">
                    {hud.redBullBoostRemaining > 0 && (
                      <div className="inline-flex w-fit items-center gap-1 rounded-md border border-sky-400/50 bg-sky-950/85 px-2 py-0.5 text-[11px] font-semibold text-sky-200 [@media(hover:hover)_and_(pointer:fine)]:bg-sky-500/25 [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-sm">
                        <Zap className="size-3 fill-sky-300 text-sky-300" aria-hidden />
                        Red Boy <span className="tabular-nums">{hud.redBullBoostRemaining.toFixed(1)}s</span>
                      </div>
                    )}
                    {hud.reviveReady && (
                      <div
                        title="Segunda chance pronta (Árvore de Habilidades)"
                        className="inline-flex w-fit items-center gap-1 rounded-md border border-emerald-400/55 bg-emerald-950/85 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-200"
                      >
                        <Shield className="size-3 text-emerald-300" aria-hidden />
                        <span className="hidden @min-[550px]:inline">Reviver</span>
                      </div>
                    )}
                    {hud.activeSynergies && hud.activeSynergies.length > 0 && (
                      <div
                        title={hud.activeSynergies
                          .map((id) => SYNERGIES.find((s) => s.id === id)?.name ?? id)
                          .join(" · ")}
                        className="inline-flex w-fit items-center gap-1 rounded-md border border-amber-300/45 bg-slate-950/85 px-1.5 py-0.5 text-[11px] font-semibold text-amber-200"
                      >
                        <Sparkles className="size-3 text-amber-300" aria-hidden />
                        <span className="tabular-nums @min-[760px]:hidden">{hud.activeSynergies.length}</span>
                        <span className="hidden @min-[760px]:inline">
                          {hud.activeSynergies.length === 1
                            ? (SYNERGIES.find((s) => s.id === hud.activeSynergies![0])?.name ?? "1 sinergia")
                            : `${hud.activeSynergies.length} sinergias`}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Centro: Fase atual + Cronômetro + Boss / Miniboss + Portal */}
              <div className="relative flex flex-col items-center gap-1.5">
                <div className="flex flex-col items-center justify-center gap-0 rounded-lg border border-white/15 bg-slate-950/85 px-1.5 py-1 text-white @min-[600px]:flex-row @min-[600px]:gap-2 @min-[600px]:px-3 [@media(hover:hover)_and_(pointer:fine)]:bg-slate-950/80 [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-md">
                  <span className="hidden items-center gap-1 text-xs font-medium text-white/80 @min-[925px]:inline-flex">
                    <MapPin className="size-3.5" aria-hidden />
                    {hud.mapOrder}/{hud.totalMaps} {hud.mapName}
                  </span>
                  <span className="hidden h-4 w-px bg-white/20 @min-[925px]:block" />
                  <span className="font-display text-sm font-bold tracking-tight tabular-nums @min-[600px]:text-lg">
                    {hud.trial ? (
                      <span className={hud.elapsedSeconds >= HERO_TRIAL.duration - 10 ? "text-rose-300" : "text-amber-200"}>
                        <span className="mr-1 hidden text-xs @min-[480px]:inline">Teste</span>
                        {formatClock(HERO_TRIAL.duration - hud.elapsedSeconds)}
                      </span>
                    ) : formatClock(hud.elapsedSeconds)}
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

                <div
                  className={cn(
                    "absolute left-1/2 flex w-[min(78cqw,420px)] -translate-x-1/2 flex-col items-center gap-1.5 text-center @min-[600px]:top-[calc(100%+0.45rem)] @min-[600px]:w-[min(66cqw,420px)]",
                    hud.passives.length > 0 ? "top-[calc(100%+5.75rem)]" : "top-[calc(100%+4.25rem)]"
                  )}
                >
                  {/* Barra de HP do Boss da Fase / Boss Final Morango */}
                  {bossHud && (() => {
                    const guardTotal = bossHud.guardTotal ?? GUARD_SPECIALS;
                    const specials = bossHud.specials;
                    const vulnMult = specials !== null ? bossVulnerability(specials, guardTotal) : 1;
                    return (
                      <div
                        className={cn(
                          "w-full max-w-80 rounded-lg border bg-black/88 px-2 py-1.5 text-white shadow-lg [@media(hover:hover)_and_(pointer:fine)]:bg-black/85 [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-md",
                          bossHud.enraged || bossHud.isFinalBoss ? "border-rose-500/80" : "border-amber-400/70"
                        )}
                      >
                        <div className="mb-1 flex items-center justify-between gap-1 text-xs font-bold">
                          <span
                            className={cn(
                              "inline-flex min-w-0 items-center gap-1 truncate",
                              bossHud.isFinalBoss ? "text-rose-300" : "text-amber-300"
                            )}
                          >
                            <Crown className="size-3.5 shrink-0" aria-hidden />
                            <span className="truncate">{bossHud.name}</span>
                            {bossHud.enraged && (
                              <span className="shrink-0 rounded bg-rose-500 px-1 py-0.5 text-[9px] leading-none font-black tracking-wider text-white uppercase">
                                FÚRIA
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 tabular-nums text-white/80">
                            {bossHud.hp}/{bossHud.maxHp}
                          </span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-white/15">
                          <div
                            className={cn(
                              "h-full transition-[width] duration-150",
                              bossHud.enraged || bossHud.isFinalBoss ? "bg-rose-500" : "bg-amber-400"
                            )}
                            style={{
                              width: `${Math.max(0, Math.min(100, (bossHud.hp / Math.max(1, bossHud.maxHp)) * 100))}%`,
                            }}
                          />
                        </div>
                        {specials !== null && (
                          <p className="mt-1 text-center text-[11px] font-bold text-amber-300">
                            {specials < guardTotal
                              ? `Guarda · metade do dano · ${specials}/${guardTotal} especiais`
                              : specials === guardTotal
                                ? "Guarda quebrada · dano normal"
                                : `Guarda aberta · dano ×${vulnMult}`}
                          </p>
                        )}
                      </div>
                    );
                  })()}

                  {/* Barra compacta de HP do Miniboss (Elite da fase) */}
                  {!bossHud && minibossHud && (
                    <div className="w-full max-w-68 rounded-lg border border-orange-400/70 bg-black/85 px-2 py-1 text-white shadow-lg">
                      <div className="mb-0.5 flex items-center justify-between gap-1 text-[11px] font-bold">
                        <span className="inline-flex min-w-0 items-center gap-1 truncate text-orange-300">
                          <Flame className="size-3 shrink-0" aria-hidden />
                          <span className="truncate">{minibossHud.name}</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-white/80">
                          {minibossHud.hp}/{minibossHud.maxHp}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/15">
                        <div
                          className="h-full bg-orange-400 transition-[width] duration-150"
                          style={{
                            width: `${Math.max(0, Math.min(100, (minibossHud.hp / Math.max(1, minibossHud.maxHp)) * 100))}%`,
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
                      className="pointer-events-auto inline-flex min-h-9 items-center gap-2 rounded-lg border border-sky-400/70 bg-sky-950/92 px-3.5 py-1.5 text-xs font-semibold text-sky-100 shadow-lg transition-colors hover:bg-sky-900 [@media(any-pointer:coarse)]:min-h-11 [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-md"
                    >
                      <Compass className="size-4 shrink-0 text-sky-300" aria-hidden />
                      <span>
                        Portal pra {hud.portal.targetMapName}!
                        <span className="[@media(any-pointer:coarse)]:hidden"> Entra ou aperta E, boi.</span>
                        <span className="hidden [@media(any-pointer:coarse)]:inline"> Toque ou entre!</span>
                        {" "}({hud.portal.distance} m)
                      </span>
                      <ArrowRight className="size-3.5 shrink-0" aria-hidden />
                    </button>
                  )}

                  {/* Banner breve */}
                  {hud.banner && !hud.portal && !(tutorialActive && compactTutorial && hud.elapsedSeconds < 4) && (
                    <div
                      key={hud.banner.id}
                      className={cn(
                        "rounded-md border px-3 py-1 text-xs font-semibold shadow-lg sm:text-sm [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-md",
                        hud.banner.tone === "boss" && "border-rose-400/70 bg-rose-950/90 text-rose-100",
                        hud.banner.tone === "pickup" && "border-sky-400/60 bg-sky-950/90 text-sky-100",
                        hud.banner.tone === "wave" && "border-white/25 bg-black/85 text-white",
                        hud.banner.tone === "info" && "border-white/20 bg-black/80 text-white"
                      )}
                    >
                      {hud.banner.text}
                    </div>
                  )}
                </div>
              </div>

              {/* Direita: Score, Kills, Contagem de Mobs e Ações */}
              <div className="pointer-events-auto flex flex-col items-end gap-1.5">
                <div className="flex items-center gap-0.5 @min-[400px]:gap-1.5">
                  <div className="absolute top-12 right-2 flex items-center gap-2 rounded-lg border border-white/15 bg-black/75 px-2 py-1 text-xs font-semibold text-white @min-[740px]:static @min-[740px]:py-1.5 [@media(any-pointer:coarse)]:top-14 [@media(hover:hover)_and_(pointer:fine)]:bg-black/65 [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-md">
                    <span className="hidden font-display text-sm font-bold text-white tabular-nums @min-[550px]:block">
                      {hud.trial ? `${hud.trial.damage.toLocaleString("pt-BR")} dano` : hud.score.toLocaleString("pt-BR")}
                    </span>
                    <span className="inline-flex items-center gap-1 text-white/80 tabular-nums">
                      <Skull className="size-3.5 text-rose-400" aria-hidden />
                      {hud.kills}
                    </span>
                    {(bossHud || tutorialActive) && hud.combo >= 3 && (
                      <span className="font-display text-xs font-bold text-yellow-300 italic tabular-nums @min-[600px]:hidden">
                        {hud.combo}×
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleMute()}
                    aria-label={hud.muted ? "Ativar som" : "Silenciar som"}
                    className="flex size-8 items-center justify-center rounded-lg border border-white/15 bg-black/75 text-white transition-colors hover:bg-black/90 @max-[310px]:absolute @max-[310px]:top-12 @max-[310px]:right-16 [@media(any-pointer:coarse)]:size-11 [@media(hover:hover)_and_(pointer:fine)]:bg-black/65 [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-md"
                  >
                    {hud.muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    aria-label={expanded ? "Sair da tela cheia" : "Tela cheia"}
                    className="flex size-8 items-center justify-center rounded-lg border border-white/15 bg-black/75 text-white transition-colors hover:bg-black/90 [@media(any-pointer:coarse)]:size-11 [@media(hover:hover)_and_(pointer:fine)]:bg-black/65 [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-md"
                  >
                    {expanded ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => engineRef.current?.togglePause()}
                    aria-label="Pausar"
                    className="flex size-8 items-center justify-center rounded-lg border border-white/15 bg-black/75 text-white transition-colors hover:bg-black/90 [@media(any-pointer:coarse)]:size-11 [@media(hover:hover)_and_(pointer:fine)]:bg-black/65 [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-md"
                  >
                    <Pause className="size-4" />
                  </button>
                </div>
              </div>
            </div>

            {hud.combo >= 3 && (
              <div
                className={cn(
                  "pointer-events-none absolute top-24 right-3 text-right font-display font-bold text-yellow-300 italic drop-shadow-[0_2px_1px_#1a1128] @min-[740px]:top-16 [@media(any-pointer:coarse)]:top-26 [@media(any-pointer:coarse)]:@min-[740px]:top-16",
                  (bossHud || tutorialActive) && "hidden @min-[600px]:block"
                )}
              >
                <div className="text-base leading-none @min-[500px]:text-2xl">{hud.combo}×</div>
                <div className="text-[10px] tracking-widest uppercase">Combo</div>
                <div className="mt-0.5 h-1 overflow-hidden rounded bg-slate-900/60">
                  <div className="h-full bg-yellow-300" style={{ width: `${hud.comboRemaining * 100}%` }} />
                </div>
              </div>
            )}

            {intro && hud.phase === "playing" && intro.mapId === hud.mapId && (
              <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center overscroll-contain bg-slate-950/60 p-3">
                <section role="dialog" aria-label={intro.title} className="max-h-full w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-amber-200/40 bg-[#13172bf7] p-4 text-white shadow-2xl sm:p-6">
                  <p className="text-[11px] font-bold tracking-[.12em] text-amber-300 uppercase">{intro.kicker}</p>
                  <h3 className="mt-1 font-display text-2xl font-bold">{intro.title}</h3>
                  {intro.mapId === MAP_IDS[0] && (
                    <p className="mt-3 text-sm leading-relaxed text-slate-200">{RUN_STORY.opening}</p>
                  )}
                  <p className="mt-2 text-sm leading-relaxed text-slate-200">{intro.body}</p>
                  <p className="mt-3 border-t border-white/15 pt-3 text-sm font-semibold text-emerald-200">{intro.objective}</p>
                  <button type="button" onClick={() => setIntro(null)}
                    className="mt-4 min-h-11 rounded-lg bg-amber-400 px-5 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300">
                    Pular introdução
                  </button>
                </section>
              </div>
            )}

            {hud.speech && !intro && hud.phase === "playing" && (
              <GameSpeech speech={hud.speech} width={stageWidth} height={stageHeight}
                busyTop={Boolean(tutorialActive || bossHud || minibossHud || hud.banner)}
                reduced={accessibility.reduceShake} />
            )}

            {hud.objective && (
              <div className="pointer-events-none absolute right-2.5 bottom-32 flex max-w-[58%] items-center gap-2 rounded-lg border border-emerald-300/60 bg-[#191930e8] px-2.5 py-1.5 text-xs font-semibold text-emerald-100 shadow-md sm:right-auto sm:bottom-3 sm:left-3 [@media(any-pointer:coarse)]:right-2.5 [@media(any-pointer:coarse)]:bottom-32 [@media(any-pointer:coarse)]:left-auto [@media(any-pointer:coarse)]:sm:right-3 [@media(any-pointer:coarse)]:sm:bottom-36">
                <ShieldAlert className="size-4 shrink-0 text-emerald-300" />
                <span className="min-w-0">
                  <span className="block truncate">
                    Segure {hud.objective.label} · {hud.objective.secondsLeft}s
                  </span>
                  <span className="mt-1 block h-1 w-24 rounded-full bg-white/15 sm:w-28">
                    <span
                      className="block h-full rounded-full bg-emerald-400"
                      style={{ width: `${Math.round(hud.objective.progress * 100)}%` }}
                    />
                  </span>
                </span>
                {hud.objective.inside ? (
                  <span className="shrink-0 text-emerald-300">na área</span>
                ) : (
                  <>
                    <span className="shrink-0 tabular-nums">{hud.objective.distance} m</span>
                    <ArrowRight
                      className="size-4 shrink-0 text-emerald-300"
                      style={{ transform: `rotate(${hud.objective.angle}rad)` }}
                    />
                  </>
                )}
              </div>
            )}

            {hud.treasure && !hud.objective && !hud.portal && !hud.boss && (
              <div className="pointer-events-none absolute right-2.5 bottom-32 flex max-w-[54%] items-center gap-2 rounded-lg border border-amber-200/50 bg-[#191930e8] px-2.5 py-1.5 text-xs font-semibold text-amber-100 shadow-md sm:right-auto sm:bottom-3 sm:left-3 [@media(any-pointer:coarse)]:right-2.5 [@media(any-pointer:coarse)]:bottom-32 [@media(any-pointer:coarse)]:left-auto [@media(any-pointer:coarse)]:sm:right-3 [@media(any-pointer:coarse)]:sm:bottom-36">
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

            {/* Minimapa Radar no canto inferior direito (compacto em <640px, completo em >=640px) */}
            {hud.phase === "playing" && (
              <div
                style={expanded ? { bottom: "calc(0.75rem + env(safe-area-inset-bottom))" } : undefined}
                className="pointer-events-none absolute right-2.5 bottom-3 z-20 flex flex-col items-end gap-1 sm:right-3"
              >
                <div className="relative size-20 overflow-hidden rounded-full border border-white/25 bg-black/75 shadow-lg sm:size-28 [@media(hover:hover)_and_(pointer:fine)]:bg-black/65 [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-md">
                  {/* Cruz guia */}
                  <div className="absolute inset-x-0 top-1/2 h-px bg-white/10" />
                  <div className="absolute inset-y-0 left-1/2 w-px bg-white/10" />

                  {/* Marcadores: marcos da cidade, Red Boy, Boss e Portal */}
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
                <span className="rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white/80 tabular-nums">
                  Onda {hud.wave} · {hud.enemyCount}
                  <span className="hidden sm:inline"> inimigos</span>
                </span>
              </div>
            )}

            {/* Controles Touch Flutuantes (Mobile) */}
            {hud.phase === "playing" && (
              <div
                style={
                  expanded
                    ? {
                        bottom: "env(safe-area-inset-bottom)",
                        left: "env(safe-area-inset-left)",
                      }
                    : undefined
                }
                className="absolute bottom-0 left-0 z-20"
              >
                <VirtualJoystick onMove={handleJoystickMove} disabled={Boolean(intro)} />
              </div>
            )}
          </>
        )}

        {/* Preserva o passo do tutorial durante a pausa e a escolha de cartas. */}
        {hud && tutorialActive && !intro && (
          <TutorialOverlay hud={hud} compact={compactTutorial} moved={tutorialMoved} onDone={() => setTutorialActive(false)} />
        )}

        {/* Seleção de fase, com a própria cena do jogo ao fundo. */}
        {audioOpen && hud && (
          <AudioSettings
            hud={hud}
            engine={engineRef}
            accessibility={accessibility}
            onChangeAccessibility={handleAccessibilityChange}
            onBack={() => setAudioOpen(false)}
          />
        )}

        {preview && (
          <div hidden={hud?.phase !== "title"}>
            <RunSetup
              key={saveProfile}
              hero={preview}
              talent={talent}
              startWeapon={startWeapon}
              mutators={preferredMutators}
              career={career}
              signedIn={!!isSignedIn}
              onTrial={weapon => tryHero(preview, weapon)}
              onPreview={setPreview}
              onTurn={dir => engineRef.current?.turnPreview(dir)}
              onApply={choice => {
                setPreferredHero(choice.hero);
                setPreferredTalent(choice.talent);
                setPreferredStart(choice.startWeapon);
                setPreferredMutators(choice.mutators);
                savePreferences(choice);
                closeSetup();
              }}
              onBack={closeSetup}
            />
          </div>
        )}

        {!preview && !audioOpen && (!hud || hud.phase === "title") && (
          <div inert={Boolean(savedRun && confirmSave)} className="absolute inset-0 z-30 flex flex-col justify-between overflow-y-auto overscroll-contain bg-[linear-gradient(0deg,#0c1020_0%,#0c1020f7_56%,transparent_73%)] p-4 text-white @min-[690px]:bg-[linear-gradient(0deg,#0c1020f7,transparent_29%),linear-gradient(90deg,#0b101ff5,#101429b8_30%,transparent_63%)] @min-[690px]:p-[3.5cqw]">
            <div className="flex items-center justify-end gap-2">
              {localBest > 0 && (
                <span className="mr-auto inline-flex items-center gap-2 rounded-lg bg-slate-950/75 px-3 py-2 text-xs font-bold tabular-nums">
                  <Trophy className="size-4 text-amber-300" aria-hidden />
                  Recorde {localBest.toLocaleString("pt-BR")}
                </span>
              )}
              <button
                type="button"
                disabled={!hud}
                aria-label="Ajustes de áudio e acessibilidade"
                title="Ajustes de áudio e acessibilidade"
                onClick={() => setAudioOpen(true)}
                className="absolute top-[4.25rem] right-4 grid size-10 shrink-0 place-items-center rounded-xl border border-white/30 bg-slate-950/65 hover:bg-slate-950 @min-[480px]:static [@media(any-pointer:coarse)]:size-11"
              >
                <Settings2 size={18} />
              </button>
              <button
                type="button"
                aria-label={promptAudio ? "Ativar música" : hud?.muted ? "Ativar som" : "Silenciar som"}
                onClick={(event) => {
                  event.stopPropagation();
                  if (promptAudio) engineRef.current?.enableTitleAudio();
                  else engineRef.current?.toggleMute();
                }}
                className="flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-xl border border-white/30 bg-slate-950/65 px-2 text-xs font-bold hover:bg-slate-950 [@media(any-pointer:coarse)]:h-11 [@media(any-pointer:coarse)]:min-w-11"
              >
                {hud?.muted || promptAudio ? <VolumeX size={18} /> : <Volume2 size={18} />}
                {promptAudio && <span className="hidden @min-[530px]:inline">Ativar música</span>}
              </button>
              <button
                type="button"
                aria-label={expanded ? "Sair da tela cheia" : "Tela cheia"}
                onClick={() => void toggleFullscreen()}
                className="grid size-10 place-items-center rounded-xl border border-white/30 bg-slate-950/65 hover:bg-slate-950 [@media(any-pointer:coarse)]:size-11"
              >
                {expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
              </button>
            </div>

            <div className="mt-auto mb-3 pt-[min(24vh,200px)] text-center @min-[690px]:my-auto @min-[690px]:pt-0 @min-[690px]:w-[48%] @min-[690px]:text-left">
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
              {savedRun && (
                <div className="mx-auto mt-4 max-w-sm rounded-xl border border-emerald-300/50 bg-slate-950/80 p-3 text-left @min-[690px]:mx-0 @min-[690px]:mt-6">
                  <p className="text-[11px] font-bold tracking-[.12em] text-emerald-300 uppercase">
                    Partida em andamento · {HEROES[restoreHero(savedRun.abandonSummary?.stats?.hero)].name}
                  </p>
                  <p className="mt-1 text-sm font-semibold tabular-nums">
                    {MAP_DEFINITIONS[savedRun.mapId].name} · {formatClock(Math.floor(savedRun.elapsedSeconds))} · Nv.
                    {savedRun.player.level} · {(savedRun.abandonSummary?.score ?? savedRun.score).toLocaleString("pt-BR")} pts
                  </p>
                  {savedChallengeExpired && (
                    <p className="mt-1.5 rounded-md border border-amber-400/50 bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-200">
                      Desafio semanal encerrado ({savedRun.challengeWeek}): você ainda pode concluir, mas não entra no ranking desta semana.
                    </p>
                  )}
                  <div className="mt-2.5 flex gap-2">
                    <Button
                      size="sm"
                      onClick={handleResume}
                      disabled={!hud || !saveProfile || syncing}
                      className="flex-1 bg-emerald-400 font-bold text-slate-950 hover:bg-emerald-300 [@media(any-pointer:coarse)]:min-h-11"
                    >
                      <Play className="size-3.5 fill-current" aria-hidden />
                      Continuar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={syncing}
                      onClick={() => setConfirmSave("discard")}
                      className="border-white/25 bg-white/5 text-white hover:bg-white/10 hover:text-white [@media(any-pointer:coarse)]:min-h-11"
                    >
                      Descartar
                    </Button>
                  </div>
                </div>
              )}
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2 @min-[690px]:mt-5 @min-[690px]:justify-start">
                <Button
                  size="lg"
                  onClick={() => savedRun ? setConfirmSave("free") : handleStart(activeMapDef.id)}
                  disabled={!hud || !saveProfile || syncing || loadingCareer}
                  aria-label={savedRun ? `Nova partida em ${activeMapDef.name}` : `Jogar em ${activeMapDef.name}`}
                  className="h-11 rounded-xl border-t border-amber-100 bg-amber-400 px-4 font-display text-base font-bold text-slate-950 shadow-[0_4px_0_#ae570d,0_8px_18px_#0003] hover:bg-amber-300 active:translate-y-0.5 @min-[690px]:px-8 @min-[920px]:h-13"
                >
                  <Play className="size-4 fill-current" aria-hidden />
                  {!hud || !saveProfile || loadingCareer ? "Carregando…" : syncing ? "Sincronizando…" : savedRun ? "Nova partida" : "Jogar"}
                </Button>
                <button type="button" ref={setupButton} aria-label="Preparar partida"
                  onClick={() => {
                    setPreview(hero);
                    if (!document.fullscreenElement && !pseudoFullscreen) stageRef.current?.scrollIntoView({ block: "center" });
                  }}
                  disabled={!hud || !saveProfile || loadingCareer}
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/35 bg-slate-950/70 px-3 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 @min-[920px]:h-13 @min-[920px]:text-sm">
                  <Shirt className="size-4 text-amber-300" />
                  <span className="text-left">Preparar<span className="hidden @min-[480px]:inline"> partida</span>
                    <span className="block text-[10px] text-white/80">
                      {HEROES[hero].name}
                      {preferredMutators.length > 0 && ` · ${preferredMutators.length} mut. (+${mutatorSushiBonusPct(preferredMutators)}%)`}
                    </span>
                  </span>
                </button>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-1 @min-[690px]:justify-start @min-[690px]:gap-2">
                <div role="radiogroup" aria-label="Dificuldade" className="flex rounded-lg border border-white/25 bg-slate-950/75 p-0.5">
                  {DIFFICULTY_LIST.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      role="radio"
                      aria-checked={difficulty === d.id}
                      title={d.description}
                      onClick={() => setDifficulty(d.id)}
                      className={cn(
                        "rounded-md px-1.5 py-1.5 text-[11px] font-bold transition-colors @min-[450px]:px-2.5 [@media(any-pointer:coarse)]:min-h-11 [@media(any-pointer:coarse)]:px-2.5",
                        difficulty === d.id ? "bg-amber-300 text-slate-950" : "text-white/80 hover:text-white"
                      )}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!hud || !saveProfile || syncing}
                  onClick={() => savedRun ? setConfirmSave("weekly") : handleStart(undefined, "weekly")}
                  title="Mesma sequência de sorteios para todos, na dificuldade normal, com ranking próprio"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-300/60 bg-slate-950/75 px-1.5 text-[11px] font-bold text-emerald-200 hover:bg-slate-800 @min-[450px]:px-2.5 [@media(any-pointer:coarse)]:min-h-11 [@media(any-pointer:coarse)]:px-3"
                >
                  <Swords className="size-3.5" aria-hidden />
                  Desafio semanal
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-white/70">{DIFFICULTIES[difficulty].description}</p>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 @min-[690px]:justify-start">
                <button type="button" disabled={!hud || !saveProfile || syncing}
                  title={hud ? bossRushRules().label : undefined}
                  onClick={() => handleStart(undefined, "rush")}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-violet-300/50 bg-slate-950/75 px-2.5 text-[11px] font-bold text-violet-200 hover:bg-slate-800 [@media(any-pointer:coarse)]:min-h-11 [@media(any-pointer:coarse)]:px-3">
                  <Flame className="size-3.5" aria-hidden />
                  Maratona de chefes
                </button>
                <button
                  type="button"
                  disabled={!hud || !saveProfile || syncing || loadingCareer}
                  onClick={() => savedRun ? setConfirmSave("tutorial") : handleStart(MAP_IDS[0], "tutorial")}
                  title="Começa na Fase 1 (Normal) com guia interativo de 5 passos"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-300/50 bg-slate-950/75 px-2.5 text-[11px] font-bold text-amber-200 hover:bg-slate-800 [@media(any-pointer:coarse)]:min-h-11 [@media(any-pointer:coarse)]:px-3"
                >
                  <GraduationCap className="size-3.5" aria-hidden />
                  Tutorial
                </button>
                <span className="text-[11px] text-white/80">Treino diário · 5 chefes · sem save ou ranking</span>
              </div>
              <p className="mt-3 text-[11px] font-medium text-white/80 @min-[920px]:text-xs">
                <span className="[@media(any-pointer:coarse)]:hidden">WASD ou setas para mover</span>
                <span className="hidden [@media(any-pointer:coarse)]:inline">Arraste o controle para mover</span>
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

        {savedRun && confirmSave && hud?.phase === "title" && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <section role="alertdialog" aria-modal="true" aria-label="Encerrar partida salva"
              onKeyDown={(event) => { if (event.key === "Escape") setConfirmSave(null); }}
              className="w-full max-w-sm space-y-4 rounded-2xl border border-amber-300/40 bg-[#14162b] p-5 text-white shadow-2xl">
              <h3 className="font-display text-xl font-bold">Encerrar a partida salva?</h3>
              <p className="text-sm text-slate-200">
                Você está em {MAP_DEFINITIONS[savedRun.mapId].name}, no nível {savedRun.player.level}.
                Se encerrar agora, não poderá retomar essa partida.
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <Button autoFocus variant="ghost" onClick={() => setConfirmSave(null)}>Cancelar</Button>
                <Button variant="destructive" onClick={() => {
                  if (confirmSave === "discard") discardSavedRun();
                  else if (confirmSave === "tutorial") handleStart(MAP_IDS[0], "tutorial");
                  else handleStart(activeMapDef.id, confirmSave);
                  setConfirmSave(null);
                }}>
                  {confirmSave === "discard"
                    ? "Descartar"
                    : confirmSave === "weekly"
                      ? "Encerrar e jogar desafio"
                      : confirmSave === "tutorial"
                        ? "Encerrar e abrir tutorial"
                        : "Encerrar e começar"}
                </Button>
              </div>
            </section>
          </div>
        )}

        {hud?.phase === "levelup" && (
          <SkillChoices
            hud={hud}
            onSelect={(index) => engineRef.current?.selectUpgrade(index)}
            onReroll={() => engineRef.current?.rerollUpgrades()}
            onBanish={(index) => engineRef.current?.banishUpgrade(index)}
          />
        )}

        {/* Overlay: Pause */}
        {!audioOpen && hud && hud.phase === "paused" && (
          <div className="absolute inset-0 z-30 flex overflow-y-auto overscroll-contain bg-slate-950/75 p-3 [@media(hover:hover)_and_(pointer:fine)]:bg-slate-950/65 [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-sm">
            <div className="m-auto w-full max-w-sm space-y-3 rounded-2xl border-2 border-amber-200/60 bg-[#191930] p-4 text-white shadow-2xl">
              <div className="space-y-1 text-center">
                <h3 className="font-display text-2xl font-bold">Jogo pausado</h3>
                <p className="text-xs font-bold text-amber-200">
                  {HEROES[hud.hero].name} · {hud.trial ? "Teste" : hud.bossRush ? "Maratona" : TALENTS[hud.talent].name}
                </p>
                <p className="flex items-center justify-center gap-3 text-xs text-zinc-400 tabular-nums">
                  <span>{hud.mapName}</span>
                  <span>Tempo {formatClock(hud.elapsedSeconds)}</span>
                  <span>Onda {hud.wave}</span>
                </p>
                {(hud.reviveReady || (hud.activeSynergies && hud.activeSynergies.length > 0) || (hud.activeSkillCount ?? 0) > 0 || (hud.mutators && hud.mutators.length > 0)) && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                    {(hud.activeSkillCount ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                        <Sparkles className="size-3" aria-hidden /> Árvore: {hud.activeSkillCount}
                      </span>
                    )}
                    {hud.reviveReady && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                        <Shield className="size-3" aria-hidden /> Segunda chance pronta
                      </span>
                    )}
                    {sanitizeMutators(hud.mutators).map((modId) => {
                      const mod = MUTATOR_BY_ID[modId];
                      return (
                        <span
                          key={mod.id}
                          title={mod.detail}
                          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold"
                          style={{ color: mod.color, borderColor: `${mod.color}66` }}
                        >
                          🔥 {mod.name}
                        </span>
                      );
                    })}
                    {hud.activeSynergies?.map((synId) => {
                      const syn = SYNERGIES.find((s) => s.id === synId);
                      if (!syn) return null;
                      return (
                        <span
                          key={syn.id}
                          title={syn.detail}
                          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-semibold"
                          style={{ color: syn.color }}
                        >
                          ✦ {syn.name}
                        </span>
                      );
                    })}
                  </div>
                )}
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
                  onClick={() => setAudioOpen(true)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-md p-2 text-xs font-bold hover:bg-white/10"
                >
                  <Volume2 size={15} className="text-teal-300" /> Áudio
                </button>
                <button
                  type="button"
                  aria-pressed={pathsOpen}
                  onClick={() => {
                    setPauseAction(null);
                    setPathsOpen(true);
                  }}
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
                    {hud.trial ? (
                      <div className="grid grid-cols-2 gap-2">
                        <Button variant="secondary" onClick={() => tryHero(hud.hero, hud.startWeapon)}>Repetir teste</Button>
                        <Button variant="secondary" onClick={leaveTrial}>Sair do teste</Button>
                      </div>
                    ) : pauseAction ? (
                      <div className="space-y-2 rounded-lg border border-rose-300/30 bg-rose-950/30 p-3">
                        <p role="alert" className="text-center text-sm text-rose-100">
                          {pauseAction === "end" ? "Encerrar a partida?" : hud.bossRush ? "Reiniciar a maratona?" : "Reiniciar a fase?"} Você não poderá retomar esta partida.
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <Button variant="ghost" onClick={() => setPauseAction(null)}>Cancelar</Button>
                          <Button
                            variant="destructive"
                            onClick={() => pauseAction === "end" ? handleReturnToTitle() : handleStart(hud.mapId, "same")}
                          >
                            {pauseAction === "end" ? "Sim, encerrar" : "Sim, reiniciar"}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          variant="outline"
                          onClick={() => setPauseAction("restart")}
                          className="gap-1.5 border-white/15 bg-white/5 px-1 text-xs text-white hover:bg-white/10 hover:text-white"
                        >
                          <RotateCcw className="size-3.5" aria-hidden />
                          {hud.bossRush ? "Reiniciar maratona" : "Reiniciar fase"}
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => setPauseAction("end")}
                          className="border-rose-300/25 bg-rose-400/5 px-1 text-xs text-rose-200 hover:bg-rose-400/15 hover:text-rose-100"
                        >
                          Encerrar partida
                        </Button>
                      </div>
                    )}
                    {exitFailed && (
                      <p role="alert" className="text-center text-xs text-rose-200">
                        Não foi possível salvar neste navegador. A partida continua pausada.
                      </p>
                    )}
                    {!hud.bossRush && !hud.trial && <Button
                      variant="outline"
                      onClick={handleSaveAndExit}
                      disabled={!saveProfile}
                      className="border-emerald-300/35 bg-emerald-400/10 font-semibold text-emerald-200 hover:bg-emerald-400/20 hover:text-emerald-100"
                    >
                      <LogOut className="size-4" aria-hidden />
                      Salvar e sair
                    </Button>}
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {hud?.phase === "gameover" && hud.trial?.outcome && (
          <div className="absolute inset-0 z-30 flex overflow-y-auto overscroll-contain bg-slate-950/75 p-3 [@media(hover:hover)_and_(pointer:fine)]:bg-slate-950/70 [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-sm">
            <section aria-label="Resultado do teste" className="m-auto w-full max-w-sm space-y-4 rounded-2xl border border-amber-200/50 bg-[#101629] p-4 text-center text-white shadow-2xl">
              <div className="flex items-center justify-center gap-2 text-sm font-bold text-amber-200">
                <SkillArt id={hud.startWeapon} className="size-8" />
                {HEROES[hud.hero].name} · {formatClock(hud.elapsedSeconds)}
              </div>
              <h3 className="font-display text-2xl font-bold">
                {hud.trial.outcome === "victory" ? `${activeMapDef.bossDisplayName} derrotado!` :
                  hud.trial.outcome === "timeout" ? "Tempo esgotado" : "Fim do teste"}
              </h3>
              {hud.trial.outcome !== "victory" && (
                <p className="text-sm text-slate-200">
                  {hud.boss
                    ? `Faltou tirar ${hud.boss.hp} de vida de ${hud.boss.name}. Desvie da investida e volte a se aproximar.`
                    : "Mantenha distância e junte a horda para acertar vários inimigos por ataque."}
                </p>
              )}
              <dl className="grid grid-cols-3 divide-x divide-white/10 rounded-xl bg-black/25 py-3">
                {[
                  ["Abates", hud.kills],
                  ["Dano", hud.trial.damage.toLocaleString("pt-BR")],
                  ["Combo máx.", `${hud.trial.peakCombo}×`],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-slate-300">{label}</dt>
                    <dd className="font-display text-xl font-bold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-xs text-slate-300">O teste não altera sua partida, carreira ou ranking.</p>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={leaveTrial}>Ver versões</Button>
                <Button autoFocus className="bg-amber-400 px-2 font-bold text-slate-950 hover:bg-amber-300" onClick={() => tryHero(hud.hero, hud.startWeapon)}>Repetir teste</Button>
              </div>
            </section>
          </div>
        )}

        {/* Overlay: Vitória Final */}
        {hud && hud.phase === "victory" && hud.summary && (() => {
          const canContinueEndless =
            !hud.bossRush &&
            !hud.trial &&
            !hud.challengeWeek &&
            hud.summary.startMapId === MAP_IDS[0];
          return (
            <div className="absolute inset-0 z-30 flex items-center justify-center overscroll-contain bg-black/85 p-4 [@media(hover:hover)_and_(pointer:fine)]:bg-black/80 [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-sm">
              <div className="max-h-full w-full max-w-md space-y-4 overflow-y-auto overscroll-contain rounded-xl border border-emerald-400/40 bg-zinc-950/95 p-6 text-white shadow-2xl">
                <div className="space-y-1 text-center">
                  <Trophy className="mx-auto size-9 text-yellow-400" aria-hidden />
                  <p className="text-xs font-medium text-emerald-400">Campanha concluída em São Luís</p>
                  <h3 className="font-display text-3xl font-bold">Morango derrotada</h3>
                  <p className="py-1 text-sm text-rose-200">Morango — “{STAGE_STORY.sao_luis.bossDefeat}”</p>
                  <p className="text-sm text-slate-200">{RUN_STORY.victory}</p>
                  {canContinueEndless && (
                    <p className="py-1 text-xs font-semibold text-emerald-300">{RUN_STORY.endless}</p>
                  )}
                  <p className="text-sm text-zinc-300">
                    Pontuação atual:{" "}
                    <strong className="text-white tabular-nums">
                      {hud.summary.score.toLocaleString("pt-BR")} pts
                    </strong>
                  </p>
                  {sanitizeMutators(hud.summary.stats.mutators).length > 0 && (
                    <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                      {sanitizeMutators(hud.summary.stats.mutators).map((modId) => {
                        const mod = MUTATOR_BY_ID[modId];
                        return (
                          <span
                            key={mod.id}
                            className="inline-flex items-center gap-1 rounded-full border bg-white/5 px-2 py-0.5 text-[11px] font-semibold"
                            style={{ color: mod.color, borderColor: `${mod.color}66` }}
                          >
                            🔥 {mod.name} (+{mod.sushiBonusPct}%)
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-center text-xs">
                  {isSignedIn
                    ? saveState === "saved" || saveState === "error"
                      ? saveMessage
                      : "Registrando vitória no ranking global..."
                    : "Entre na conta para registrar sua vitória no ranking global."}
                </div>

                <div className="flex flex-col gap-2.5">
                  {canContinueEndless && (
                    <Button size="lg" onClick={() => engineRef.current?.continueEndlessAfterVictory()}>
                      <Flame className="mr-2 size-4" aria-hidden />
                      Continuar no modo infinito
                    </Button>
                  )}
                  <Button
                    size="lg"
                    variant={canContinueEndless ? "outline" : "default"}
                    onClick={() => engineRef.current?.finishRunFromVictory()}
                    className={
                      canContinueEndless
                        ? "border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
                        : undefined
                    }
                  >
                    Encerrar e ver resumo final
                  </Button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Overlay: Game Over */}
        {hud && hud.phase === "gameover" && hud.summary && (
          <div className="absolute inset-0 z-30 flex overflow-y-auto overscroll-contain bg-black/85 p-4 [@media(hover:hover)_and_(pointer:fine)]:bg-black/80 [@media(hover:hover)_and_(pointer:fine)]:backdrop-blur-sm">
            <div className="m-auto w-full max-w-md space-y-4 rounded-xl border border-white/15 bg-zinc-950/95 p-6 text-white shadow-2xl">
              <div className="space-y-1 text-center">
                <p
                  className={cn(
                    "text-xs font-medium",
                    hud.summary.victory ? "text-emerald-400" : "text-rose-400"
                  )}
                >
                  {hud.bossRush ? "Maratona de chefes" : hud.summary.victory ? "Vitória na campanha" : `Fim de live em ${hud.summary.mapName}`}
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
                <p className="text-sm text-amber-200">Ovelhera — “{hud.summary.victory ? OVELHERA.win : OVELHERA.defeat}”</p>
                {(hud.summary.victory ? RUN_STORY.victory : RUN_STORY.defeat) && (
                  <p className="pt-1 text-xs leading-relaxed text-zinc-300 italic">
                    {hud.summary.victory ? RUN_STORY.victory : RUN_STORY.defeat}
                  </p>
                )}
                {(hud.summary.difficulty !== "normal" || hud.summary.challengeWeek) && (
                  <p className="pt-1 text-[11px] font-semibold text-amber-300">
                    {hud.summary.challengeWeek
                      ? "Desafio semanal"
                      : `${DIFFICULTIES[hud.summary.difficulty].label} · pontuação x${DIFFICULTIES[hud.summary.difficulty].scoreMultiplier.toLocaleString("pt-BR")}`}
                  </p>
                )}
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

              <RunAnalysis
                stats={hud.summary.stats}
                loadout={hud.summary.loadout}
                tone="dark"
                className="rounded-lg border border-white/10 bg-white/5 p-3 text-left"
              />

              <div className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-center text-xs">
                {hud.bossRush ? (
                  <span className="text-violet-200">Treino diário · {hud.summary.bossesDefeated}/5 chefes · sua campanha foi preservada.</span>
                ) : isSignedIn ? (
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
                <Button size="lg" onClick={() => handleStart(undefined, "same")} className="flex-1 font-semibold">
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

      <GameGuide
        currentMap={activeMapDef.id}
        canSelect={hud?.phase === "title" && !preview && !audioOpen && !confirmSave}
        onSelectMap={selectFromGuide}
        userId={userId}
        isLoaded={isLoaded}
        skinId={skinId}
        onSelectSkin={selectSkin}
      />
    </div>
  );
}
