import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AdminPage } from "@/components/admin/AdminShell";
import { ChallengesModeration } from "@/components/admin/ChallengesModeration";

export const Route = createFileRoute("/admin/challenges")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Challenges — Admin — Esports Royale" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ChallengesPage,
});

function ChallengesPage() {
  const queryClient = useQueryClient();
  return (
    <AdminPage
      title="Challenges"
      description="Moderate challenges and send room details to joined players."
    >
      {() => <ChallengesModeration onChanged={() => void queryClient.invalidateQueries()} />}
    </AdminPage>
  );
}
