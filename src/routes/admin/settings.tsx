import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "@/components/admin/AdminShell";
import { SettingsManager } from "@/components/admin/SettingsManager";

export const Route = createFileRoute("/admin/settings")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Settings — Admin — Esports Royale" }, { name: "robots", content: "noindex" }],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  return (
    <AdminPage
      title="Settings"
      description="Payments, support, terms and leaderboard rewards. Top-up offers live in Deposits."
    >
      {(d, refresh) => (
        <div className="space-y-4">
          <SettingsManager settings={d.settings} rewards={d.rewards} onDone={refresh} />
        </div>
      )}
    </AdminPage>
  );
}
