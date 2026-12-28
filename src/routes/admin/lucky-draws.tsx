import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "@/components/admin/AdminShell";
import { LuckyDrawManager } from "@/components/admin/LuckyDrawManager";

export const Route = createFileRoute("/admin/lucky-draws")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Lucky Draws — Admin — Esports Royale" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: LuckyDrawsPage,
});

function LuckyDrawsPage() {
  return (
    <AdminPage
      title="Lucky Draws"
      description="Create draws, add prizes, close entries and publish results with a video and winner list."
    >
      {(_d, refresh) => <LuckyDrawManager onDone={refresh} />}
    </AdminPage>
  );
}
