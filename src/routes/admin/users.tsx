import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "@/components/admin/AdminShell";
import { UserRow } from "@/components/admin/UserRow";
import { Empty } from "@/components/admin/admin-ui";

export const Route = createFileRoute("/admin/users")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Users — Admin — Esports Royale" }, { name: "robots", content: "noindex" }],
  }),
  component: UsersPage,
});

function UsersPage() {
  return (
    <AdminPage title="Users" description="Adjust Royal Coins and ban or unban players.">
      {(d, refresh) =>
        d.profiles.length === 0 ? (
          <Empty text="No users yet." />
        ) : (
          <div className="space-y-2">
            {d.profiles.map((p) => (
              <UserRow key={p.id} profile={p} onDone={refresh} />
            ))}
          </div>
        )
      }
    </AdminPage>
  );
}
