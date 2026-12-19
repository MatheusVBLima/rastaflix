import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Flame, LockKeyhole, Play, RotateCcw, RotateCw, Sparkles } from "lucide-react";
import { HERO_TRIAL } from "@/lib/games/ilha-do-avo/heroTrial";
import { MAP_LIST, WEAPON_DEFINITIONS, WEAPON_LIST } from "@/lib/games/ilha-do-avo/content";
import { startWeaponRequirement } from "@/lib/games/ilha-do-avo/collection";
import { MUTATORS, mutatorSushiBonusPct, sanitizeMutators, type MutatorId } from "@/lib/games/ilha-do-avo/mutators";
import { HERO_IDS, HEROES, TALENT_IDS, TALENTS, type Hero, type Talent } from "@/lib/games/ilha-do-avo/progression";
import { SKILL_NODE_IDS } from "@/lib/games/ilha-do-avo/skillTree";
import type { MapId, WeaponId } from "@/lib/games/ilha-do-avo/types";
import type { GameCareer } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SkillArt } from "./SkillArt";

const names: Record<Hero, string> = {
  ovelhera: "Clássico",
  ovelhera_rasta: "Rastafári",
  ovelhera_carioca: "Da Orla",
  ovelhera_raid: "Soberbo",
  ovelhera_madrugada: "Madrugada",
};

interface RunSetupProps {
  hero: Hero;
  talent: Talent;
  startWeapon: WeaponId;
  mutators: MutatorId[];
  career?: GameCareer;
  signedIn: boolean;
  onTrial: (weapon: WeaponId) => void;
  onPreview: (id: Hero) => void;
  onTurn: (direction: -1 | 1) => void;
  onApply: (choice: { hero: Hero; talent: Talent; startWeapon: WeaponId; mutators: MutatorId[] }) => void;
  onBack: (map?: MapId) => void;
}

