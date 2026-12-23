import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "@/components/admin/AdminShell";
import { TournamentResultsManager } from "@/components/admin/TournamentResultsManager";

export const Route = createFileRoute("/admin/results")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Results — Admin — Esports Royale" }, { name: "robots", content: "noindex" }],
  }),
  component: ResultsPage,
});

function ResultsPage() {
  return (
    <AdminPage title="Results" description="Publish tournament results and winners.">
      {(d, refresh) => <TournamentResultsManager tournaments={d.tournaments} onDone={refresh} />}
    </AdminPage>
  );
}
