import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "@/components/admin/AdminShell";
import { TournamentManager } from "@/components/admin/TournamentManager";

export const Route = createFileRoute("/admin/tournaments")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Tournaments — Admin — Esports Royale" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TournamentsPage,
});

function TournamentsPage() {
  return (
    <AdminPage title="Tournaments" description="Create, edit and delete tournaments.">
      {(d, refresh) => <TournamentManager tournaments={d.tournaments} onDone={refresh} />}
    </AdminPage>
  );
}
