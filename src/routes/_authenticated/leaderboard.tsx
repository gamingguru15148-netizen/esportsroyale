import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAvatarUrl } from "@/hooks/useAuth";
import { getLeaderboard, type LeaderRow } from "@/lib/leaderboard.functions";
import { Crown } from "lucide-react";

export const Route = createFileRoute("/_authenticated/leaderboard")({
  head: () => ({
    meta: [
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
        <h1 className="font-display text-2xl font-black tracking-wide">Leaderboard</h1>
        <p className="text-sm text-muted-foreground">
          Ranked from every recorded match result and rewarded referral.
        </p>
      </div>

      <p className="glass-panel rounded-xl border border-primary/30 px-4 py-3 text-center text-sm font-semibold text-primary">
        Leaderboard rewards are coming soon.
      </p>

      <Tabs defaultValue="players">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="players">Top players</TabsTrigger>
          <TabsTrigger value="referrers">Top referrers</TabsTrigger>
        </TabsList>
        <TabsContent value="players" className="mt-4">
          <Board rows={board.data?.players ?? []} unit="coins won" loading={board.isLoading} />
        </TabsContent>
        <TabsContent value="referrers" className="mt-4">
          <Board rows={board.data?.referrers ?? []} unit="referrals" loading={board.isLoading} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Board({ rows, unit, loading }: { rows: LeaderRow[]; unit: string; loading: boolean }) {
  if (loading) return <p className="text-sm text-muted-foreground">Loading ranks…</p>;
  if (rows.length === 0)
    return (
      <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
        No ranked players yet — results appear once matches are settled.
      </p>
    );

  return (
    <ol className="space-y-2">
      {rows.map((row, i) => (
        <li key={row.userId} className="glass-panel flex items-center gap-3 rounded-xl p-3">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold ${
              i === 0
                ? "bg-gradient-to-br from-primary to-accent text-primary-foreground"
                : "bg-secondary text-muted-foreground"
            }`}
          >
            {i < 3 ? <Crown className="h-4 w-4" /> : i + 1}
          </span>
          <PlayerAvatar path={row.avatar_url} username={row.username} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{row.username}</p>
            <p className="text-xs text-muted-foreground">
              {row.value.toLocaleString("en-IN")} {unit}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function PlayerAvatar({ path, username }: { path: string | null; username: string }) {
  const { data: url } = useAvatarUrl(path);
  return (
    <Avatar className="h-10 w-10 shrink-0 border border-primary/30">
      {url && <AvatarImage src={url} alt={`${username} profile picture`} />}
      <AvatarFallback className="bg-secondary text-xs font-bold">
        {username.slice(0, 2).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}
