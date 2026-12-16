import { EVOLUTIONS, WEAPON_DEFINITIONS } from "@/lib/games/ilha-do-avo/content";
import type { WeaponId } from "@/lib/games/ilha-do-avo/types";
import { cn } from "@/lib/utils";

interface RunAnalysisProps {
  stats?: {
    damageDealt: { id: string; amount: number }[];
    damageTaken: { source: string; amount: number }[];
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
  if (dealt.length === 0 && taken.length === 0) return null;

  return (
    <div className={cn("grid gap-4 sm:grid-cols-2", className)}>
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
  );
}
