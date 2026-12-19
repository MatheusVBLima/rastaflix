import { useEffect, useState, type CSSProperties } from "react";
import { ArrowRight, Ban, Check, Dices, Plus, Sparkles, Star } from "lucide-react";
import {
  EVOLUTIONS,
  EVOLUTION_LIMIT,
  WEAPON_LIMIT,
  PASSIVE_LIMIT,
  PASSIVE_DEFINITIONS,
  PASSIVE_REQUIRED,
  SYNERGIES,
  WEAPON_DEFINITIONS,
  WEAPON_LIST,
} from "@/lib/games/ilha-do-avo/content";
import type { HudSnapshot, UpgradeChoice, WeaponId } from "@/lib/games/ilha-do-avo/types";
import { SkillArt } from "./SkillArt";
import styles from "./SkillChoices.module.css";

function pairing(choice: UpgradeChoice, hud: HudSnapshot) {
  // Se duas armas usam a mesma passiva, mostre a mais próxima de evoluir.
  const candidates = WEAPON_LIST.filter((w) => EVOLUTIONS[w.id].passive === choice.id);
  const progress = (id: WeaponId) => {
    const weapon = hud.weapons.find((w) => w.id === id);
    return weapon?.evolved ? -1 : (weapon?.level ?? 0);
  };
  const weapon =
    choice.kind === "passive"
      ? candidates.sort((a, b) => progress(b.id) - progress(a.id))[0]!
      : WEAPON_DEFINITIONS[choice.id as WeaponId];
  const combo = EVOLUTIONS[weapon.id];
  const passive = PASSIVE_DEFINITIONS[combo.passive];
  const partner = choice.kind === "passive" ? weapon : passive;
  const target = choice.kind === "passive" ? weapon.maxLevel : PASSIVE_REQUIRED;
  const current = [...hud.weapons, ...hud.passives].find((item) => item.id === partner.id)?.level ?? 0;
  const noSlot = current === 0 && (choice.kind === "passive"
    ? hud.weapons.length >= WEAPON_LIMIT
    : hud.passives.length >= PASSIVE_LIMIT);
  const blocked = noSlot ? "Sem espaço para " + partner.shortName
    : current < target && (hud.banished as string[]).includes(partner.id) ? partner.shortName + " fora do sorteio" : null;
  return { partner, target, ready: current >= target, complete: progress(weapon.id) < 0, blocked };
}

