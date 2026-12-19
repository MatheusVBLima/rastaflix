"use client";

import { useEffect, useState } from "react";
import { Check, GraduationCap, X } from "lucide-react";
import type { HudSnapshot } from "@/lib/games/ilha-do-avo/types";
import { cn } from "@/lib/utils";

export const TUTORIAL_STORAGE_KEY = "rastaflix_ovelhera_tutorial_v1";

export function isTutorialDone(): boolean {
  try {
    return localStorage.getItem(TUTORIAL_STORAGE_KEY) === "done";
  } catch {
    return false;
  }
}

export function markTutorialDone(): void {
  try {
    localStorage.setItem(TUTORIAL_STORAGE_KEY, "done");
  } catch {
    /* ignore */
  }
}

interface TutorialOverlayProps {
  hud: HudSnapshot;
  moved: boolean;
  compact: boolean;
  onDone: () => void;
}

const TOTAL_STEPS = 5;

export function TutorialOverlay({ hud, moved, compact, onDone }: TutorialOverlayProps) {
  const [step, setStep] = useState(0);

  const finish = () => {
    markTutorialDone();
    onDone();
  };

  useEffect(() => {
    if (step === 0 && moved) {
      setStep(1);
    } else if (step === 1 && (hud.kills >= 5 || hud.level >= 2)) {
      setStep(2);
    } else if (step === 2 && hud.level >= 2 && hud.phase === "playing") {
      setStep(3);
    } else if (step === 3 && (hud.elapsedSeconds >= 35 || Boolean(hud.boss))) {
      setStep(4);
    } else if (step === 4 && hud.phase === "paused") {
      markTutorialDone();
      onDone();
    }
  }, [step, moved, hud.kills, hud.level, hud.phase, hud.elapsedSeconds, hud.boss, onDone]);

  // Não sobrepor telas de cartas, pausa, vitória ou fim de jogo
  if (hud.phase !== "playing") return null;

  const content = [
    {
      title: "Mova o Ovelhera",
      body: compact ? "Arraste o controle ou use as setas para desviar." : "Use WASD, setas ou arraste o controle na parte inferior esquerda para desviar da horda.",
      progress: moved ? "Feito!" : "Dê um passo",
      action: null as string | null,
    },
    {
      title: "Ataque automático & XP",
      body: compact ? "O ataque é automático. Colete os cristais de XP." : "Suas habilidades disparam sozinhas. Derrote inimigos e recolha os cristais de XP.",
      progress: `${Math.min(5, hud.kills)}/5 abates`,
      action: null,
    },
    {
      title: "Escolha uma melhoria",
      body: compact ? "Encha a barra verde para escolher uma carta." : "Complete a barra verde no topo para subir de nível e escolher sua primeira carta.",
      progress: hud.level >= 2 ? "Nível 2!" : `Nv. ${hud.level} · ${hud.xp}/${hud.xpToNext} XP`,
      action: null,
    },
    {
      title: "Avisos no chão & Guarda",
      body: compact ? "Desvie do vermelho. A guarda dos chefes cai após os especiais." : "Saia dos círculos vermelhos antes de fecharem. Chefes têm Guarda (metade do dano) até usarem seus especiais.",
      progress: null,
      action: "Entendi",
    },
    {
      title: "Pausa, Áudio & Guia",
      body: compact ? "Pause para ajustar o som e consultar as evoluções." : "Use P, Esc ou o botão de pausa para ajustar som, acessibilidade e ver receitas de evolução.",
      progress: null,
      action: "Concluir",
    },
  ][step]!;

  if (compact) {
    return (
      <aside
        role="status"
        aria-live="polite"
        aria-label={`Tutorial passo ${step + 1} de ${TOTAL_STEPS}`}
        className={cn(
          "absolute inset-x-2 z-20 mx-auto flex max-w-[22rem] items-center gap-2 rounded-xl border border-amber-300/50 bg-slate-950/95 pl-2.5 text-white shadow-lg",
          hud.boss ? "bottom-36" : "top-28 @min-[600px]:top-16 @min-[600px]:max-w-[44%]"
        )}
      >
        <span className="text-xs font-bold text-amber-300 tabular-nums">{step + 1}/{TOTAL_STEPS}</span>
        <p className="flex-1 border-l border-white/20 py-1.5 pl-2 text-xs leading-snug">{content.body}</p>
        <button
          type="button"
          className="min-h-11 min-w-11 rounded-lg px-2 text-xs font-bold text-amber-300 active:bg-white/10"
          aria-label={content.action ?? "Pular tutorial"}
          onClick={() => content.action && step < TOTAL_STEPS - 1 ? setStep(step + 1) : finish()}
        >
          {content.action ?? "Pular"}
        </button>
      </aside>
    );
  }

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label={`Tutorial passo ${step + 1} de ${TOTAL_STEPS}`}
      className={cn(
        "pointer-events-auto absolute left-2 z-20 w-[min(255px,calc(100cqw-1rem))] rounded-xl border border-amber-300/60 bg-slate-950/90 p-2.5 text-white shadow-xl @min-[640px]:left-4 @min-[640px]:w-[272px] @min-[640px]:p-3",
        hud.boss ? "bottom-48 @min-[640px]:top-44 @min-[640px]:bottom-auto" : "top-32 @min-[640px]:top-38"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-amber-300 uppercase">
          <GraduationCap className="size-3.5 shrink-0" aria-hidden />
          Tutorial · {step + 1}/{TOTAL_STEPS}
        </span>
        <button
          type="button"
          onClick={finish}
          aria-label="Pular tutorial"
          className="inline-flex min-h-7 items-center gap-0.5 rounded-md px-1.5 text-[11px] font-semibold text-slate-300 hover:bg-white/10 hover:text-white [@media(any-pointer:coarse)]:min-h-9 [@media(any-pointer:coarse)]:px-2"
        >
          Pular
          <X className="size-3" aria-hidden />
        </button>
      </div>

      <div className="mt-1.5 flex gap-1" aria-hidden>
        {Array.from({ length: TOTAL_STEPS }, (_, i) => (
          <span
            key={i}
            className={cn(
              "h-1 flex-1 rounded-full transition-colors",
              i < step ? "bg-emerald-400" : i === step ? "bg-amber-300" : "bg-white/15"
            )}
          />
        ))}
      </div>

      <p className="mt-2 font-display text-xs font-bold text-white @min-[640px]:text-sm">{content.title}</p>
      <p className="mt-0.5 text-[11px] leading-snug text-slate-200 @min-[640px]:text-xs">{content.body}</p>

      <div className="mt-2 flex items-center justify-between gap-2">
        {content.progress ? (
          <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200 tabular-nums">
            {content.progress}
          </span>
        ) : (
          <span />
        )}
        {content.action && (
          <button
            type="button"
            onClick={() => (step === TOTAL_STEPS - 1 ? finish() : setStep(step + 1))}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-amber-400 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-amber-300 [@media(any-pointer:coarse)]:min-h-10"
          >
            <Check className="size-3.5" aria-hidden />
            {content.action}
          </button>
        )}
      </div>
    </aside>
  );
}