export function RunSetup({ hero, talent, startWeapon, mutators, career, signedIn, onTrial, onPreview, onTurn, onApply, onBack }: RunSetupProps) {
  const [chosenTalent, setChosenTalent] = useState(talent);
  const [chosenWeapon, setChosenWeapon] = useState(startWeapon);
  const [chosenMutators, setChosenMutators] = useState<MutatorId[]>(() => sanitizeMutators(mutators));
  const unlocked = (id: Hero) => id === "ovelhera" || !!career?.progress.heroes.includes(id);
  const available = unlocked(hero);
  const version = HEROES[hero];
  const weapon = version.weapon ?? chosenWeapon;
  const target = version.stage ? MAP_LIST.find(map => map.order === version.stage) : undefined;
  const skillCount = career?.collection.skillNodes?.length ?? 0;
  const sushiBonusPct = mutatorSushiBonusPct(chosenMutators);
  const selects = "mt-1 h-11 w-full min-w-0 rounded-lg border border-white/20 bg-[#171f34] px-2 text-sm font-semibold text-white focus-visible:outline-amber-300";

  const toggleMutator = (id: MutatorId) => {
    setChosenMutators((prev) =>
      sanitizeMutators(prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id])
    );
  };

  const trialButton = (
    <button type="button" onClick={() => onTrial(weapon)}
      className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-teal-200/45 bg-teal-300/10 px-2 text-sm font-bold text-teal-100 hover:bg-teal-300/20">
      <Play className="size-3.5 fill-current" /> Experimentar
    </button>
  );

  return (
    <section aria-label="Preparar partida" onKeyDown={event => {
      if (event.key === "Escape") onBack();
    }} className="absolute inset-0 z-30 flex flex-col justify-end bg-[linear-gradient(0deg,#080f20_56%,transparent_66%)] text-white @min-[690px]:justify-center @min-[690px]:bg-[linear-gradient(90deg,#080f20_2%,#080f20ea_38%,transparent_67%)]">
      <div className="absolute inset-x-3 top-3 flex items-center justify-between @min-[690px]:inset-x-[4%] @min-[690px]:top-5">
        <button autoFocus type="button" onClick={() => onBack()}
          className="flex h-11 items-center gap-1.5 rounded-xl bg-slate-950/75 px-3 text-xs font-bold hover:bg-slate-700 focus-visible:outline-amber-300">
          <ArrowLeft className="size-4" /> Voltar
        </button>
        <div className="flex items-center gap-1.5">
          {signedIn && career && (
            <span
              title={skillCount > 0 ? "Bônus permanentes ativos na campanha, treino e infinito" : "Desbloqueie bônus permanentes na aba Carreira"}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg bg-slate-950/75 px-2.5 py-1.5 text-xs font-bold tabular-nums",
                skillCount > 0 ? "text-emerald-300" : "text-slate-300"
              )}
            >
              <Sparkles className="size-3.5" aria-hidden />
              Árvore: {skillCount}/{SKILL_NODE_IDS.length}
            </span>
          )}
          <span className="rounded-lg bg-slate-950/75 px-2.5 py-1.5 text-xs font-bold text-amber-200">
            {HERO_IDS.filter(unlocked).length} / {HERO_IDS.length} versões
          </span>
        </div>
      </div>
      <div className="absolute inset-x-4 top-[max(4.25rem,21%)] flex justify-between @min-[690px]:inset-x-auto @min-[690px]:top-auto @min-[690px]:bottom-[7%] @min-[690px]:left-[70%] @min-[690px]:-translate-x-1/2 @min-[690px]:gap-3">
        {([-1, 1] as const).map(dir => (
          <button key={dir} type="button" aria-label={dir === -1 ? "Girar à esquerda" : "Girar à direita"}
            onClick={() => onTurn(dir)} className="grid size-11 place-items-center rounded-full border border-white/35 bg-slate-950/75 hover:bg-slate-700 active:scale-95">
            {dir === -1 ? <RotateCcw size={18} /> : <RotateCw size={18} />}
          </button>
        ))}
      </div>
      <div className="max-h-[62%] overflow-y-auto overscroll-contain px-4 pb-4 @min-[690px]:mt-14 @min-[690px]:max-h-[calc(100%-5rem)] @min-[690px]:w-[53%] @min-[690px]:px-[4%]">
        <div className="max-w-lg space-y-3 @min-[920px]:space-y-4">
          <div role="group" aria-label="Versão do Ovelhera" className="grid grid-cols-3 gap-1.5 @min-[460px]:grid-cols-5">
            {HERO_IDS.map(id => (
              <button type="button" key={id} onClick={() => onPreview(id)} aria-pressed={id === hero}
                aria-label={HEROES[id].name + (unlocked(id) ? "" : " · bloqueado")}
                className={cn("relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl border p-1.5 text-[11px] font-bold transition-colors @min-[920px]:min-h-18",
                  hero === id ? "border-amber-100 bg-amber-300 text-slate-950" : "border-white/20 bg-slate-950/80 hover:bg-slate-700")}>
                <SkillArt id={HEROES[id].weapon ?? chosenWeapon} className="size-6 @min-[920px]:size-8" />
                <span className="truncate">{names[id]}</span>
                {!unlocked(id) && <LockKeyhole className="absolute top-1.5 right-1.5 size-3" />}
              </button>
            ))}
          </div>
          <div aria-live="polite" className="space-y-1">
            <p className="text-[11px] font-bold tracking-wider text-amber-300 uppercase">{WEAPON_DEFINITIONS[weapon].name}</p>
            <h3 className="font-display text-2xl leading-tight font-bold @min-[920px]:text-3xl">{version.name}</h3>
            <p className="text-sm leading-snug text-slate-200">
              {!signedIn && hero === "ovelhera" ? "Comece com a Pedra. Entre na conta para liberar outras armas e talentos." : version.detail}
            </p>
          </div>
          {!available && (target || version.minDifficulty) ? (
            <>
              <p className="border-l-2 border-amber-300 pl-3 text-xs leading-relaxed text-slate-200">
                <strong className="block text-sm text-white">
                  {version.minDifficulty
                    ? version.minDifficulty === "nightmare"
                      ? "Vença a campanha no Pesadelo"
                      : "Vença a campanha no Difícil ou Pesadelo"
                    : `Derrote ${target!.bossDisplayName} na fase ${target!.order}`}
                </strong>
                {version.minDifficulty
                  ? signedIn
                    ? "Comece na Ilha do Avô Romeno e derrote a Morango para desbloquear."
                    : "Entre na conta e vença a campanha no Difícil ou Pesadelo."
                  : signedIn
                    ? "Vale na campanha ou no treino ao registrar a partida."
                    : "Entre na conta e vença na campanha ou no treino."}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {trialButton}
                <button
                  type="button"
                  onClick={() => onBack(target ? target.id : "ilha_avo_romeno")}
                  className="flex min-h-11 items-center justify-center gap-1 rounded-xl bg-amber-400 px-2 text-sm leading-tight font-bold text-slate-950 hover:bg-amber-300"
                >
                  {target ? `Ver ${target.name}` : "Ir para campanha"} <ArrowRight className="size-4 shrink-0" />
                </button>
              </div>
            </>
          ) : (
            <>
              {signedIn && career && (
                <div className="space-y-1">
                  <div className="flex flex-col gap-2 text-xs text-slate-300 @min-[420px]:flex-row">
                    {!version.weapon && (
                      <label className="min-w-0 flex-1">Arma inicial
                        <select value={chosenWeapon} className={selects} onChange={e => setChosenWeapon(e.target.value as WeaponId)}>
                          {WEAPON_LIST.map(w => {
                            const locked = !career.collection.startWeapons.includes(w.id);
                            return <option key={w.id} disabled={locked} value={w.id}>{w.name}{locked && ` · ${startWeaponRequirement(w.id)}`}</option>;
                          })}
                        </select>
                      </label>
                    )}
                    <label className="min-w-0 flex-1">Talento
                      <select value={chosenTalent} className={selects} onChange={e => setChosenTalent(e.target.value as Talent)}>
                        {TALENT_IDS.map(id => {
                          const locked = !career.progress.talents.includes(id);
                          return <option key={id} value={id} disabled={locked}>{TALENTS[id].name}{locked && ` · vença até a fase ${TALENTS[id].stage}`}</option>;
                        })}
                      </select>
                    </label>
                  </div>
                  {chosenTalent !== "neutro" && <p className="text-xs text-slate-300">{TALENTS[chosenTalent].detail}</p>}
                </div>
              )}

              <div className="space-y-1.5 rounded-xl border border-white/15 bg-slate-950/70 p-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 font-bold text-amber-200">
                    <Flame className="size-3.5 text-amber-300" aria-hidden />
                    Desafios extras (Mutadores)
                  </span>
                  {sushiBonusPct > 0 && (
                    <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[11px] font-bold text-amber-200 tabular-nums">
                      +{sushiBonusPct}% Sushis
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {MUTATORS.map((mod) => {
                    const active = chosenMutators.includes(mod.id);
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        aria-pressed={active}
                        title={mod.detail}
                        onClick={() => toggleMutator(mod.id)}
                        className={cn(
                          "flex min-h-10 items-center justify-between gap-1 rounded-lg border px-2 py-1 text-left text-[11px] font-bold transition-colors [@media(any-pointer:coarse)]:min-h-11",
                          active
                            ? "border-amber-200 bg-amber-300/20 text-white"
                            : "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                        )}
                        style={active ? { borderColor: mod.color } : undefined}
                      >
                        <span className="truncate">{mod.name}</span>
                        <span className="shrink-0 tabular-nums text-[10px]" style={{ color: mod.color }}>
                          +{mod.sushiBonusPct}%
                        </span>
                      </button>
                    );
                  })}
                </div>
                {chosenMutators.length > 0 && (
                  <p className="text-[11px] leading-snug text-slate-300">
                    {chosenMutators.map((id) => MUTATORS.find((m) => m.id === id)?.detail).filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {trialButton}
                <button type="button" onClick={() => onApply({ hero, talent: chosenTalent, startWeapon: chosenWeapon, mutators: chosenMutators })}
                  disabled={signedIn && !career} className="flex min-h-11 items-center justify-center gap-1 rounded-xl bg-amber-400 px-2 text-sm leading-tight font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-60">
                  <Check className="size-4 shrink-0" /> Usar esta versão
                </button>
              </div>
              {signedIn && !career && <p className="text-xs text-slate-300">Carreira indisponível. Volte ao menu para jogar com o Clássico.</p>}
            </>
          )}
          <p className="text-[11px] leading-snug text-slate-300">
            Teste de {HERO_TRIAL.duration}s · arma no nível {HERO_TRIAL.level}, sem talento, mutadores, save ou ranking.
            {available && " A maratona e o desafio semanal têm equipamento fixo e não usam mutadores."}
          </p>
        </div>
      </div>
    </section>
  );
}
