import { useState } from "react";
import { Accessibility, ArrowLeft, Music2, Play, SlidersHorizontal, Volume2, VolumeX } from "lucide-react";
import type { AccessibilitySettings } from "@/lib/games/ilha-do-avo/accessibility";
import { SOUND_GROUPS, type AudioChannel, type SoundCue } from "@/lib/games/ilha-do-avo/audio";
import type { IlhaDoAvoEngine } from "@/lib/games/ilha-do-avo/engine";
import type { HudSnapshot } from "@/lib/games/ilha-do-avo/types";
import { SkillArt } from "./SkillArt";
import { cn } from "@/lib/utils";

interface AudioProps {
  hud: HudSnapshot;
  engine: React.RefObject<IlhaDoAvoEngine | null>;
}

function VolumeRow({
  hud,
  engine,
  channel,
  name,
  icon,
}: AudioProps & { channel: AudioChannel; name: string; icon?: React.ReactNode }) {
  const cue: SoundCue | null = channel === "music" || channel === "effects" ? null : channel;
  const volume = Math.round(
    (cue ? (hud.cueLevels[cue] ?? 1) : channel === "music" ? hud.music : hud.effects) * 100
  );
  const silent = volume === 0;
  const toggle = (silent ? "Ativar " : "Silenciar ") + name;
  return (
    <div
      className={cn(
        "flex items-center gap-1.5 text-xs @min-[480px]:gap-3",
        cue && "@max-[370px]:grid @max-[370px]:grid-cols-[1fr_2rem_auto_auto] @max-[370px]:gap-y-0"
      )}
    >
      <span
        className={cn(
          "flex w-[39%] shrink-0 items-center gap-1.5 font-semibold leading-tight",
          cue && "@max-[370px]:col-start-1 @max-[370px]:row-start-1 @max-[370px]:w-auto"
        )}
      >
        {icon}
        {name}
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={volume}
        aria-label={name}
        aria-valuetext={volume + "%"}
        onChange={(event) => engine.current?.setVolume(channel, event.currentTarget.valueAsNumber / 100)}
        className={cn(
          "h-8 min-w-0 flex-1 cursor-pointer accent-amber-300 [@media(any-pointer:coarse)]:h-11",
          cue && "@max-[370px]:col-span-2 @max-[370px]:row-start-2 @max-[370px]:h-8 @max-[370px]:w-full [@media(any-pointer:coarse)]:@max-[370px]:h-10"
        )}
      />
      <span
        className={cn(
          "w-8 text-right text-[11px] text-slate-300 tabular-nums",
          cue && "@max-[370px]:col-start-2 @max-[370px]:row-start-1"
        )}
      >
        {volume}%
      </span>
      <button
        type="button"
        aria-label={toggle}
        title={toggle}
        onClick={() => engine.current?.toggleChannel(channel)}
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-lg hover:bg-white/15 [@media(any-pointer:coarse)]:size-11",
          silent && "text-rose-300",
          cue && "@max-[370px]:col-start-3 @max-[370px]:row-span-2"
        )}
      >
        {silent ? <VolumeX size={16} /> : <Volume2 size={16} />}
      </button>
      {cue && (
        <button
          type="button"
          aria-label={"Ouvir " + name}
          title={"Ouvir " + name}
          disabled={hud.muted || hud.effects === 0 || silent}
          onClick={() => engine.current?.previewSound(cue)}
          className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-300/15 text-amber-300 hover:bg-amber-300/25 disabled:opacity-30 @max-[370px]:col-start-4 @max-[370px]:row-span-2 [@media(any-pointer:coarse)]:size-11"
        >
          <Play size={13} fill="currentColor" />
        </button>
      )}
    </div>
  );
}

function ToggleRow({
  label,
  detail,
  checked,
  onToggle,
}: {
  label: string;
  detail: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-white/10"
    >
      <span className="min-w-0">
        <span className="block text-xs font-bold text-white">{label}</span>
        <span className="block text-[11px] leading-snug text-slate-300">{detail}</span>
      </span>
      <span
        aria-hidden
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors",
          checked ? "border-amber-200 bg-amber-400" : "border-white/25 bg-slate-800"
        )}
      >
        <span
          className={cn(
            "inline-block size-4 rounded-full bg-slate-950 transition-transform",
            checked ? "translate-x-5" : "translate-x-1 bg-white"
          )}
        />
      </span>
    </button>
  );
}

