import { createFileRoute, Link } from "@tanstack/react-router";
import { Radio, Trophy } from "lucide-react";
import { BannerCarousel } from "@/components/BannerCarousel";
import { PLAY_CATEGORIES, PlayCategoryCard } from "@/components/PlayCategoryCard";
import { useBanners } from "@/hooks/useBanners";
import { useLiveStream } from "@/hooks/useLiveStream";

export const Route = createFileRoute("/_authenticated/play")({
  head: () => ({
    meta: [
      { title: "Play — Esports Royale" },
      {
        name: "description",
        content: "Choose Tournaments, Challenges or League and jump into the arena.",
      },
    ],
  }),
  component: PlayHub,
});

function PlayHub() {
  const banners = useBanners();
  const liveStream = useLiveStream();
  const live = liveStream.data ?? { isLive: false, url: null };

  return (
    <div className="space-y-5 sm:space-y-6">
      <header>
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-yellow">
          Choose your arena
        </p>
        <h1 className="gradient-text mt-1 inline-block font-display text-4xl font-black uppercase tracking-tight sm:text-5xl">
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

      <div className="flex items-stretch gap-3">
        <Link
          to="/leaderboard"
          className="group relative flex min-h-14 flex-1 items-center justify-center gap-2 overflow-hidden rounded-full border border-black bg-[linear-gradient(180deg,#d7fbff_0%,#22d3ee_28%,#0891b2_62%,#0b4f63_100%)] px-3 py-3 font-display text-xs font-black uppercase tracking-[0.12em] text-black sm:text-[13px] sm:tracking-[0.16em] shadow-[inset_0_2px_0_rgba(255,255,255,0.65),inset_0_-4px_8px_rgba(0,0,0,0.35),0_6px_14px_rgba(0,0,0,0.45)] transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:translate-y-0"
        >
          <span
            className="pointer-events-none absolute inset-x-6 top-1 h-1/3 rounded-full bg-white/35 blur-[2px]"
            aria-hidden="true"
          />
          <Trophy className="relative h-5 w-5 shrink-0 text-white" aria-hidden="true" />
          <span className="relative truncate text-white">Ranks</span>
        </Link>

        {live.isLive && live.url ? (
          <a
            href={live.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group relative flex min-h-14 flex-1 items-center justify-center gap-2 overflow-hidden rounded-full border border-black bg-[linear-gradient(180deg,#c9f7d2_0%,#22c55e_28%,#159a47_62%,#0d5c2b_100%)] px-3 py-3 font-display text-xs font-black uppercase tracking-[0.12em] text-black sm:text-[13px] sm:tracking-[0.16em] shadow-[inset_0_2px_0_rgba(255,255,255,0.55),inset_0_-4px_8px_rgba(0,0,0,0.35),0_6px_14px_rgba(0,0,0,0.45)] transition-transform duration-200 hover:-translate-y-0.5 active:translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:translate-y-0"
          >
            <span
              className="pointer-events-none absolute inset-x-6 top-1 h-1/3 rounded-full bg-white/35 blur-[2px]"
              aria-hidden="true"
            />
            <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
            </span>
            <span className="relative truncate">Join Live</span>
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : (
          <span
            aria-disabled="true"
            className="relative flex min-h-14 flex-1 items-center justify-center gap-2 overflow-hidden rounded-full border border-black bg-[linear-gradient(180deg,#ffc9c5_0%,#ff4d4d_28%,#b91c1c_62%,#6b0f0f_100%)] px-3 py-3 font-display text-xs font-black uppercase tracking-[0.12em] text-destructive-foreground opacity-90 sm:text-[13px] sm:tracking-[0.16em] shadow-[inset_0_2px_0_rgba(255,255,255,0.4),inset_0_-3px_6px_rgba(0,0,0,0.35)]"
          >
            <Radio className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="truncate">Not Live</span>
          </span>
        )}
      </div>

      <nav aria-label="Play modes" className="grid gap-3 sm:gap-4">
        {PLAY_CATEGORIES.map((category) => (
          <PlayCategoryCard key={category.to} category={category} />
        ))}
      </nav>
    </div>
  );
}
