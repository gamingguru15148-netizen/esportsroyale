import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/useAuth";
import { submitTask } from "@/lib/app.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CoinAmount } from "@/components/CoinIcon";
import { formatDateTime } from "@/lib/format";
import { ExternalLink } from "lucide-react";

export const Route = createFileRoute("/_authenticated/tasks")({
  head: () => ({
    meta: [
      { title: "Tasks — Esports Royale" },
      { name: "description", content: "Complete simple tasks and earn coins once an admin approves your proof." },
      { property: "og:title", content: "Tasks — Esports Royale" },
      { property: "og:description", content: "Complete tasks, earn coins." },
    ],
  }),
  component: TasksPage,
});

function TasksPage() {
  const { userId } = useSession();
  const queryClient = useQueryClient();
  const [proofs, setProofs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const tasks = useQuery({
    queryKey: ["tasks"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tasks")
        .select("*")
        .eq("active", true)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const submissions = useQuery({
    queryKey: ["task_submissions", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("task_submissions")
        .select("*, tasks(title, reward_coins)")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const submittedIds = new Map(
    (submissions.data ?? []).map((s) => [s.task_id, s.status as string]),
  );

  async function onSubmit(taskId: string) {
    const proof = (proofs[taskId] ?? "").trim();
    if (proof.length < 3) {
      toast.error("Add proof of completion.");
      return;
    }
    setBusy(taskId);
    try {
      const res = await submitTask({ data: { taskId, proof } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Submitted for review.");
      queryClient.invalidateQueries();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-black tracking-wide">Tasks</h1>
        <p className="text-sm text-muted-foreground">Finish a task, submit proof, get coins on approval.</p>
      </div>

      {tasks.data?.length === 0 && (
        <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
          No active tasks right now.
        </p>
      )}

      {tasks.data?.map((task) => {
        const status = submittedIds.get(task.id);
        return (
          <article key={task.id} className="glass-panel rounded-xl p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold">{task.title}</h2>
                {task.description && (
                  <p className="mt-1 text-sm text-muted-foreground">{task.description}</p>
                )}
                {task.link && (
                  <a
                    href={task.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    Open task <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <CoinAmount value={task.reward_coins} className="text-accent" />
            </div>

            {status ? (
              <p className="mt-3 rounded-md bg-secondary px-3 py-2 text-xs capitalize text-muted-foreground">
                Submission {status}
              </p>
            ) : (
              <div className="mt-3 flex gap-2">
                <Input
                  placeholder="Proof (screenshot link, username, etc.)"
                  value={proofs[task.id] ?? ""}
                  onChange={(e) => setProofs((p) => ({ ...p, [task.id]: e.target.value }))}
                />
                <Button variant="glow" disabled={busy === task.id} onClick={() => onSubmit(task.id)}>
                  {busy === task.id ? "…" : "Submit"}
                </Button>
              </div>
            )}
          </article>
        );
      })}

      <section className="space-y-2 pt-2">
        <h2 className="font-display text-sm font-bold tracking-wide">Your submissions</h2>
        {submissions.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">Nothing submitted yet.</p>
        )}
        {submissions.data?.map((s) => {
          const t = s.tasks as unknown as { title: string; reward_coins: number } | null;
          return (
            <div key={s.id} className="glass-panel flex items-center justify-between rounded-xl p-3">
              <div>
                <p className="text-sm font-semibold">{t?.title ?? "Task"}</p>
                <p className="text-xs text-muted-foreground">{formatDateTime(s.created_at)}</p>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ${
                  s.status === "approved"
                    ? "bg-primary/15 text-primary"
                    : s.status === "rejected"
                      ? "bg-destructive/15 text-destructive"
                      : "bg-secondary text-muted-foreground"
                }`}
              >
                {s.status}
              </span>
            </div>
          );
        })}
      </section>
    </div>
  );
}
