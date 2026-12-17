import { GameHeader } from "./GameHeader";
import { dehydrate, HydrationBoundary, QueryClient } from "@tanstack/react-query";
import { IlhaDoAvoGame } from "@/components/games/ilha-do-avo/IlhaDoAvoGame";
import { PageTransition, RevealTransition } from "@/components/layout/PageTransition";
import { fetchGameLeaderboard } from "@/lib/queries";
import { queryKeys } from "@/lib/query-keys";
import { RUN_STORY } from "@/lib/games/ilha-do-avo/lore";
import { GAME_SLUG } from "@/lib/games/ilha-do-avo/types";
import { pageMetadata } from "@/lib/site-metadata";
import { GAME_COVER, GAME_TITLE } from "@/lib/games/ilha-do-avo/presentation";

const base = pageMetadata(
  `${GAME_TITLE} – ${RUN_STORY.subtitle}`,
  "Enfrente os haters em cinco fases, da Ilha do Avô Romeno a São Luís, e dispute o ranking global.",
  "/jogos/ilha-do-avo-romeno"
);

export const metadata = {
  ...base,
  openGraph: { ...base.openGraph, images: [{ url: GAME_COVER, alt: GAME_TITLE }] },
  twitter: { ...base.twitter, images: [GAME_COVER] },
};

export default async function IlhaDoAvoRomenoPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { staleTime: Infinity },
    },
  });

  await queryClient.prefetchQuery({
    queryKey: queryKeys.games.leaderboard(GAME_SLUG),
    queryFn: () => fetchGameLeaderboard(GAME_SLUG, 15),
  });

  return (
    <PageTransition name="route-ilha-do-avo">
      <div className="container mx-auto space-y-4 px-4 py-4 md:px-6">
        <GameHeader />

        <RevealTransition>
          <HydrationBoundary state={dehydrate(queryClient)}>
            <IlhaDoAvoGame />
          </HydrationBoundary>
        </RevealTransition>
      </div>
    </PageTransition>
  );
}
