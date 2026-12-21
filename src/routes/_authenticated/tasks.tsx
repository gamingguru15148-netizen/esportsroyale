import { useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession, useProfile, useAssetUrl, useTaskProofUrl } from "@/hooks/useAuth";
import { submitTask } from "@/lib/app.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CoinAmount } from "@/components/CoinIcon";
import { formatDateTime } from "@/lib/format";
import { ExternalLink, ImagePlus, X } from "lucide-react";

export const Route = createFileRoute("/_authenticated/tasks")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Tasks — Esports Royale" },
      { name: "description", content: "Complete simple tasks and earn Royal Coins once an admin approves your proof." },
      { property: "og:title", content: "Tasks — Esports Royale" },
      { property: "og:description", content: "Complete tasks, earn Royal Coins." },
    ],
  }),
  component: TasksPage,
});

function ExampleSubmission({ path }: { path: string }) {
  const { data: url } = useAssetUrl(path);
  const [open, setOpen] = useState(false);
  if (!url) return null;
  return (
    <div className="mt-3">
      <p className="text-xs font-semibold text-muted-foreground">Example submission</p>
      <button type="button" onClick={() => setOpen((v) => !v)} className="mt-1 block">
        <img
          src={url}
          alt="Example of an accepted task submission"
          loading="lazy"
          className={`rounded-lg border border-primary/30 object-cover ${open ? "max-h-[70vh] w-full object-contain" : "h-24 w-24"}`}
        />
      </button>
      <p className="mt-1 text-[11px] text-muted-foreground">Tap the image to {open ? "shrink" : "enlarge"}.</p>
    </div>
  );
}

function ProofThumb({ path }: { path: string }) {
  const { data: url } = useTaskProofUrl(path);
  if (!url) return null;
  return <img src={url} alt="Your submitted screenshot" className="h-10 w-10 rounded-md object-cover" />;
}

function TasksPage() {
  const { userId } = useSession();
  const { data: profile } = useProfile();
  const queryClient = useQueryClient();
  const [proofs, setProofs] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, File>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});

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
    const file = files[taskId];
    if (!file && proof.length < 3) {
      toast.error("Attach a screenshot or write your proof.");
      return;
    }
    setBusy(taskId);
    try {
      let proofImagePath: string | null = null;
      if (file && userId) {
        if (file.size > 5 * 1024 * 1024) {
          toast.error("Screenshot must be under 5MB.");
          return;
        }
        const ext = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
        const path = `${userId}/${taskId}-${Date.now()}.${ext}`;
        const { error } = await supabase.storage.from("task-proofs").upload(path, file);
        if (error) {
          toast.error("Could not upload screenshot.");
          return;
        }
        proofImagePath = path;
      }

      const res = await submitTask({ data: { taskId, proof: proof || null, proofImagePath } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Submitted for review.");
      setFiles((f) => {
        const next = { ...f };
        delete next[taskId];
        return next;
      });
      setProofs((p) => ({ ...p, [taskId]: "" }));
      queryClient.invalidateQueries();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-black tracking-wide">Tasks</h1>
        <p className="text-sm text-muted-foreground">Finish a task, submit proof, get Royal Coins on approval.</p>
      </div>

      {tasks.data?.length === 0 && (
        <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
          No active tasks right now.
        </p>
      )}

      {tasks.data?.map((task) => {
        const status = submittedIds.get(task.id);
        const steps = (task.steps ?? "")
          .split("\n")
          .map((s) => s.replace(/^\s*\d+[.)]\s*/, "").trim())
          .filter(Boolean);
        const file = files[task.id];
        return (
          <article key={task.id} className="glass-panel rounded-xl p-4">
            <div>
              <h2 className="font-display text-base font-bold">{task.title}</h2>
              <div className="mt-1 flex items-center gap-1.5 text-sm">
                <span className="text-muted-foreground">Reward:</span>
                <CoinAmount value={task.reward_coins} className="text-accent" />
              </div>
            </div>


            {steps.length > 0 ? (
              <ol className="mt-2 space-y-1.5">
                {steps.map((step, i) => (
                  <li key={i} className="flex gap-2 text-sm text-muted-foreground">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            ) : (
              task.description && (
                <p className="mt-2 text-sm text-muted-foreground">{task.description}</p>
              )
            )}

            {task.link && (
              <Button variant="glow" className="mt-3 w-full" asChild>
                <a href={task.link} target="_blank" rel="noopener noreferrer">
                  Start Task <ExternalLink className="ml-1 h-4 w-4" />
                </a>
              </Button>
            )}

            {task.example_image_path && <ExampleSubmission path={task.example_image_path} />}

            {status ? (
              <p className="mt-3 rounded-md bg-secondary px-3 py-2 text-xs capitalize text-muted-foreground">
                Submission {status}
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                <input
                  ref={(el) => {
                    inputs.current[task.id] = el;
                  }}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setFiles((prev) => ({ ...prev, [task.id]: f }));
                  }}
                />
                {file ? (
                  <div className="flex items-center gap-2 rounded-lg border border-primary/30 bg-secondary/40 p-2">
                    <img
                      src={URL.createObjectURL(file)}
                      alt="Selected screenshot preview"
                      className="h-12 w-12 rounded-md object-cover"
                    />
                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{file.name}</span>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Remove screenshot"
                      onClick={() =>
                        setFiles((prev) => {
                          const next = { ...prev };
                          delete next[task.id];
                          return next;
                        })
                      }
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    className="w-full border-primary/40 text-primary"
                    onClick={() => inputs.current[task.id]?.click()}
                  >
                    <ImagePlus className="mr-1 h-4 w-4" /> Upload screenshot
                  </Button>
                )}
                <div className="flex gap-2">
                  <Input
                    placeholder="Proof note (username, ID…) — optional with screenshot"
                    value={proofs[task.id] ?? ""}
                    onChange={(e) => setProofs((p) => ({ ...p, [task.id]: e.target.value }))}
                  />
                  <Button variant="glow" disabled={busy === task.id} onClick={() => onSubmit(task.id)}>
                    {busy === task.id ? "…" : "Submit"}
                  </Button>
                </div>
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
            <div key={s.id} className="glass-panel flex items-center justify-between gap-3 rounded-xl p-3">
              <div className="flex min-w-0 items-center gap-2">
                {s.proof_image_path && <ProofThumb path={s.proof_image_path} />}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{t?.title ?? "Task"}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(s.created_at)}</p>
                </div>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ${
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
