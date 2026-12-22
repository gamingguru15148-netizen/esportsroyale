import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getLeaderboard, type LeaderRow } from "@/lib/leaderboard.functions";
import { Crown } from "lucide-react";
import { CoinAmount } from "@/components/CoinIcon";
import { PlayerAvatar } from "@/components/PlayerAvatar";

export const Route = createFileRoute("/_authenticated/leaderboard")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Leaderboard — Esports Royale" },
      { name: "description", content: "See the top players and top referrers of the season." },
      { property: "og:title", content: "Leaderboard — Esports Royale" },
      { property: "og:description", content: "Top players and top referrers of the season." },
    ],
  }),
  component: LeaderboardPage,
});

function LeaderboardPage() {
  const board = useQuery({ queryKey: ["leaderboard"], queryFn: () => getLeaderboard() });

  return (
    <div className="space-y-5">
      <div>
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
          Season Standings
        </p>
        <h1 className="mt-1 font-display text-2xl font-black tracking-wide">Leaderboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ranked from every settled match result and rewarded referral.
        </p>
      </div>

      <p className="glass-panel rounded-xl px-4 py-3 text-center font-display text-sm font-bold tracking-wide text-primary">
        Leaderboard rewards are incoming.
      </p>

      <Tabs defaultValue="players">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="players">Top Players</TabsTrigger>
          <TabsTrigger value="referrers">Top Referrers</TabsTrigger>
        </TabsList>
        <TabsContent value="players" className="mt-4">
          <Board
            rows={board.data?.players ?? []}
            unit="points"
            showStats
            loading={board.isLoading}
            error={board.isError}
            onRetry={() => void board.refetch()}
          />
        </TabsContent>
        <TabsContent value="referrers" className="mt-4">
          <Board
            rows={board.data?.referrers ?? []}
            unit="referrals"
            loading={board.isLoading}
            error={board.isError}
            onRetry={() => void board.refetch()}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Board({
  rows,
  unit,
  coins = false,
  showStats = false,
  loading,
  error,
  onRetry,
}: {
  rows: LeaderRow[];
  unit: string;
  coins?: boolean;
  showStats?: boolean;
  loading: boolean;
  error?: boolean;
  onRetry?: () => void;
}) {
  if (error)
    return (
      <div className="glass-panel space-y-2 rounded-xl p-4 text-sm" role="alert">
        <p className="text-destructive">Could not load the leaderboard.</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="rounded-md border border-input px-3 py-1.5 text-xs font-semibold"
          >
            Try again
          </button>
        )}
      </div>
    );
  if (loading)
    return (
      <div className="space-y-2" aria-busy="true" aria-label="Loading ranks">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="glass-panel flex animate-pulse items-center gap-3 rounded-xl p-3">
            <div className="h-9 w-9 shrink-0 rounded-full bg-white/10" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-32 rounded bg-white/10" />
              <div className="h-2.5 w-20 rounded bg-white/10" />
            </div>
          </div>
        ))}
      </div>
    );
  if (rows.length === 0)
    return (
      <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
        No ranked players yet — standings appear once matches are settled.
      </p>
    );

  return (
    <ol className="space-y-2">
      {rows.map((row, i) => (
        <li key={row.userId} className="glass-panel flex items-center gap-3 rounded-xl p-3">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-black font-display text-sm font-bold tabular-nums shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 ${
              i === 0
                ? "bg-primary text-primary-foreground"
                : i < 3
                  ? "bg-surface text-primary"
                  : "bg-secondary text-muted-foreground"
            }`}
          >
            {i < 3 ? <Crown className="h-4 w-4" /> : i + 1}
          </span>

          <PlayerAvatar
            avatarUrl={row.avatarUrl}
            name={row.username}
            className="h-9 w-9"
            fallbackClassName="text-xs"
          />

          <div className="min-w-0 flex-1">
            <p className="truncate font-display font-bold">{row.username}</p>
            <p className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
              {coins ? (
                <CoinAmount value={row.value} iconClassName="h-3.5 w-3.5" />
              ) : (
                row.value.toLocaleString("en-IN")
              )}{" "}
              {unit}
            </p>
            {showStats && (
              <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                {row.totalWins} wins · {row.totalKills} kills · {row.totalBooyahs} booyahs
              </p>
            )}
            {row.reward > 0 && (
              <p className="mt-0.5 flex items-center gap-1 text-[11px] text-primary">
                Rank reward <CoinAmount value={row.reward} iconClassName="h-3 w-3" />
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
