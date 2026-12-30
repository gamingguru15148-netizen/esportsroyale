import { useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession, useProfile, useAssetUrl, useTaskProofUrl } from "@/hooks/useAuth";
import { redeemCode, submitTask } from "@/lib/app.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TaskCard } from "@/components/TaskCard";
import { Skeleton } from "@/components/ui/skeleton";
import { RoyalCoinsRate } from "@/components/RoyalCoinsRate";
import { formatDateTime } from "@/lib/format";
import { royalCoinsLabel } from "@/lib/royal-coins";
import { ExternalLink, Gift, ImagePlus, RefreshCw, Ticket, X } from "lucide-react";
import { getLuckyDraws } from "@/lib/lucky-draw.functions";
import { slotsRemaining } from "@/lib/lucky-draw";
import { CoinAmount } from "@/components/CoinIcon";

export const Route = createFileRoute("/_authenticated/rewards")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Rewards — Esports Royale" },
      {
        name: "description",
        content:
          "Redeem codes, complete tasks for Royal Coins and enter lucky draws for a chance to win prizes.",
      },
      { property: "og:title", content: "Rewards — Esports Royale" },
      { property: "og:description", content: "Redeem codes, tasks and lucky draws in one place." },
    ],
  }),
  component: RewardsPage,
});

function ExampleSubmission({ path }: { path: string }) {
  const { data: url } = useAssetUrl(path);
  const [open, setOpen] = useState(false);
  if (!url) return null;
  return (
    <div className="mt-3">
      <p className="font-display text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
        Example submission
      </p>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="mt-1 block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <img
          src={url}
          alt="Example of an accepted task submission"
          loading="lazy"
          className={`rounded-lg border border-black object-cover shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 ${open ? "max-h-[70vh] w-full object-contain" : "h-24 w-24"}`}
        />
      </button>
      <p className="mt-1 text-[11px] text-muted-foreground">
        Tap the image to {open ? "shrink" : "enlarge"}.
      </p>
    </div>
  );
}

function ProofThumb({ path }: { path: string }) {
  const { data: url } = useTaskProofUrl(path);
  if (!url) return null;
  return (
    <img src={url} alt="Your submitted screenshot" className="h-10 w-10 rounded-md object-cover" />
  );
}

