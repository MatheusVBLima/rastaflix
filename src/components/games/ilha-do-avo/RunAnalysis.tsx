import { EVOLUTIONS, SYNERGIES, WEAPON_DEFINITIONS } from "@/lib/games/ilha-do-avo/content";
import { MUTATOR_BY_ID, sanitizeMutators } from "@/lib/games/ilha-do-avo/mutators";
import type { WeaponId } from "@/lib/games/ilha-do-avo/types";
import { cn } from "@/lib/utils";

interface RunAnalysisProps {
  stats?: {
    damageDealt: { id: string; amount: number }[];
    damageTaken: { source: string; amount: number }[];
    synergiesTriggered?: readonly string[];
    elitesDefeated?: number;
    mutators?: readonly string[];
  } | null;
  /** Build da partida: armas evoluídas aparecem com o nome da evolução */
  loadout?: { weapons: { id: string; evolved: boolean }[] } | null;
  /** "dark" para os painéis sobre o jogo; "card" para a página */
  tone?: "dark" | "card";
  className?: string;
}

function skillName(id: string, evolved: boolean): string {
  if (id === "fechar_live") return "Fechar a Live";
  if (!(id in WEAPON_DEFINITIONS)) return id;
  return evolved ? EVOLUTIONS[id as WeaponId].name : WEAPON_DEFINITIONS[id as WeaponId].name;
}

function Bars({
  title,
  rows,
  barClass,
  tone,
}: {
  title: string;
  rows: { label: string; amount: number }[];
  barClass: string;
  tone: "dark" | "card";
}) {
  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  const max = rows[0]?.amount ?? 0;
  const muted = tone === "dark" ? "text-zinc-400" : "text-muted-foreground";
  return (
    <div className="min-w-0 space-y-1.5">
      <p className={cn("text-[11px] font-semibold tracking-wide uppercase", muted)}>{title}</p>
      <ul className="space-y-1">
        {rows.slice(0, 5).map((row) => (
          <li key={row.label} className="text-xs">
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate">{row.label}</span>
              <span className={cn("shrink-0 tabular-nums", muted)}>
                {row.amount.toLocaleString("pt-BR")} · {total > 0 ? Math.round((row.amount / total) * 100) : 0}%
              </span>
            </div>
            <div className={cn("mt-0.5 h-1 rounded-full", tone === "dark" ? "bg-white/10" : "bg-muted")}>
              <div
                className={cn("h-full rounded-full", barClass)}
                style={{ width: `${max > 0 ? Math.max(3, (row.amount / max) * 100) : 0}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Análise pós-partida: de onde veio o dano causado e o dano sofrido. */
export function RunAnalysis({ stats, loadout, tone = "card", className }: RunAnalysisProps) {
  const evolved = new Set((loadout?.weapons ?? []).filter((w) => w.evolved).map((w) => w.id));
  const dealt = (stats?.damageDealt ?? []).filter((d) => d.amount > 0);
  const taken = (stats?.damageTaken ?? []).filter((d) => d.amount > 0);
  const triggered = (stats?.synergiesTriggered ?? [])
    .map((id) => SYNERGIES.find((s) => s.id === id))
    .filter((s): s is (typeof SYNERGIES)[number] => Boolean(s));
  const activeMutators = sanitizeMutators(stats?.mutators);
  const elites = stats?.elitesDefeated ?? 0;
  if (dealt.length === 0 && taken.length === 0 && triggered.length === 0 && activeMutators.length === 0 && elites === 0) return null;

  const muted = tone === "dark" ? "text-zinc-400" : "text-muted-foreground";

  return (
    <div className={cn("space-y-3", className)}>
      {(dealt.length > 0 || taken.length > 0) && (
        <div className="grid gap-4 sm:grid-cols-2">
          {dealt.length > 0 && (
            <Bars
              title="Dano causado"
              tone={tone}
              barClass="bg-amber-400"
              rows={dealt.map((d) => ({ label: skillName(d.id, evolved.has(d.id)), amount: d.amount }))}
            />
          )}
          {taken.length > 0 && (
            <Bars
              title="Dano recebido"
              tone={tone}
              barClass="bg-rose-400"
              rows={taken.map((d) => ({ label: d.source, amount: d.amount }))}
            />
          )}
        </div>
      )}
      {(triggered.length > 0 || activeMutators.length > 0 || elites > 0) && (
        <div className={cn("flex flex-wrap items-center gap-1.5 border-t pt-2.5 text-[11px]", tone === "dark" ? "border-white/10" : "border-border")}>
          {activeMutators.map((id) => {
            const mod = MUTATOR_BY_ID[id];
            return (
              <span
                key={id}
                title={mod.detail}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold",
                  tone === "dark" ? "border-white/15 bg-white/5" : "border-border bg-muted/50"
                )}
                style={{ color: mod.color, borderColor: `${mod.color}66` }}
              >
                🔥 {mod.name}
              </span>
            );
          })}
          {triggered.map((syn) => (
            <span
              key={syn.id}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold",
                tone === "dark" ? "border-white/15 bg-white/5" : "border-border bg-muted/50"
              )}
              style={{ color: syn.color }}
            >
              ✦ {syn.name}
            </span>
          ))}
          {elites > 0 && (
            <span className={cn("ml-auto tabular-nums font-medium", muted)}>
              Elites modificados: {elites}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
