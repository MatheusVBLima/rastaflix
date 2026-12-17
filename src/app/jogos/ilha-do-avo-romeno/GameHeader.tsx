import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { GAME_COVER, GAME_TITLE } from "@/lib/games/ilha-do-avo/presentation";
import { RUN_STORY } from "@/lib/games/ilha-do-avo/lore";

export function GameHeader() {
  return (
    <header className="flex items-center gap-3">
      <Image
        src={GAME_COVER}
        width={96}
        height={54}
        alt=""
        className="size-12 rounded-lg object-cover object-[68%_center] sm:h-14 sm:w-24"
      />
      <div>
        <h1 className="font-display text-base leading-tight font-bold tracking-tight sm:text-2xl">
          {GAME_TITLE}
        </h1>
        <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{RUN_STORY.subtitle}</p>
      </div>
      <Link
        href="/jogos"
        className="ml-auto flex min-h-10 min-w-10 shrink-0 items-center justify-center gap-2 rounded-lg border px-2 text-sm font-medium hover:bg-accent sm:px-4"
      >
        <ArrowLeft className="size-4" aria-hidden />
        <span className="sr-only sm:not-sr-only">Todos os jogos</span>
      </Link>
    </header>
  );
}
