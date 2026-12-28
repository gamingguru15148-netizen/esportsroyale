import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "@/components/admin/AdminShell";
import { SettingsManager } from "@/components/admin/SettingsManager";
import { TopupOffersManager } from "@/components/admin/TopupOffersManager";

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
      description="Payments, support, terms, top-up offers and leaderboard rewards."
    >
      {(d, refresh) => (
        <div className="space-y-4">
          <SettingsManager settings={d.settings} rewards={d.rewards} onDone={refresh} />
          <TopupOffersManager
            offers={d.topup_offers ?? []}
            ready={d.topupOffersReady !== false}
            onDone={refresh}
          />
        </div>
      )}
    </AdminPage>
  );
}
