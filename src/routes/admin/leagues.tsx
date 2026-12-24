import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "@/components/admin/AdminShell";
import { LeagueManager } from "@/components/admin/LeagueManager";

export const Route = createFileRoute("/admin/leagues")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Leagues — Admin — Esports Royale" }, { name: "robots", content: "noindex" }],
  }),
  component: LeaguesPage,
});

function LeaguesPage() {
  return (
    <AdminPage
      title="League Management"
      description="Create leagues, set their details and arrange the tournaments inside each one."
    >
      {(d, refresh) => (
        <LeagueManager
          leagues={d.leagues}
          leagueTournaments={d.league_tournaments}
          tournaments={d.tournaments}
          leaguesReady={d.leaguesReady}
          onDone={refresh}
        />
      )}
    </AdminPage>
  );
}
