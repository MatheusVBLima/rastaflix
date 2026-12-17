import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, LockKeyhole, Play, RotateCcw, RotateCw } from "lucide-react";
import { HERO_TRIAL } from "@/lib/games/ilha-do-avo/heroTrial";
import { MAP_LIST, WEAPON_DEFINITIONS, WEAPON_LIST } from "@/lib/games/ilha-do-avo/content";
import { startWeaponRequirement } from "@/lib/games/ilha-do-avo/collection";
import { HERO_IDS, HEROES, TALENT_IDS, TALENTS, type Hero, type Talent } from "@/lib/games/ilha-do-avo/progression";
import type { MapId, WeaponId } from "@/lib/games/ilha-do-avo/types";
import type { GameCareer } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SkillArt } from "./SkillArt";

const names = { ovelhera: "Clássico", ovelhera_rasta: "Rastafári", ovelhera_raid: "Soberbo" };

interface RunSetupProps {
  hero: Hero;
  talent: Talent;
  startWeapon: WeaponId;
  career?: GameCareer;
  signedIn: boolean;
  onTrial: (weapon: WeaponId) => void;
  onPreview: (id: Hero) => void;
  onTurn: (direction: -1 | 1) => void;
  onApply: (choice: { hero: Hero; talent: Talent; startWeapon: WeaponId }) => void;
  onBack: (map?: MapId) => void;
}

export function RunSetup({ hero, talent, startWeapon, career, signedIn, onTrial, onPreview, onTurn, onApply, onBack }: RunSetupProps) {
  const [chosenTalent, setChosenTalent] = useState(talent);
  const [chosenWeapon, setChosenWeapon] = useState(startWeapon);
  const unlocked = (id: Hero) => id === "ovelhera" || !!career?.progress.heroes.includes(id);
  const available = unlocked(hero);
  const version = HEROES[hero];
  const weapon = version.weapon ?? chosenWeapon;
  const target = MAP_LIST.find(map => map.order === version.stage);
  const selects = "mt-1 h-11 w-full min-w-0 rounded-lg border border-white/20 bg-[#171f34] px-2 text-sm font-semibold text-white focus-visible:outline-amber-300";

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
        <span className="rounded-lg bg-slate-950/75 px-2.5 py-1.5 text-xs font-bold text-amber-200">
          {HERO_IDS.filter(unlocked).length} / {HERO_IDS.length} versões
        </span>
      </div>
      <div className="absolute inset-x-4 top-[23%] flex justify-between @min-[690px]:inset-x-auto @min-[690px]:top-auto @min-[690px]:bottom-[7%] @min-[690px]:left-[70%] @min-[690px]:-translate-x-1/2 @min-[690px]:gap-3">
        {([-1, 1] as const).map(dir => (
          <button key={dir} type="button" aria-label={dir === -1 ? "Girar à esquerda" : "Girar à direita"}
            onClick={() => onTurn(dir)} className="grid size-11 place-items-center rounded-full border border-white/35 bg-slate-950/75 hover:bg-slate-700 active:scale-95">
            {dir === -1 ? <RotateCcw size={18} /> : <RotateCw size={18} />}
          </button>
        ))}
      </div>
      <div className="max-h-[60%] overflow-y-auto overscroll-contain px-4 pb-4 @min-[690px]:mt-14 @min-[690px]:max-h-[calc(100%-5rem)] @min-[690px]:w-[51%] @min-[690px]:px-[4%]">
        <div className="max-w-md space-y-3 @min-[920px]:space-y-5">
          <div role="group" aria-label="Versão do Ovelhera" className="grid grid-cols-3 gap-1.5">
            {HERO_IDS.map(id => (
              <button type="button" key={id} onClick={() => onPreview(id)} aria-pressed={id === hero}
                aria-label={HEROES[id].name + (unlocked(id) ? "" : " · bloqueado")}
                className={cn("relative flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border p-1.5 text-xs font-bold transition-colors @min-[920px]:min-h-20",
                  hero === id ? "border-amber-100 bg-amber-300 text-slate-950" : "border-white/20 bg-slate-950/80 hover:bg-slate-700")}>
                <SkillArt id={HEROES[id].weapon ?? chosenWeapon} className="size-7 @min-[920px]:size-9" />
                {names[id]}
                {!unlocked(id) && <LockKeyhole className="absolute top-2 right-2 size-3" />}
              </button>
            ))}
          </div>
          <div aria-live="polite" className="space-y-1.5">
            <p className="text-[11px] font-bold tracking-wider text-amber-300 uppercase">{WEAPON_DEFINITIONS[weapon].name}</p>
            <h3 className="font-display text-2xl leading-tight font-bold @min-[920px]:text-4xl">{version.name}</h3>
            <p className="text-sm leading-snug text-slate-200">
              {!signedIn && hero === "ovelhera" ? "Comece com a Pedra. Entre na conta para liberar outras armas e talentos." : version.detail}
            </p>
          </div>
          {!available && target ? (
            <>
              <p className="border-l-2 border-amber-300 pl-3 text-xs leading-relaxed text-slate-200">
                <strong className="block text-sm text-white">Derrote {target.bossDisplayName} na fase {target.order}</strong>
                {signedIn ? "Vale na campanha ou no treino ao registrar a partida." : "Entre na conta e vença na campanha ou no treino."}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {trialButton}
                <button type="button" onClick={() => onBack(target.id)} className="flex min-h-11 items-center justify-center gap-1 rounded-xl bg-amber-400 px-2 text-sm leading-tight font-bold text-slate-950 hover:bg-amber-300">
                  Ver {target.name} <ArrowRight className="size-4 shrink-0" />
                </button>
              </div>
            </>
          ) : (
            <>
              {signedIn && career && (
                <div className="space-y-1">
                  <div className="flex gap-2 text-xs text-slate-300">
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
              <div className="grid grid-cols-2 gap-2">
                {trialButton}
                <button type="button" onClick={() => onApply({ hero, talent: chosenTalent, startWeapon: chosenWeapon })}
                  disabled={signedIn && !career} className="flex min-h-11 items-center justify-center gap-1 rounded-xl bg-amber-400 px-2 text-sm leading-tight font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-60">
                  <Check className="size-4 shrink-0" /> Usar esta versão
                </button>
              </div>
              {signedIn && !career && <p className="text-xs text-slate-300">Carreira indisponível. Volte ao menu para jogar com o Clássico.</p>}
            </>
          )}
          <p className="text-[11px] leading-snug text-slate-300">
            Teste de {HERO_TRIAL.duration}s · arma no nível {HERO_TRIAL.level}, sem talento, save ou ranking.
            {available && " A maratona e o desafio semanal têm equipamento fixo."}
          </p>
        </div>
      </div>
    </section>
  );
}