export function SkillChoices({
  hud,
  onSelect,
  onReroll,
  onBanish,
}: {
  hud: HudSnapshot;
  onSelect: (idx: number) => void;
  onReroll: () => void;
  onBanish: (idx: number) => void;
}) {
  const used = hud.weapons.filter((w) => w.evolved).length;
  const ownedWeaponIds = new Set(hud.weapons.map((w) => w.id));
  const choiceCount = hud.upgradeChoices.length;
  // Modo banir: o próximo clique numa carta a remove da partida em vez de escolhê-la
  const [banMode, setBanMode] = useState(false);
  // Trava breve ao abrir o nível para evitar clique/toque acidental no mobile durante a ação
  const [canAcceptTap, setCanAcceptTap] = useState(false);
  useEffect(() => {
    setCanAcceptTap(false);
    const id = window.setTimeout(() => setCanAcceptTap(true), 300);
    return () => window.clearTimeout(id);
  }, [hud.level]);
  const banning = banMode && hud.banishesLeft > 0;
  return (
    <div className={styles.overlay} role="dialog" aria-label="Escolha uma melhoria">
      <div className={styles.panel} data-count={choiceCount >= 4 ? "4" : "3"}>
        <div className={styles.level}>
          <Star fill="currentColor" size={15} /> Nível {hud.level} <Star fill="currentColor" size={15} />
        </div>
        <h3 className={styles.title}>{banning ? "Toque na melhoria para banir" : "Escolha uma melhoria"}</h3>
        <div className={styles.cards} data-count={choiceCount >= 4 ? "4" : "3"}>
          {hud.upgradeChoices.map((choice, idx) => {
            const evo = choice.kind === "evolution";
            const unbannable = banning && evo;
            const { partner, target, ready, complete, blocked } = pairing(choice, hud);
            const synergyMatch =
              choice.kind === "weapon"
                ? SYNERGIES.find((syn) => {
                    const [a, b] = syn.weapons;
                    if (a === choice.id) return ownedWeaponIds.has(b);
                    if (b === choice.id) return ownedWeaponIds.has(a);
                    return false;
                  })
                : undefined;
            return (
              <button
                key={choice.kind + choice.id}
                type="button"
                aria-disabled={unbannable || undefined}
                onClick={() => {
                  if (!canAcceptTap) return;
                  if (banning) {
                    if (evo) return;
                    onBanish(idx);
                    setBanMode(false);
                  } else onSelect(idx);
                }}
                aria-label={banning && !evo ? `Banir ${choice.name}` : unbannable ? `${choice.name} · evoluções não podem ser banidas` : undefined}
                className={styles.card}
                data-evolved={evo}
                data-banning={banning && !evo ? true : undefined}
                data-unbannable={unbannable ? true : undefined}
                style={{ "--tint": choice.color, "--delay": idx * 55 + "ms" } as CSSProperties}
              >
                <span className={styles.poster}>
                  <span className={styles.category}>
                    {evo ? "Evolução" : choice.kind === "weapon" ? "Arma" : "Passiva"}
                  </span>
                  <kbd>{idx + 1}</kbd>
                  <SkillArt id={choice.id} className={styles.art} />
                </span>
                <span className={styles.detail}>
                  <span className={styles.ranks}>
                    {evo ? "★ " + choice.tagline : choice.isNew ? "Nova" : "Nível " + choice.nextLevel}
                    {!evo &&
                      Array.from({ length: choice.maxLevel }, (_, i) => (
                        <i
                          key={i}
                          data-rank={i < choice.currentLevel ? "owned" : i < choice.nextLevel ? "next" : ""}
                        />
                      ))}
                  </span>
                  <strong>{choice.name}</strong>
                  <span className={styles.description}>{choice.description}</span>
                  {synergyMatch && (
                    <span
                      className={styles.synergy}
                      style={{ "--syn": synergyMatch.color } as CSSProperties}
                    >
                      <Sparkles size={12} aria-hidden />
                      {choice.isNew ? "Sinergia: " : "Sinergia ativa: "}
                      {synergyMatch.name}
                    </span>
                  )}
                  <span className={styles.recipe}>
                    {evo ? (
                      unbannable ? (
                        "Evoluções não podem ser banidas"
                      ) : (
                        <>
                          <Star size={14} fill="#ffd263" /> Evolução {used + 1} de {EVOLUTION_LIMIT}
                        </>
                      )
                    ) : used === EVOLUTION_LIMIT ? (
                      "Evoluções completas"
                    ) : complete ? (
                      "Evolução ativa"
                    ) : blocked ? (
                      blocked
                    ) : (
                      <>
                        {ready ? <Check size={14} color="#69e9bc" /> : <Plus size={13} />}
                        <SkillArt id={partner.id} className="size-5" />
                        {partner.shortName} nv. {target}
                      </>
                    )}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!canAcceptTap) return;
              setBanMode(false);
              onReroll();
            }}
            disabled={hud.rerollsLeft <= 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/25 bg-slate-950/70 px-3 text-xs font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 [@media(any-pointer:coarse)]:h-11 [@media(any-pointer:coarse)]:px-4"
          >
            <Dices size={15} aria-hidden /> Sortear de novo
            <span className="tabular-nums text-amber-300">{hud.rerollsLeft}</span>
            <kbd className="hidden rounded bg-white/10 px-1 text-[10px] [@media(pointer:fine)]:inline">R</kbd>
          </button>
          <button
            type="button"
            aria-pressed={banning}
            onClick={() => {
              if (!canAcceptTap) return;
              setBanMode((v) => !v);
            }}
            disabled={hud.banishesLeft <= 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/25 bg-slate-950/70 px-3 text-xs font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 aria-pressed:border-rose-400 aria-pressed:bg-rose-950 [@media(any-pointer:coarse)]:h-11 [@media(any-pointer:coarse)]:px-4"
          >
            <Ban size={15} aria-hidden /> {banning ? "Cancelar" : "Banir"}
            <span className="tabular-nums text-amber-300">{hud.banishesLeft}</span>
          </button>
        </div>
        <p className={styles.hint}>
          Armas {hud.weapons.length}/{WEAPON_LIMIT} · Passivas {hud.passives.length}/{PASSIVE_LIMIT} ·{" "}
          {used < EVOLUTION_LIMIT
            ? "Combine arma no nível 5 e passiva no nível 2 para liberar uma evolução."
            : "Suas duas evoluções ficam ativas até o fim da partida."}
        </p>
      </div>
    </div>
  );
}

export function SkillPaths({ hud }: { hud: HudSnapshot }) {
  const full = hud.weapons.filter((w) => w.evolved).length >= EVOLUTION_LIMIT;
  return (
    <div className="space-y-1.5">
      <p className="mb-2 text-center text-xs text-slate-300">
        {full
          ? "Suas duas evoluções já estão ativas."
          : "Escolha até duas evoluções por partida ao subir de nível."}
      </p>
      {WEAPON_LIST.map((weapon) => {
        const item = hud.weapons.find((w) => w.id === weapon.id);
        const combo = EVOLUTIONS[weapon.id];
        const passive = hud.passives.find((p) => p.id === combo.passive);
        const blocked = (!item && hud.weapons.length >= WEAPON_LIMIT) || (!passive && hud.passives.length >= PASSIVE_LIMIT);
        const ready = !full && item?.level === weapon.maxLevel && (passive?.level ?? 0) >= PASSIVE_REQUIRED;
        return (
          <div key={weapon.id} className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5">
            <div className="flex items-center gap-1 text-[11px] font-semibold tabular-nums">
              <SkillArt id={weapon.id} className="size-6" />
              {item?.level ?? 0}/{weapon.maxLevel}
              <Plus size={11} />
              <SkillArt id={combo.passive} className="size-6" />
              {Math.min(PASSIVE_REQUIRED, passive?.level ?? 0)}/{PASSIVE_REQUIRED}
              <ArrowRight size={12} />
              <span className={item?.evolved ? "text-amber-300" : ready ? "text-emerald-300" : "text-white"}>
                {combo.name}{blocked && " · sem espaço"}
              </span>
              {item?.evolved && <Star size={12} fill="#ffce47" />}
            </div>
            <p className="pt-0.5 text-[11px] leading-tight text-slate-300">
              {weapon.shortName} + {PASSIVE_DEFINITIONS[combo.passive].shortName}
            </p>
          </div>
        );
      })}
    </div>
  );
}
