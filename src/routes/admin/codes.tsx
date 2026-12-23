import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "@/components/admin/AdminShell";
import { CodeManager } from "@/components/admin/CodeManager";

export const Route = createFileRoute("/admin/codes")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Codes — Admin — Esports Royale" }, { name: "robots", content: "noindex" }],
  }),
  component: CodesPage,
});

function CodesPage() {
  return (
    <AdminPage title="Codes" description="Create and manage redeem codes.">
      {(d, refresh) => <CodeManager codes={d.codes} claims={d.claims} onDone={refresh} />}
    </AdminPage>
  );
}
