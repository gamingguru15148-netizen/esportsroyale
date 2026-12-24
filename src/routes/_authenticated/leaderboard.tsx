import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { LeaderboardShell } from "@/components/leaderboard/LeaderboardShell";
import { getLeaderboard } from "@/lib/leaderboard.functions";

export const Route = createFileRoute("/_authenticated/leaderboard")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Leaderboard — Esports Royale" },
      {
        name: "description",
        content: "Top kills, top Booyah wins and top referrers — weekly and all-time standings.",
      },
      { property: "og:title", content: "Leaderboard — Esports Royale" },
      {
        property: "og:description",
        content: "Top kills, top Booyah wins and top referrers — weekly and all-time standings.",
      },
    ],
  }),
  component: LeaderboardPage,
});

function LeaderboardPage() {
  const board = useQuery({
    queryKey: ["leaderboard"],
    queryFn: () => getLeaderboard(),
    staleTime: 60_000,
  });

  return (
    <LeaderboardShell
      data={board.data}
      loading={board.isLoading}
      error={board.isError}
      onRetry={() => void board.refetch()}
    />
  );
}
