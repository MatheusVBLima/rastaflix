import { useState } from "react";
import { ArrowLeft, Music2, Play, SlidersHorizontal, Volume2, VolumeX } from "lucide-react";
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
        cue && "@max-[370px]:grid @max-[370px]:grid-cols-[1fr_2rem_2rem_2rem] @max-[370px]:gap-y-0"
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
          "h-8 min-w-0 flex-1 cursor-pointer accent-amber-300",
          cue && "@max-[370px]:col-span-2 @max-[370px]:row-start-2 @max-[370px]:h-6 @max-[370px]:w-full"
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
          "grid size-8 shrink-0 place-items-center rounded-lg hover:bg-white/15",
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
          className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-300/15 text-amber-300 hover:bg-amber-300/25 disabled:opacity-30 @max-[370px]:col-start-4 @max-[370px]:row-span-2"
        >
          <Play size={13} fill="currentColor" />
        </button>
      )}
    </div>
  );
}

export function AudioSettings({ hud, engine, onBack }: AudioProps & { onBack: () => void }) {
  const [group, setGroup] = useState(0);
  return (
    <div
      role="dialog"
      aria-label="Ajustes de áudio"
      className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-2 backdrop-blur-sm"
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
            className="grid size-9 place-items-center rounded-lg bg-white/10 hover:bg-white/20"
          >
            <ArrowLeft size={18} />
          </button>
          <h3 className="flex-1 font-display text-lg font-bold">Áudio</h3>
          <button
            type="button"
            onClick={() => engine.current?.toggleMute()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2 py-2 text-xs font-semibold hover:bg-white/20"
          >
            {hud.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            {hud.muted ? "Ativar som" : "Silenciar tudo"}
          </button>
        </div>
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
              className="flex-1 rounded-md px-1 py-2 text-xs font-bold text-slate-300 aria-pressed:bg-slate-700 aria-pressed:text-white"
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
      </div>
    </div>
  );
}
