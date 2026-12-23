import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { reviewTaskSubmission } from "@/lib/admin.functions";
import { AdminPage, type AdminOverview } from "@/components/admin/AdminShell";
import { TaskManager } from "@/components/admin/TaskManager";
import { Empty, ProofPreview, Row } from "@/components/admin/admin-ui";
import { formatDateTime } from "@/lib/format";

export const Route = createFileRoute("/admin/tasks")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Tasks — Admin — Esports Royale" }, { name: "robots", content: "noindex" }],
  }),
  component: TasksPage,
});

function TasksContent({ d, refresh }: { d: AdminOverview; refresh: () => void }) {
  const usernameOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of d.profiles) map.set(p.id, p.username);
    return map;
  }, [d.profiles]);

  return (
    <div className="space-y-4">
      <TaskManager tasks={d.tasks} onDone={refresh} />
      <section className="space-y-2">
        <h3 className="font-display text-sm font-bold">Submissions</h3>
        {d.submissions.length === 0 && <Empty text="No submissions yet." />}
        {d.submissions.map((s) => (
          <div key={s.id} className="space-y-1">
            <Row
              title={`${usernameOf.get(s.user_id) ?? "User"} · ${
                d.tasks.find((t) => t.id === s.task_id)?.title ?? "Task"
              }`}
              subtitle={`${s.proof ?? "No note"} · ${formatDateTime(s.created_at)}`}
              status={s.status}
              onApprove={async () => {
                const r = await reviewTaskSubmission({ data: { id: s.id, approve: true } });
                if (r.ok) toast.success("Approved");
                else toast.error(r.error);
                refresh();
              }}
              onReject={async () => {
                const r = await reviewTaskSubmission({ data: { id: s.id, approve: false } });
                if (r.ok) toast.success("Rejected");
                else toast.error(r.error);
                refresh();
              }}
            />
            {s.proof_image_path && <ProofPreview path={s.proof_image_path} />}
          </div>
        ))}
      </section>
    </div>
  );
}

function TasksPage() {
  return (
    <AdminPage title="Tasks" description="Create tasks and review player submissions.">
      {(d, refresh) => <TasksContent d={d} refresh={refresh} />}
    </AdminPage>
  );
}
