"use client";

import Image from "next/image";
import { memo, useEffect, useRef, useState, type ComponentProps } from "react";
import { ArrowUp, Map, MapPin, Shield, Skull, Sparkles, Swords, Trophy, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PATTERNS } from "@/lib/games/ilha-do-avo/bossPatterns";
import {
  ELITE_MODIFIER_INFO, ENEMY_ARCHETYPES, EVOLUTION_LIMIT, EVOLUTIONS, MAP_DEFINITIONS, MAP_LIST,
  PASSIVE_DEFINITIONS, PASSIVE_LIST, PASSIVE_REQUIRED, SYNERGIES, WEAPON_DEFINITIONS, WEAPON_LIST,
} from "@/lib/games/ilha-do-avo/content";
import { FIELD_GUIDE, STAGE_STORY } from "@/lib/games/ilha-do-avo/lore";
import { GAME_ART } from "@/lib/games/ilha-do-avo/presentation";
import type { EliteModifierId, MapId } from "@/lib/games/ilha-do-avo/types";
import { cn } from "@/lib/utils";
import { GameLeaderboard } from "./GameLeaderboard";
import { PlayerCareer } from "./PlayerCareer";
import { SkillArt } from "./SkillArt";

const sections = [
  { label: "Fases", icon: Map },
  { label: "Arsenal", icon: Swords },
  { label: "Horda", icon: Skull },
  { label: "Carreira", icon: UserRound },
  { label: "Ranking", icon: Trophy },
];

type RouteProps = {
  currentMap: MapId;
  canSelect: boolean;
  onSelectMap: (id: MapId) => void;
};

