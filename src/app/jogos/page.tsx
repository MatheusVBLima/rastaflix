import Image from "next/image";
import { GAME_COVER, GAME_TITLE } from "@/lib/games/ilha-do-avo/presentation";
import Link from "next/link";
import { ArrowRight, LayoutGrid, Map, Play, Smile, Trophy } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageTransition } from "@/components/layout/PageTransition";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "Jogos",
  "Jogos do Universo Ovelhera com ranking global.",
  "/jogos"
);

export default function JogosPage() {
  return (
    <PageTransition name="route-jogos">
      <div className="container mx-auto space-y-7 px-4 py-7 md:px-6">
        <PageHeader
          slug="jogos"
          title="Jogos"
          description="Jogos do Universo Ovelhera para jogar direto no navegador."
        />

        <Link
          href="/jogos/ilha-do-avo-romeno"
          aria-label={`Jogar ${GAME_TITLE}`}
          className="group @container relative isolate block overflow-hidden rounded-2xl border border-white/15 bg-[#091328] text-white focus-visible:ring-2 focus-visible:ring-primary"
        >
          <div className="relative aspect-video overflow-hidden sm:absolute sm:inset-y-0 sm:right-0 sm:w-[77%] sm:aspect-auto">
            <Image
              src={GAME_COVER}
              alt=""
              fill
              preload
              unoptimized
              className="object-cover object-right-top motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-[1.02]"
            />
            <div className="absolute inset-0 bg-[linear-gradient(0deg,#091328,transparent_32%)] sm:bg-[linear-gradient(90deg,#091328_1%,#091328e8_15%,#09132855_30%,transparent_45%)]" />
          </div>
          <div className="relative -mt-7 flex flex-col items-start justify-center gap-5 px-6 pb-7 sm:mt-0 sm:min-h-[42cqw] sm:gap-[2.2cqw] sm:p-[4cqw]">
            <h2
              className="-rotate-3 -skew-x-6 text-[10.8cqw] leading-[0.97] font-black tracking-[-0.05em] uppercase sm:text-[4.7cqw]"
              style={{ fontFamily: "var(--font-unbounded), sans-serif", textShadow: "0 0.07em #657993, 0 0.14em #030817, 0 0.17em 0.3em #030817" }}
            >
              Ovelheira{" "}
              <span className="block text-[#ffdc38]" style={{ textShadow: "0 0.07em #e87011, 0 0.14em #030817, 0 0.17em 0.3em #030817" }}>
                Survivors
              </span>
            </h2>
            <div className="space-y-3 sm:max-w-[35cqw]">
              <p className="text-sm leading-relaxed font-medium text-balance text-slate-100 lg:text-base">
                Abra caminho entre os haters e enfrente a Morango em São Luís.
              </p>
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-300 lg:text-sm">
                <Map className="size-4" aria-hidden /> 5 fases
                <Trophy className="ml-3 size-4" aria-hidden /> Ranking global
              </div>
            </div>
            <span className="inline-flex h-12 items-center gap-2 rounded-lg bg-amber-400 px-6 font-bold text-black shadow-[0_4px_0_#be5905] transition-colors group-hover:bg-amber-300">
              <Play className="size-4 fill-current" aria-hidden /> Jogar agora
            </span>
          </div>
        </Link>

        {/* Outros jogos da plataforma */}
        <section className="space-y-4">
          <h2 className="text-sm font-medium text-muted-foreground">
            Outros jogos do Rastaflix
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Link
              href="/ovelhera-dle"
              className="group flex flex-col justify-between gap-4 rounded-xl border bg-card p-5 transition-[border-color,background-color] duration-150 ease-out hover:border-foreground/20 hover:bg-accent/35"
            >
              <div className="flex items-center justify-between">
                <Smile className="size-6 text-primary" aria-hidden />
                <ArrowRight
                  className="size-4 text-muted-foreground transition-transform duration-150 ease-out group-hover:translate-x-1"
                  aria-hidden
                />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-xl font-semibold">Ovelhera DLE</h3>
                <p className="text-sm text-muted-foreground">
                  Adivinhe as histórias do Ovelhera usando apenas os emojis.
                </p>
              </div>
            </Link>

            <Link
              href="/bingo"
              className="group flex flex-col justify-between gap-4 rounded-xl border bg-card p-5 transition-[border-color,background-color] duration-150 ease-out hover:border-foreground/20 hover:bg-accent/35"
            >
              <div className="flex items-center justify-between">
                <LayoutGrid className="size-6 text-primary" aria-hidden />
                <ArrowRight
                  className="size-4 text-muted-foreground transition-transform duration-150 ease-out group-hover:translate-x-1"
                  aria-hidden
                />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-xl font-semibold">Bingo Rastafari</h3>
                <p className="text-sm text-muted-foreground">
                  Marque na cartela 4x4 o que acontecer na live.
                </p>
              </div>
            </Link>
          </div>
        </section>
      </div>
    </PageTransition>
  );
}
