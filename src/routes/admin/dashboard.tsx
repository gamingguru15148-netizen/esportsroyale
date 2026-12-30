import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "@/components/admin/AdminShell";
import { AdminSectionGroups } from "@/components/admin/AdminSectionGroups";
import type { AdminBadgeKey } from "@/components/admin/admin-sections";
import { KPI } from "@/components/admin/admin-ui";

export const Route = createFileRoute("/admin/dashboard")({
  ssr: false,
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Admin Dashboard — Esports Royale" },
      {
        name: "description",
        content: "Manage tournaments, banners, tasks, deposits, withdrawals, users and settings.",
      },
      { property: "og:title", content: "Admin Dashboard — Esports Royale" },
      { property: "og:description", content: "Esports Royale administration." },
      { property: "robots", content: "noindex" },
    ],
  }),
  component: AdminDashboard,
});

function AdminDashboard() {
  return (
    <AdminPage
      title="Overview"
      description="Pick a group to manage play content, wallet requests or player accounts."
      backFallback="/play"
    >
      {(d) => {
        const pendingDeposits = d.deposits.filter((x) => x.status === "pending").length;
        const pendingPayouts = d.withdrawals.filter((x) => x.status === "pending").length;
        const pendingTasks = d.submissions.filter((x) => x.status === "pending").length;
        const badgeFor = (key?: AdminBadgeKey) => {
          if (key === "deposits")
            return pendingDeposits > 0 ? `${pendingDeposits} pending` : undefined;
          if (key === "withdrawals")
            return pendingPayouts > 0 ? `${pendingPayouts} pending` : undefined;
          if (key === "tasks") return pendingTasks > 0 ? `${pendingTasks} pending` : undefined;
          return undefined;
        };

        return (
          <>
            <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <KPI label="Users" value={d.profiles.length} />
              <KPI label="Pending deposits" value={pendingDeposits} />
              <KPI label="Pending payouts" value={pendingPayouts} />
              <KPI label="Tournaments" value={d.tournaments.length} />
              <KPI
                label="Tasks approved"
                value={d.submissions.filter((x) => x.status === "approved").length}
              />
            </div>

            <AdminSectionGroups badgeFor={badgeFor} />
          </>
        );
      }}
    </AdminPage>
  );
}
