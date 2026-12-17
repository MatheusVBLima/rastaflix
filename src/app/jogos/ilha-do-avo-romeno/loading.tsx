import { GameHeader } from "./GameHeader";
import { PageTransition, SkeletonTransition } from "@/components/layout/PageTransition";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <PageTransition name="route-ilha-do-avo">
      <div
        className="container mx-auto space-y-4 px-4 py-4 md:px-6"
        aria-busy="true"
        aria-label="Carregando jogo"
      >
        <GameHeader />

        <SkeletonTransition name="skeleton-ilha-do-avo">
          <div className="space-y-4">
            <Skeleton className="h-[min(76svh,840px)] min-h-[565px] w-full rounded-2xl md:min-h-[505px]" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
        </SkeletonTransition>
      </div>
    </PageTransition>
  );
}
