import type { CSSProperties } from "react";
import { ArrowRight, Check, Plus, Star } from "lucide-react";
import {
  EVOLUTIONS,
  EVOLUTION_LIMIT,
  PASSIVE_DEFINITIONS,
  PASSIVE_REQUIRED,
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
  return { partner, target, ready: current >= target, complete: progress(weapon.id) < 0 };
}

export function SkillChoices({ hud, onSelect }: { hud: HudSnapshot; onSelect: (idx: number) => void }) {
  const used = hud.weapons.filter((w) => w.evolved).length;
  return (
    <div className={styles.overlay} role="dialog" aria-label="Escolha uma melhoria">
      <div className={styles.panel}>
        <div className={styles.level}>
          <Star fill="currentColor" size={15} /> Nível {hud.level} <Star fill="currentColor" size={15} />
        </div>
        <h3 className={styles.title}>Escolha uma melhoria</h3>
        <div className={styles.cards}>
          {hud.upgradeChoices.map((choice, idx) => {
            const evo = choice.kind === "evolution";
            const { partner, target, ready, complete } = pairing(choice, hud);
            return (
              <button
                key={choice.kind + choice.id}
                type="button"
                onClick={() => onSelect(idx)}
                className={styles.card}
                data-evolved={evo}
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
                  <span className={styles.recipe}>
                    {evo ? (
                      <>
                        <Star size={14} fill="#ffd263" /> Evolução {used + 1} de {EVOLUTION_LIMIT}
                      </>
                    ) : used === EVOLUTION_LIMIT ? (
                      "Evoluções completas"
                    ) : complete ? (
                      "Evolução ativa"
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
        <p className={styles.hint}>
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
                {combo.name}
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
