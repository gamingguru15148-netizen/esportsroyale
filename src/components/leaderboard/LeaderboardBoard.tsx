import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { LeaderboardList } from "@/components/leaderboard/LeaderboardList";
import { Podium } from "@/components/leaderboard/Podium";
import type { LeaderboardSectionConfig } from "@/components/leaderboard/sections";
import type { LeaderboardPlayer } from "@/lib/leaderboard.functions";
import type { LeaderboardPeriod } from "@/lib/leaderboard-ranking";
import { cn } from "@/lib/utils";

const PERIODS: { id: LeaderboardPeriod; label: string }[] = [
  { id: "weekly", label: "Weekly" },
  { id: "allTime", label: "All-time" },
];

export function LeaderboardBoard({
  section,
  players,
}: {
  section: LeaderboardSectionConfig;
  players: Record<LeaderboardPeriod, LeaderboardPlayer[]>;
}) {
  const [period, setPeriod] = useState<LeaderboardPeriod>("weekly");
  const rows = players[period];
  const Icon = section.icon;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="glass-panel rounded-lg px-3 py-2 text-xs leading-relaxed text-foreground sm:max-w-lg">
          {section.rule}
          {period === "weekly" ? " Week resets Monday 00:00 UTC." : ""}
        </p>
        <div
          role="group"
          aria-label={`${section.label} time period`}
          className="inline-flex shrink-0 self-start rounded-lg border border-black bg-muted p-1 shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 sm:self-auto"
        >
          {PERIODS.map((option) => {
            const active = option.id === period;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => setPeriod(option.id)}
                className={cn(
                  "min-h-10 cursor-pointer rounded-md px-4 font-display text-xs font-bold uppercase tracking-wider transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  active
                    ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {rows.length === 0 ? (
        <div
          key={`${section.id}-${period}-empty`}
          className="leaderboard-board-enter glass-panel flex flex-col items-center gap-2 rounded-xl px-5 py-10 text-center"
        >
          <Icon className="h-8 w-8 text-primary" aria-hidden="true" />
          <p className="font-display text-base font-bold text-foreground">
            No one is on top yet
          </p>
          <p className="max-w-sm text-sm text-muted-foreground">
            {period === "weekly"
              ? "Nothing has settled since Monday. Play your next match and be the first to go up — or check All-time for the full standings."
              : section.emptyAllTime}
          </p>
        </div>
      ) : (
        <div key={`${section.id}-${period}`} className="leaderboard-board-enter space-y-6">
          <Podium
            players={rows.slice(0, 3)}
            unit={section.unit}
            unitSingular={section.unitSingular}
          />
          <LeaderboardList
            key={`${section.id}-${period}-list`}
            players={rows}
            unit={section.unit}
            unitSingular={section.unitSingular}
            sectionLabel={section.label}
          />
        </div>
      )}
    </div>
  );
}

export function LeaderboardBoardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading leaderboard">
      <div className="flex items-center justify-between gap-3">
        <div className="h-4 w-44 animate-pulse rounded bg-secondary/70 sm:w-72" />
        <div className="h-11 w-40 animate-pulse rounded-lg bg-secondary/70" />
      </div>
      <div className="grid grid-cols-3 items-end gap-2 px-1 sm:gap-4">
        {["h-[60px] sm:h-[76px]", "h-[92px] sm:h-[118px]", "h-[46px] sm:h-[60px]"].map((bar, i) => (
          <div key={i} className="flex flex-col items-center gap-2">
            <div
              className={cn(
                "animate-pulse rounded-full bg-secondary/70",
                i === 1 ? "h-14 w-14 sm:h-20 sm:w-20" : "h-11 w-11 sm:h-14 sm:w-14",
              )}
            />
            <div className="h-3.5 w-2/3 animate-pulse rounded bg-secondary/70" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-secondary/70" />
            <div
              className={cn("w-full max-w-[132px] animate-pulse rounded-t-xl bg-secondary/70", bar)}
            />
          </div>
        ))}
      </div>
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="glass-panel flex min-h-16 items-center gap-3 rounded-xl px-3 py-2.5"
          >
            <div className="h-8 w-8 shrink-0 animate-pulse rounded-full bg-secondary/70" />
            <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-secondary/70" />
            <div className="h-4 flex-1 animate-pulse rounded bg-secondary/70" />
            <div className="h-5 w-12 animate-pulse rounded bg-secondary/70" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function LeaderboardErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      className="glass-panel flex flex-col items-center gap-3 rounded-xl p-6 text-center"
      role="alert"
    >
      <p className="font-display text-base font-bold text-foreground">
        Couldn’t load the leaderboard right now
      </p>
      <p className="max-w-sm text-sm text-muted-foreground">
        Something went wrong on our end. Tap retry — your standings are safe.
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-black bg-primary px-4 font-display text-xs font-bold uppercase tracking-wider text-primary-foreground shadow-[var(--shadow-button)] transition-transform duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        Retry
      </button>
    </div>
  );
}
