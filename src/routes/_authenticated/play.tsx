import { createFileRoute } from "@tanstack/react-router";
import { BannerCarousel } from "@/components/BannerCarousel";
import { PLAY_CATEGORIES, PlayCategoryCard } from "@/components/PlayCategoryCard";
import { useBanners } from "@/hooks/useBanners";

export const Route = createFileRoute("/_authenticated/play")({
  head: () => ({
    meta: [
      { title: "Play — Esports Royale" },
      { name: "description", content: "Choose Tournaments, Challenges or League and jump into the arena." },
    ],
  }),
  component: PlayHub,
});

function PlayHub() {
  const banners = useBanners();

  return (
    <div className="space-y-5 sm:space-y-6">
      <header>
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
          Choose your arena
        </p>
        <h1 className="mt-1 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
          Play
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">
          Three ways to compete. Pick a lane and jump in.
        </p>
      </header>

      <BannerCarousel
        banners={banners.data ?? []}
        isLoading={banners.isLoading}
        isError={banners.isError}
        onRetry={() => void banners.refetch()}
      />

      <nav aria-label="Play modes" className="grid gap-3 sm:gap-4">
        {PLAY_CATEGORIES.map((category, index) => (
          <PlayCategoryCard key={category.to} category={category} index={index} />
        ))}
      </nav>
    </div>
  );
}