export const GameGuide = memo(function GameGuide({
  currentMap, canSelect, onSelectMap, ...career
}: RouteProps & ComponentProps<typeof PlayerCareer>) {
  return (
    <Tabs defaultValue="Fases" className="gap-6 pb-6">
      <TabsList aria-label="Guia do jogo" className="grid h-auto w-full grid-cols-5 rounded-xl border bg-card p-1">
        {sections.map(({ label, icon: Icon }) => (
          <TabsTrigger
            key={label}
            value={label}
            className="h-auto min-w-0 flex-col rounded-lg px-0 py-2.5 text-[10px] font-semibold hover:bg-muted data-[state=active]:bg-amber-400 data-[state=active]:text-black sm:flex-row sm:gap-2 sm:text-sm dark:data-[state=active]:bg-amber-400 dark:data-[state=active]:text-black"
          >
            <Icon aria-hidden />{label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="Fases">
        <CampaignRoute key={currentMap} currentMap={currentMap} canSelect={canSelect} onSelectMap={onSelectMap} />
      </TabsContent>
      <TabsContent value="Arsenal"><Arsenal /></TabsContent>
      <TabsContent value="Horda"><Horde /></TabsContent>
      <TabsContent value="Carreira"><PlayerCareer {...career} /></TabsContent>
      <TabsContent value="Ranking"><GameLeaderboard currentUserId={career.userId ?? undefined} /></TabsContent>
    </Tabs>
  );
});

function CampaignRoute({ currentMap, canSelect, onSelectMap }: RouteProps) {
  const [id, setId] = useState(currentMap);
  const stage = MAP_DEFINITIONS[id];
  const story = STAGE_STORY[id];
  const activeCard = useRef<HTMLButtonElement>(null);

  // Na tela pequena, revele a fase atual sem rolar a página para fora da arena.
  useEffect(() => {
    const card = activeCard.current;
    const strip = card?.parentElement;
    if (!card || !strip || strip.scrollWidth <= strip.clientWidth) return;
    strip.scrollLeft = card.offsetLeft - (strip.clientWidth - card.offsetWidth) / 2;
  }, [id]);

  return (
    <section className="space-y-4">
      <h2 className="font-display text-xl font-semibold tracking-tight">Rota da campanha</h2>
      <div className="relative flex snap-x gap-3 overflow-x-auto pb-2 lg:grid lg:grid-cols-5">
        {MAP_LIST.map((map) => (
          <button
            key={map.id}
            ref={id === map.id ? activeCard : null}
            type="button"
            aria-pressed={id === map.id}
            onClick={() => setId(map.id)}
            className={cn(
              "group relative isolate aspect-[5/6] w-44 shrink-0 snap-start overflow-hidden rounded-xl bg-slate-950 text-left text-white outline-offset-[-4px] focus-visible:outline-2 sm:w-52 lg:w-full",
              id === map.id && "outline-2 outline-amber-400"
            )}
          >
            <Image src={`${GAME_ART}/${map.id}.webp`} fill alt="" unoptimized className="-z-30 object-cover" />
            <Image
              src={`${GAME_ART}/${map.bossArchetypeId}.webp`}
              width={400}
              height={400}
              unoptimized
              alt=""
              className="absolute inset-x-0 top-[10%] -z-20 w-full drop-shadow-lg motion-safe:transition-transform motion-safe:group-hover:scale-105"
            />
            <span className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,#060c1f_4%,#060c1fdb_22%,transparent_59%)]" />
            <span className={cn(
              "absolute top-3 left-3 rounded px-2 py-1 text-[10px] font-bold tracking-wider uppercase",
              id === map.id ? "bg-amber-400 text-black" : "bg-slate-950/85"
            )}>
              Fase {String(map.order).padStart(2, "0")}
            </span>
            <span className="absolute inset-x-4 bottom-4">
              <span className="block font-display text-sm leading-snug font-bold text-balance xl:text-base">{map.name}</span>
              <span className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                <Skull className="size-3.5" aria-hidden />{map.bossDisplayName}
              </span>
            </span>
          </button>
        ))}
      </div>
      <div aria-live="polite" className="grid gap-5 rounded-xl border bg-card p-5 text-sm leading-relaxed text-muted-foreground md:grid-cols-2 md:gap-8 md:p-6">
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-primary">
            <MapPin className="size-4" aria-hidden />{stage.stateLabel}
          </div>
          <h3 className="font-display text-lg font-semibold text-foreground">{stage.name}</h3>
          <p>{story.why}</p>
          <p className="text-xs">{stage.landmarks.join(" · ")}</p>
          {canSelect && (
            <Button type="button" onClick={() => onSelectMap(id)}>
              <ArrowUp aria-hidden />
              {id === currentMap ? "Voltar ao jogo" : stage.order === 1 ? "Selecionar campanha" : "Selecionar para treino"}
            </Button>
          )}
        </div>
        <div className="space-y-3 border-t pt-5 md:border-t-0 md:border-l md:pt-0 md:pl-8">
          <div className="flex items-center gap-2 text-xs font-semibold text-primary">
            <Skull className="size-4" aria-hidden />{stage.isFinalStage ? "Chefe final" : "Chefe da fase"}
          </div>
          <h3 className="font-display text-lg font-semibold text-foreground">{stage.bossDisplayName}</h3>
          <p>{FIELD_GUIDE[stage.bossArchetypeId]}</p>
          <p><strong className="text-foreground">{story.dash} · {story.burst}</strong><br />{PATTERNS[id].hint}</p>
          <p><Shield className="mr-1 inline size-4 text-primary" aria-hidden />
            <strong className="text-foreground">{stage.bossSignature.name}</strong><br />{stage.bossSignature.counter}
          </p>
        </div>
      </div>
    </section>
  );
}

function Arsenal() {
  return (
    <section className="space-y-4">
      <h2 className="font-display text-xl font-semibold">Arsenal do Ovelhera</h2>
      <p className="text-sm text-muted-foreground">Combine a arma com a passiva indicada. Ao subir de nível, escolha até {EVOLUTION_LIMIT} evoluções por partida.</p>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {WEAPON_LIST.map((weapon) => {
          const evo = EVOLUTIONS[weapon.id];
          const passive = PASSIVE_DEFINITIONS[evo.passive];
          return (
            <li key={weapon.id} className="flex flex-col gap-4 rounded-xl border bg-card p-5 text-sm">
              <div className="flex items-center gap-3">
                <SkillArt id={weapon.id} className="size-12 shrink-0" />
                <div>
                  <h3 className="font-bold">{weapon.name}</h3>
                  <p className="text-muted-foreground">{weapon.tagline}</p>
                </div>
              </div>
              <div className="mt-auto space-y-1 border-t pt-3">
                <p className="flex items-center gap-2 text-xs font-semibold">
                  <SkillArt id={passive.id} className="size-6 shrink-0" />
                  {weapon.shortName} nv. {weapon.maxLevel} + {passive.shortName} nv. {PASSIVE_REQUIRED}
                </p>
                <p className="font-semibold text-primary">{evo.name}</p>
                <p className="text-muted-foreground">{evo.effect}</p>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="space-y-3 pt-4">
        <h3 className="flex items-center gap-2 font-display text-lg font-semibold">
          <Sparkles className="size-4 text-amber-400" aria-hidden /> Sinergias de habilidades ({SYNERGIES.length})
        </h3>
        <p className="text-sm text-muted-foreground">
          Ativam automaticamente quando você equipa o par de armas na mesma partida — sem precisar evoluir antes.
        </p>
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {SYNERGIES.map((syn) => {
            const [w1, w2] = syn.weapons;
            return (
              <li key={syn.id} className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-sm">
                <div className="flex items-center gap-2">
                  <SkillArt id={w1} className="size-8 shrink-0" />
                  <span className="text-xs font-bold text-muted-foreground">+</span>
                  <SkillArt id={w2} className="size-8 shrink-0" />
                  <div className="min-w-0">
                    <h4 className="font-bold" style={{ color: syn.color }}>{syn.name}</h4>
                    <p className="truncate text-xs text-muted-foreground">
                      {WEAPON_DEFINITIONS[w1].shortName} + {WEAPON_DEFINITIONS[w2].shortName}
                    </p>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">{syn.detail}</p>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="space-y-3 pt-4">
        <h3 className="font-display text-lg font-semibold">Passivas ({PASSIVE_LIST.length})</h3>
        <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {PASSIVE_LIST.map((passive) => (
            <li key={passive.id} className="flex items-start gap-2.5 rounded-xl border bg-card p-3 text-xs">
              <SkillArt id={passive.id} className="size-8 shrink-0" />
              <div className="min-w-0">
                <h4 className="font-bold">{passive.name}</h4>
                <p className="mt-0.5 leading-snug text-muted-foreground">{passive.tagline}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const roleNames = {
  chaser: "Perseguidor", bruiser: "Brigão", tank: "Tanque",
  skirmisher: "Atirador", support: "Apoio", boss: "Chefe",
};

function Horde() {
  return (
    <section className="space-y-4">
      <h2 className="font-display text-xl font-semibold">Inimigos da horda</h2>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {Object.values(ENEMY_ARCHETYPES).filter(enemy => !enemy.isBoss).map(enemy => (
          <li key={enemy.id} className="flex items-center gap-3 overflow-hidden rounded-xl border bg-card py-4 pr-4">
            <Image src={`${GAME_ART}/${enemy.id}.webp`} alt="" width={108} height={108} loading="eager" unoptimized className="w-24 shrink-0 sm:w-28" />
            <div>
              <p className="text-xs font-semibold text-primary">{roleNames[enemy.role]}</p>
              <h3 className="font-bold">{enemy.name}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{FIELD_GUIDE[enemy.id]}</p>
            </div>
          </li>
        ))}
      </ul>

      <div className="space-y-3 pt-4">
        <h3 className="flex items-center gap-2 font-display text-lg font-semibold">
          <Shield className="size-4 text-amber-400" aria-hidden /> Modificadores de Elite ({Object.keys(ELITE_MODIFIER_INFO).length})
        </h3>
        <p className="text-sm text-muted-foreground">
          Inimigos de elite podem surgir com um halo colorido e um modificador especial (100% de chance no Modo Infinito).
        </p>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {(Object.entries(ELITE_MODIFIER_INFO) as [EliteModifierId, { name: string; detail: string; color: string }][]).map(
            ([id, mod]) => (
              <li key={id} className="flex items-start gap-3 rounded-xl border bg-card p-4 text-sm">
                <span
                  aria-hidden
                  className="mt-1 size-3 shrink-0 rounded-full ring-2 ring-white/20"
                  style={{ backgroundColor: mod.color }}
                />
                <div>
                  <h4 className="font-bold" style={{ color: mod.color }}>{mod.name}</h4>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{mod.detail}</p>
                </div>
              </li>
            )
          )}
        </ul>
      </div>
    </section>
  );
}
