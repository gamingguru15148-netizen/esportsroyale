import type { CSSProperties } from "react";
import { Crown } from "lucide-react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import type { LeaderboardPlayer } from "@/lib/leaderboard.functions";
import { PODIUM_SIZE } from "@/lib/leaderboard-ranking";
import { cn } from "@/lib/utils";

const SLOTS = [
  {
    rank: 2,
    barClass: "h-[60px] sm:h-[76px]",
    fillClass: "podium-fill-silver",
    avatarClass: "h-11 w-11 sm:h-14 sm:w-14 ring-2 ring-[var(--podium-silver-ring)]",
    delay: "0ms",
  },
  {
    rank: 1,
    barClass: "h-[92px] sm:h-[118px]",
    fillClass: "podium-fill-gold",
    avatarClass: "h-14 w-14 sm:h-20 sm:w-20 ring-2 ring-primary",
    delay: "120ms",
  },
  {
    rank: 3,
    barClass: "h-[46px] sm:h-[60px]",
    fillClass: "podium-fill-bronze",
    avatarClass: "h-11 w-11 sm:h-14 sm:w-14 ring-2 ring-[var(--podium-bronze-ring)]",
    delay: "240ms",
  },
] as const;

export function Podium({
  players,
  unit,
  unitSingular,
}: {
  players: LeaderboardPlayer[];
  unit: string;
  unitSingular: string;
}) {
  const top = players.slice(0, PODIUM_SIZE);
  if (top.length === 0) return null;

  return (
    <section aria-label="Top three podium" className="podium-stage">
      <ol className="grid grid-cols-3 items-end gap-2 sm:gap-4">
        {SLOTS.map((slot) => {
          const player = top[slot.rank - 1];
          if (!player) return <li key={slot.rank} aria-hidden="true" />;
          const scoreLabel = `${player.score.toLocaleString("en-IN")} ${
            player.score === 1 ? unitSingular : unit
          }`;
          return (
            <li
              key={slot.rank}
              aria-label={`Rank ${slot.rank}: ${player.username}, ${scoreLabel}`}
              className="flex min-w-0 flex-col items-center"
              style={{ "--rise-delay": slot.delay } as CSSProperties}
            >
              <div className="podium-player flex w-full min-w-0 flex-col items-center gap-1 pb-2">
                <span className="flex h-6 items-end justify-center" aria-hidden="true">
                  {slot.rank === 1 ? (
                    <Crown className="h-6 w-6 fill-primary text-primary drop-shadow-[0_2px_4px_rgba(0,0,0,0.55)]" />
                  ) : null}
                </span>
                <PlayerAvatar
                  avatarUrl={player.avatarUrl}
                  name={player.username}
                  ringColor={player.ringColor}
                  className={cn(slot.avatarClass, "ring-2")}
                  fallbackClassName="text-sm sm:text-lg"
                />
                <div className="glass-panel mt-1 flex w-full max-w-[150px] flex-col items-center rounded-lg px-2 py-1">
                  <p
                    aria-hidden="true"
                    className="w-full truncate text-center font-display text-xs font-bold text-foreground sm:text-sm"
                  >
                    {player.username}
                  </p>
                  <p
                    aria-hidden="true"
                    className={cn(
                      "flex items-baseline justify-center gap-1 font-display font-black tabular-nums",
                      slot.rank === 1
                        ? "text-base text-primary sm:text-xl"
                        : "text-sm text-foreground sm:text-base",
                    )}
                  >
                    {player.score.toLocaleString("en-IN")}
                    <span className="text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
                      {player.score === 1 ? unitSingular : unit}
                    </span>
                  </p>
                </div>
              </div>

              <div
                aria-hidden="true"
                className={cn(
                  "podium-bar flex w-full max-w-[132px] items-start justify-center rounded-t-xl border border-black pt-1.5 shadow-[var(--shadow-card)]",
                  slot.barClass,
                )}
              >
                <span className={cn("podium-bar-fill", slot.fillClass)} />
                <span className="podium-bar-rank relative z-10 font-display text-2xl font-black leading-none tabular-nums text-primary-foreground sm:text-3xl">
                  {slot.rank}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      <div
        aria-hidden="true"
        className="mx-auto mt-0 h-1.5 w-full rounded-b-xl rounded-t-sm border border-black bg-secondary shadow-[var(--shadow-button)]"
      />
    </section>
  );
}