function RewardsPage() {
  const { userId } = useSession();
  const { data: profile } = useProfile();
  const luckyDraws = useQuery({
    queryKey: ["lucky_draws"],
    queryFn: () => getLuckyDraws(),
    retry: false,
  });
  const openLuckyDraws = (luckyDraws.data ?? []).filter((draw) => draw.status === "open");
  const nextDraw = openLuckyDraws[0];
  const liveResults = (luckyDraws.data ?? []).filter((draw) => draw.status === "completed").length;
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [redeemBusy, setRedeemBusy] = useState(false);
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

  async function onRedeem() {
    const value = code.trim();
    if (value.length < 3) {
      toast.error("Enter a valid code.");
      return;
    }
    setRedeemBusy(true);
    try {
      const res = await redeemCode({ data: { code: value } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Code redeemed — ${royalCoinsLabel(res.amount ?? 0)} added.`);
      setCode("");
      queryClient.invalidateQueries();
    } catch {
      toast.error("Could not redeem this code.");
    } finally {
      setRedeemBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
          Earn & Win
        </p>
        <h1 className="mt-1 font-display text-2xl font-black tracking-wide">Rewards</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Redeem codes, finish tasks for Royal Coins and enter lucky draws for prizes.
        </p>
      </div>

      <section aria-labelledby="redeem-code-heading" className="space-y-4">
        <div>
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
            Got a code?
          </p>
          <h2
            id="redeem-code-heading"
            className="mt-1 font-display text-2xl font-black tracking-wide"
          >
            Redeem Code
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Enter a code shared by the admins to get free Royal Coins. Some codes unlock only after
            you have deposited a set amount.
          </p>
        </div>

        <div className="glass-panel space-y-3 rounded-xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor="code">Code</Label>
            <RoyalCoinsRate />
          </div>
          <Input
            id="code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            placeholder="ROYALE50"
            className="tracking-widest"
          />
          <Button className="w-full" variant="glow" disabled={redeemBusy} onClick={onRedeem}>
            {redeemBusy ? "Redeeming…" : "Redeem Code"}
          </Button>
        </div>
      </section>

      <section aria-labelledby="tasks-heading" className="space-y-5">
        <div>
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
            Bounty Board
          </p>
          <h2 id="tasks-heading" className="mt-1 font-display text-2xl font-black tracking-wide">
            Tasks
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Finish a task, submit proof, earn Royal Coins on approval.
          </p>
        </div>

        {tasks.isLoading && (
          <>
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </>
        )}
        {tasks.isError && (
          <div className="glass-panel space-y-3 rounded-xl p-6 text-center">
            <p className="text-sm text-muted-foreground">
              Couldn't load tasks. Check your connection.
            </p>
            <Button variant="outline" size="sm" onClick={() => tasks.refetch()}>
              <RefreshCw className="h-4 w-4" /> Retry
            </Button>
          </div>
        )}
        {!tasks.isLoading && !tasks.isError && tasks.data?.length === 0 && (
          <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
            No active tasks right now. Check back shortly.
          </p>
        )}

        <div className="space-y-2">
          {tasks.data?.map((task) => {
            const status = submittedIds.get(task.id);
            const steps = (task.steps ?? "")
              .split("\n")
              .map((s) => s.replace(/^\s*\d+[.)]\s*/, "").trim())
              .filter(Boolean);
            const file = files[task.id];
            return (
              <TaskCard key={task.id} title={task.title} reward={task.reward_coins}>
                {steps.length > 0 ? (
                  <ol className="space-y-2">
                    {steps.map((step, i) => (
                      <li key={i} className="flex gap-2.5 text-sm text-muted-foreground">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-black bg-primary font-display text-[11px] font-bold text-primary-foreground tabular-nums">
                          {i + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  task.description && (
                    <p className="text-sm text-muted-foreground">{task.description}</p>
                  )
                )}

                {task.link && (
                  <Button variant="glow" className="mt-3 w-full" asChild>
                    <a href={task.link} target="_blank" rel="noopener noreferrer">
                      Open Task <ExternalLink className="ml-1 h-4 w-4" />
                    </a>
                  </Button>
                )}

                {task.example_image_path && <ExampleSubmission path={task.example_image_path} />}

                {status ? (
                  <p className="mt-3 flex min-h-11 items-center justify-center rounded-lg border border-black bg-muted px-3 font-display text-xs font-bold uppercase tracking-wider text-muted-foreground ring-1 ring-inset ring-[#65AFFF]/25">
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
                      <div className="flex items-center gap-2 rounded-lg border border-black bg-muted p-2 ring-1 ring-inset ring-[#65AFFF]/25">
                        <img
                          src={URL.createObjectURL(file)}
                          alt="Selected screenshot preview"
                          className="h-12 w-12 rounded-md object-cover"
                        />
                        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                          {file.name}
                        </span>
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
                        className="w-full"
                        onClick={() => inputs.current[task.id]?.click()}
                      >
                        <ImagePlus className="mr-1 h-4 w-4" /> Upload Screenshot
                      </Button>
                    )}
                    <div className="flex gap-2">
                      <Input
                        placeholder="Proof note (username, ID…) — optional with screenshot"
                        value={proofs[task.id] ?? ""}
                        onChange={(e) => setProofs((p) => ({ ...p, [task.id]: e.target.value }))}
                      />
                      <Button
                        variant="glow"
                        className="shrink-0"
                        disabled={busy === task.id}
                        onClick={() => onSubmit(task.id)}
                      >
                        {busy === task.id ? "…" : "Submit Proof"}
                      </Button>
                    </div>
                  </div>
                )}
              </TaskCard>
            );
          })}
        </div>

        <div className="space-y-2 pt-2">
          <h3 className="font-display text-sm font-bold uppercase tracking-wider">
            Your Submissions
          </h3>
          {submissions.isLoading && <Skeleton className="h-16 w-full" />}
          {submissions.isError && (
            <div className="glass-panel flex items-center justify-between gap-3 rounded-xl p-4">
              <p className="text-sm text-muted-foreground">Couldn't load submissions.</p>
              <Button variant="outline" size="sm" onClick={() => submissions.refetch()}>
                <RefreshCw className="h-4 w-4" /> Retry
              </Button>
            </div>
          )}
          {submissions.data?.length === 0 && (
            <p className="glass-panel rounded-xl p-5 text-center text-sm text-muted-foreground">
              No submissions yet. Complete a task above to get started.
            </p>
          )}
          {submissions.data?.map((s) => {
            const t = s.tasks as unknown as { title: string; reward_coins: number } | null;
            return (
              <div
                key={s.id}
                className="glass-panel flex items-center justify-between gap-3 rounded-xl p-3"
              >
                <div className="flex min-w-0 items-center gap-2">
                  {s.proof_image_path && <ProofThumb path={s.proof_image_path} />}
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-bold">{t?.title ?? "Task"}</p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(s.created_at)}</p>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full border border-black px-2.5 py-1 font-display text-[11px] font-bold uppercase tracking-wider shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 ${
                    s.status === "approved"
                      ? "bg-success text-success-foreground"
                      : s.status === "rejected"
                        ? "bg-destructive text-destructive-foreground"
                        : "bg-secondary text-purple-400"
                  }`}
                >
                  {s.status}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="lucky-draw-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
              Try Your Luck
            </p>
            <h2
              id="lucky-draw-heading"
              className="mt-1 font-display text-2xl font-black tracking-wide"
            >
              Lucky Draw
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Join with Royal Coins and watch the result video and winner list.
            </p>
          </div>
          <Button asChild variant="secondary" className="min-h-11">
            <Link to="/lucky-draw">
              <Ticket className="h-4 w-4" aria-hidden="true" />
              Open Lucky Draw
            </Link>
          </Button>
        </div>

        {luckyDraws.isLoading ? (
          <Skeleton className="h-28 w-full rounded-xl" />
        ) : nextDraw ? (
          <div className="glass-panel flex flex-col gap-3 rounded-xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full border border-black bg-success px-2.5 py-1 font-display text-[10px] font-bold uppercase tracking-wider text-success-foreground">
                Open now
              </span>
              <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                {slotsRemaining(nextDraw.filledSlots, nextDraw.totalSlots)} spots left
              </span>
            </div>
            <div>
              <h3 className="break-words font-display text-lg font-black leading-tight">
                {nextDraw.title}
              </h3>
              {nextDraw.prizes[0] && (
                <p className="mt-1 inline-flex items-start gap-1.5 text-sm text-muted-foreground">
                  <Gift className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
                  <span>
                    Win <span className="font-bold text-foreground">{nextDraw.prizes[0].name}</span>
                  </span>
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-semibold text-muted-foreground">
                Entry fee{" "}
                <CoinAmount
                  value={nextDraw.entryFee}
                  className="text-gold"
                  iconClassName="h-3.5 w-3.5"
                />
              </p>
              <Button asChild variant="glow" className="min-h-11">
                <Link to="/lucky-draw">View draw & join</Link>
              </Button>
            </div>
            {openLuckyDraws.length > 1 && (
              <p className="text-xs text-muted-foreground">
                +{openLuckyDraws.length - 1} more open{" "}
                {openLuckyDraws.length - 1 === 1 ? "draw" : "draws"} on the Lucky Draw page.
              </p>
            )}
          </div>
        ) : (
          <div className="glass-panel flex flex-col items-center gap-3 rounded-xl px-6 py-8 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full border border-black bg-card text-accent shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25">
              <Gift className="h-6 w-6" aria-hidden="true" />
            </span>
            <h3 className="font-display text-base font-bold uppercase tracking-wider">
              {liveResults > 0 ? "Results are in" : "No open draws right now"}
            </h3>
            <p className="max-w-sm text-sm text-muted-foreground">
              {luckyDraws.isError
                ? "Open the Lucky Draw page to see current draws and results."
                : liveResults > 0
                  ? `${liveResults} ${liveResults === 1 ? "draw has" : "draws have"} announced winners and a result video.`
                  : "Check back soon — new draws appear here as soon as they open."}
            </p>
            <Button asChild variant="secondary" className="min-h-11">
              <Link to="/lucky-draw">
                {liveResults > 0 ? "View winners & video" : "Open Lucky Draw"}
              </Link>
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
