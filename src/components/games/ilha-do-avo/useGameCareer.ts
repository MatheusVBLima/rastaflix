import { useQuery } from "@tanstack/react-query";
import { getMyGameCareer } from "@/actions/gameScoreActions";
import { computePersonalStats } from "@/lib/games/ilha-do-avo/careerStats";
import { difficultyClearRewards } from "@/lib/games/ilha-do-avo/collection";
import { computeSeasonProgress } from "@/lib/games/ilha-do-avo/season";
import { GAME_SLUG } from "@/lib/games/ilha-do-avo/types";
import { queryKeys } from "@/lib/query-keys";

/** Carreira do jogador autenticado. A tela do jogo e o painel compartilham o mesmo cache. */
export function useGameCareer(userId?: string | null) {
  return useQuery({
    queryKey: queryKeys.games.career(GAME_SLUG, userId ?? ""),
    queryFn: async () => {
      const res = await getMyGameCareer(GAME_SLUG);
      if (!res.success || !res.career) throw new Error(res.message ?? "Falha ao carregar a carreira.");
      return {
        ...res.career,
        season: res.career.season ?? computeSeasonProgress([]),
        personalStats: res.career.personalStats ?? computePersonalStats([]),
        difficultyRewards: res.career.difficultyRewards ?? difficultyClearRewards([]),
        collection: {
          ...res.career.collection,
          skillNodes: res.career.collection.skillNodes ?? [],
        },
      };
    },
    enabled: Boolean(userId),
    staleTime: 60_000,
  });
}
