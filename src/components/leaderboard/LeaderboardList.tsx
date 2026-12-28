import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import type { LeaderboardPlayer } from "@/lib/leaderboard.functions";
import { LEADERBOARD_PAGE_SIZE, MAX_RANKED_PLAYERS, PODIUM_SIZE } from "@/lib/leaderboard-ranking";
import { cn } from "@/lib/utils";

const MAX_ROW_DELAY_MS = 260;

function RevealRow({
  children,
  index,
  className,
}: {
  children: ReactNode;
  index: number;
  className?: string;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const [shown, setShown] = useState(false);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const rect = node.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -4% 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const delay = Math.min((index % LEADERBOARD_PAGE_SIZE) * 24, MAX_ROW_DELAY_MS);

  return (
    <li
      ref={ref}
      className={cn("reveal-row", shown && "is-visible", className)}
      style={{ "--reveal-delay": `${delay}ms` } as CSSProperties}
    >
      {children}
    </li>
  );
}

export function LeaderboardList({
  players,
  unit,
  unitSingular,
  sectionLabel,
}: {
  players: LeaderboardPlayer[];
  unit: string;
  unitSingular: string;
  sectionLabel: string;
}) {
  const startRank = PODIUM_SIZE + 1;
  const ranked = players.slice(PODIUM_SIZE, MAX_RANKED_PLAYERS);
  const [visibleCount, setVisibleCount] = useState(LEADERBOARD_PAGE_SIZE);
  const visible = ranked.slice(0, visibleCount);
  const remaining = ranked.length - visible.length;
  const nextCount = Math.min(LEADERBOARD_PAGE_SIZE, remaining);
  const listId = `leaderboard-list-${sectionLabel.replace(/\s+/g, "-").toLowerCase()}`;

  if (ranked.length === 0) {
    return (
      <p className="glass-panel rounded-xl px-4 py-5 text-center text-sm text-muted-foreground">
        Only the podium is filled so far. More players appear as results are settled.
      </p>
    );
  }

  return (
    <section
      aria-label={`${sectionLabel} ranks ${startRank} to ${MAX_RANKED_PLAYERS}`}
      className="space-y-3"
    >
      <div className="glass-panel flex items-baseline justify-between gap-3 rounded-lg px-3 py-2">
        <h2 className="font-display text-xs font-bold uppercase tracking-[0.2em] text-foreground">
          Ranks {startRank}–{MAX_RANKED_PLAYERS}
        </h2>
        <p className="text-xs font-semibold tabular-nums text-muted-foreground" aria-live="polite">
          Showing {visible.length} of {ranked.length}
        </p>
      </div>

      <ol id={listId} className="space-y-2">
        {visible.map((player, index) => {
          const rank = startRank + index;
          return (
            <RevealRow key={player.userId} index={index}>
              <div className="glass-panel flex min-h-16 items-center gap-3 rounded-xl px-3 py-2.5 transition-colors duration-150">
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-black bg-secondary font-display text-xs font-black tabular-nums text-primary shadow-[var(--shadow-button)]"
                >
                  {rank}
                </span>
                <PlayerAvatar
                  avatarUrl={player.avatarUrl}
                  name={player.username}
                  ringColor={player.ringColor}
                  className="h-10 w-10 ring-2"
                  fallbackClassName="text-sm"
                />
                <p
                  aria-hidden="true"
                  className="min-w-0 flex-1 truncate font-display text-sm font-bold text-foreground sm:text-base"
                >
                  {player.username}
                </p>
                <p
                  aria-hidden="true"
                  className="flex shrink-0 flex-col items-end leading-none tabular-nums"
                >
                  <span className="font-display text-base font-black text-primary sm:text-lg">
                    {player.score.toLocaleString("en-IN")}
                  </span>
                  <span className="mt-0.5 text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
                    {player.score === 1 ? unitSingular : unit}
                  </span>
                </p>
              </div>
            </RevealRow>
          );
        })}
      </ol>

      {remaining > 0 ? (
        <button
          type="button"
          onClick={() => setVisibleCount((count) => count + LEADERBOARD_PAGE_SIZE)}
          aria-controls={listId}
          className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-black bg-secondary px-4 font-display text-sm font-bold uppercase tracking-wider text-foreground shadow-[var(--shadow-button)] transition-[transform,background-color] duration-150 hover:bg-surface active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Load {nextCount} more
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : (
        <p className="glass-panel rounded-xl px-4 py-2.5 text-center text-xs font-semibold text-foreground">
          You’ve reached the end of the top {MAX_RANKED_PLAYERS}.
        </p>
      )}
    </section>
  );
}