export function AudioSettings({
  hud,
  engine,
  accessibility,
  onChangeAccessibility,
  onBack,
}: AudioProps & {
  accessibility: AccessibilitySettings;
  onChangeAccessibility: (next: AccessibilitySettings) => void;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<"audio" | "accessibility">("audio");
  const [group, setGroup] = useState(0);
  const toggleFlag = (key: "showDamageNumbers" | "reduceFlash" | "reduceShake" | "highContrastTelegraphs") => {
    onChangeAccessibility({ ...accessibility, [key]: !accessibility[key] });
  };
  return (
    <div
      role="dialog"
      aria-label="Ajustes de som e acessibilidade"
      className="absolute inset-0 z-40 flex items-center justify-center overscroll-contain bg-slate-950/65 p-2 backdrop-blur-sm"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onBack();
        }
      }}
    >
      <div className="@container flex max-h-full w-full max-w-lg flex-col gap-2 rounded-2xl border-2 border-amber-200/60 bg-[#191930] p-3 text-white shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            autoFocus
            onClick={onBack}
            aria-label="Voltar"
            className="grid size-9 place-items-center rounded-lg bg-white/10 hover:bg-white/20 [@media(any-pointer:coarse)]:size-11"
          >
            <ArrowLeft size={18} />
          </button>
          <h3 className="flex-1 font-display text-lg font-bold">Ajustes</h3>
          {tab === "audio" && (
            <button
              type="button"
              onClick={() => engine.current?.toggleMute()}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-2 text-xs font-semibold hover:bg-white/20 [@media(any-pointer:coarse)]:min-h-11"
            >
              {hud.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              {hud.muted ? "Ativar som" : "Silenciar tudo"}
            </button>
          )}
        </div>

        <div role="tablist" aria-label="Categoria de ajustes" className="grid grid-cols-2 gap-1 rounded-lg bg-black/30 p-1">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "audio"}
            onClick={() => setTab("audio")}
            className={cn(
              "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-bold transition-colors [@media(any-pointer:coarse)]:min-h-11",
              tab === "audio" ? "bg-amber-400 text-slate-950" : "text-slate-300 hover:bg-white/10"
            )}
          >
            <Volume2 size={15} aria-hidden /> Som
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "accessibility"}
            onClick={() => setTab("accessibility")}
            className={cn(
              "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-bold transition-colors [@media(any-pointer:coarse)]:min-h-11",
              tab === "accessibility" ? "bg-amber-400 text-slate-950" : "text-slate-300 hover:bg-white/10"
            )}
          >
            <Accessibility size={15} aria-hidden /> Acessibilidade
          </button>
        </div>

        {tab === "audio" ? (
          <>
            <div className="rounded-xl bg-white/5 px-2 py-1">
              <VolumeRow
                hud={hud}
                engine={engine}
                channel="music"
                name="Música"
                icon={<Music2 size={16} className="text-amber-300" />}
              />
              <VolumeRow
                hud={hud}
                engine={engine}
                channel="effects"
                name="Efeitos"
                icon={<SlidersHorizontal size={16} className="text-teal-300" />}
              />
            </div>
            <div className="flex rounded-lg bg-black/25 p-1">
              {SOUND_GROUPS.map(({ name }, index) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={group === index}
                  onClick={() => setGroup(index)}
                  className="min-h-9 flex-1 rounded-md px-1 py-2 text-xs font-bold text-slate-300 aria-pressed:bg-slate-700 aria-pressed:text-white [@media(any-pointer:coarse)]:min-h-11"
                >
                  {name}
                </button>
              ))}
            </div>
            <p className="text-center text-[11px] text-slate-300">
              {hud.muted
                ? "O som geral está desligado."
                : hud.effects === 0
                  ? "Efeitos desligados. Aumente o volume de Efeitos para ouvir."
                  : "Use ▶ para ouvir. Zere Efeitos para deixar só a música."}
            </p>
            <div
              key={group}
              className="min-h-0 divide-y divide-white/10 overflow-y-auto overscroll-contain rounded-xl bg-black/15 px-2"
            >
              {SOUND_GROUPS[group]!.sounds.map((sound) => (
                <div key={sound.id} className="py-1">
                  <VolumeRow
                    hud={hud}
                    engine={engine}
                    channel={sound.id}
                    name={sound.name}
                    icon={
                      "color" in sound && (
                        <SkillArt id={sound.id} className="size-5 shrink-0 @min-[400px]:size-6" />
                      )
                    }
                  />
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="min-h-0 space-y-1.5 overflow-y-auto overscroll-contain rounded-xl bg-black/15 p-2">
            <ToggleRow
              label="Números de dano"
              detail="Exibe os valores flutuantes de dano e cura sobre os inimigos."
              checked={accessibility.showDamageNumbers}
              onToggle={() => toggleFlag("showDamageNumbers")}
            />
            <ToggleRow
              label="Reduzir flashes de tela"
              detail="Desativa a vinheta vermelha ao levar dano e suaviza piscadas de ataques."
              checked={accessibility.reduceFlash}
              onToggle={() => toggleFlag("reduceFlash")}
            />
            <ToggleRow
              label="Reduzir tremor e impactos"
              detail="Remove pausas bruscas de impacto (hitstop) e oscilações de aura."
              checked={accessibility.reduceShake}
              onToggle={() => toggleFlag("reduceShake")}
            />
            <ToggleRow
              label="Telégrafos de alto contraste"
              detail="Usa cores fortes e seguras para daltonismo nos avisos de chão e golpes de chefes."
              checked={accessibility.highContrastTelegraphs}
              onToggle={() => toggleFlag("highContrastTelegraphs")}
            />
            <div className="flex min-h-11 items-center justify-between gap-3 rounded-xl px-2.5 py-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">Densidade de partículas</p>
                <p className="text-[11px] leading-snug text-slate-300">
                  Reduz explosões e faíscas para maior clareza visual e desempenho.
                </p>
              </div>
              <div role="radiogroup" aria-label="Densidade de partículas" className="flex shrink-0 rounded-lg border border-white/20 bg-slate-950/75 p-0.5">
                {(["normal", "low"] as const).map((density) => (
                  <button
                    key={density}
                    type="button"
                    role="radio"
                    aria-checked={accessibility.particleDensity === density}
                    onClick={() => onChangeAccessibility({ ...accessibility, particleDensity: density })}
                    className={cn(
                      "min-h-9 rounded-md px-2.5 text-xs font-bold transition-colors [@media(any-pointer:coarse)]:min-h-11",
                      accessibility.particleDensity === density
                        ? "bg-amber-400 text-slate-950"
                        : "text-slate-300 hover:text-white"
                    )}
                  >
                    {density === "normal" ? "Normal" : "Baixa"}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
