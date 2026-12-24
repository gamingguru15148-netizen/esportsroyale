import { createFileRoute, redirect } from "@tanstack/react-router";
import { LeaderboardShell } from "@/components/leaderboard/LeaderboardShell";
import { LEADERBOARD_PREVIEW_DATA } from "@/lib/leaderboard-fixtures";

export const Route = createFileRoute("/leaderboard-preview")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw redirect({ to: "/auth" });
  },
  head: () => ({
    meta: [{ title: "Leaderboard Preview — Esports Royale" }],
  }),
  component: LeaderboardPreviewPage,
});

function LeaderboardPreviewPage() {
  return (
    <div className="relative min-h-screen bg-background px-4 py-6">
      <div className="pointer-events-none fixed inset-0 bg-royale" />
      <div className="relative">
        <LeaderboardShell
          data={LEADERBOARD_PREVIEW_DATA}
          loading={false}
          error={false}
          onRetry={() => {}}
          previewNote="Local preview with sample players. Sign in to see live standings."
        />
      </div>
    </div>
  );
}
