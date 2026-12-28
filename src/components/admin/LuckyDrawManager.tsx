import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CalendarClock,
  Gift,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Ticket,
  Trash2,
  Trophy,
  Unlock,
  Video,
} from "lucide-react";
import { KPI } from "@/components/admin/admin-ui";
import { LuckyDrawForm } from "@/components/admin/LuckyDrawForm";
import { LuckyDrawResultsDialog } from "@/components/admin/LuckyDrawResultsDialog";
import { CoinIcon } from "@/components/CoinIcon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  deleteLuckyDraw,
  getAdminLuckyDraws,
  setLuckyDrawStatus,
} from "@/lib/lucky-draw-admin.functions";
import {
  luckyDrawStatusDescription,
  luckyDrawStatusLabel,
  slotsRemaining,
  type LuckyDrawAdminView,
  type LuckyDrawStatus,
} from "@/lib/lucky-draw";
import { formatDateTime } from "@/lib/format";

const STATUS_PILLS: Record<LuckyDrawStatus, string> = {
  open: "border-black bg-success text-success-foreground",
  closed: "border-black bg-gold text-black",
  completed: "border-black bg-primary text-primary-foreground",
};

const FILTERS: { value: "all" | LuckyDrawStatus; label: string }[] = [
  { value: "all", label: "All" },
  { value: "open", label: "Open" },
  { value: "closed", label: "Entries closed" },
  { value: "completed", label: "Results out" },
];

export function LuckyDrawManager({ onDone }: { onDone?: () => void }) {
  const [filter, setFilter] = useState<"all" | LuckyDrawStatus>("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<LuckyDrawAdminView | null>(null);
  const [resultsDraw, setResultsDraw] = useState<LuckyDrawAdminView | null>(null);
  const [deleting, setDeleting] = useState<LuckyDrawAdminView | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["admin_lucky_draws"],
    queryFn: () => getAdminLuckyDraws(),
    refetchInterval: 15000,
    retry: false,
  });

  const draws = query.data ?? [];

  async function refresh() {
    await query.refetch();
    onDone?.();
  }

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(draw: LuckyDrawAdminView) {
    setEditing(draw);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditing(null);
  }

  async function toggleStatus(draw: LuckyDrawAdminView) {
    const nextStatus = draw.status === "open" ? "closed" : "open";
    setBusyKey(`${draw.id}:status`);
    try {
      const result = await setLuckyDrawStatus({ data: { drawId: draw.id, status: nextStatus } });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(nextStatus === "closed" ? "Entries closed" : "Entries reopened");
      await refresh();
    } catch {
      toast.error("Could not update the lucky draw. Please try again.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    setBusyKey(`${deleting.id}:delete`);
    try {
      const result = await deleteLuckyDraw({ data: { drawId: deleting.id } });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Lucky draw deleted");
      setDeleting(null);
      await refresh();
    } catch {
      toast.error("Could not delete the lucky draw. Please try again.");
    } finally {
      setBusyKey(null);
    }
  }

  if (query.isLoading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading lucky draws">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
            <div
              key={item}
              className="glass-panel h-[82px] animate-pulse rounded-xl motion-reduce:animate-none"
            />
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1].map((item) => (
            <div
              key={item}
              className="glass-panel h-64 animate-pulse rounded-xl motion-reduce:animate-none"
            />
          ))}
        </div>
      </div>
    );
  }

  if (query.isError) {
    return (
      <div role="alert" className="glass-panel space-y-3 rounded-xl p-5">
        <h2 className="font-display text-lg font-black">Lucky draws could not load</h2>
        <p className="text-sm text-muted-foreground">
          Check your connection and try again. If this keeps happening, confirm the latest database
          migration has been applied.
        </p>
        <Button
          type="button"
          variant="glow"
          className="min-h-11"
          onClick={() => void query.refetch()}
        >
          <RefreshCw className="h-4 w-4" />
          Try again
        </Button>
      </div>
    );
  }

  const openCount = draws.filter((draw) => draw.status === "open").length;
  const closedCount = draws.filter((draw) => draw.status === "closed").length;
  const completedCount = draws.filter((draw) => draw.status === "completed").length;
  const totalEntries = draws.reduce((sum, draw) => sum + draw.filledSlots, 0);
  const filtered = draws.filter((draw) => filter === "all" || draw.status === filter);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KPI label="Open draws" value={openCount} />
        <KPI label="Awaiting results" value={closedCount} />
        <KPI label="Results out" value={completedCount} />
        <KPI label="Total entries" value={totalEntries} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {draws.length === 0
            ? "No lucky draws created yet."
            : `${draws.length} ${draws.length === 1 ? "lucky draw" : "lucky draws"} · ${totalEntries} ${totalEntries === 1 ? "entry" : "entries"}.`}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            aria-label="Refresh lucky draws"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            <RefreshCw className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button type="button" variant="glow" className="min-h-11" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            New lucky draw
          </Button>
        </div>
      </div>

      {draws.length > 0 && (
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Filter lucky draws by status"
        >
          {FILTERS.map((item) => {
            const count =
              item.value === "all"
                ? draws.length
                : draws.filter((draw) => draw.status === item.value).length;
            const active = filter === item.value;
            return (
              <button
                key={item.value}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(item.value)}
                className={`min-h-11 cursor-pointer rounded-full border-2 border-black px-3.5 font-display text-xs font-bold uppercase tracking-wide transition-[filter,transform] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-px motion-reduce:transition-none ${
                  active
                    ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                    : "bg-secondary text-secondary-foreground hover:brightness-110"
                }`}
              >
                {item.label} <span className="tabular-nums">({count})</span>
              </button>
            );
          })}
        </div>
      )}

      {draws.length === 0 ? (
        <div className="glass-panel flex flex-col items-center gap-3 rounded-xl px-6 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/15 text-primary">
            <Ticket className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-black tracking-tight">
            Create the first lucky draw
          </h2>
          <p className="max-w-md text-sm text-muted-foreground">
            Set the Royal Coin entry fee, how many players can join and what they can win. Close
            entries when ready, then publish the result video and winner list.
          </p>
          <Button type="button" variant="glow" className="min-h-11" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Create lucky draw
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-panel flex flex-col items-center gap-3 rounded-xl px-6 py-10 text-center">
          <p className="text-sm text-muted-foreground">No lucky draws in this stage right now.</p>
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            onClick={() => setFilter("all")}
          >
            Show all draws
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((draw) => {
            const remaining = slotsRemaining(draw.filledSlots, draw.totalSlots);
            const fillPercent =
              draw.totalSlots > 0
                ? Math.min(100, Math.round((draw.filledSlots / draw.totalSlots) * 100))
                : 0;
            const statusBusy = busyKey === `${draw.id}:status`;
            const deleteBusy = busyKey === `${draw.id}:delete`;
            const resultsBlockedReason =
              draw.status === "open"
                ? "Close entries before publishing results."
                : draw.entries.length === 0
                  ? "No players joined, so there are no winners to pick."
                  : null;
            return (
              <article
                key={draw.id}
                className="glass-panel flex flex-col gap-3 rounded-xl p-4"
                aria-labelledby={`draw-title-${draw.id}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-display text-[11px] font-bold uppercase tracking-wide ${STATUS_PILLS[draw.status]}`}
                  >
                    {luckyDrawStatusLabel(draw.status)}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                    <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatDateTime(draw.createdAt)}
                  </span>
                </div>

                <div>
                  <h2
                    id={`draw-title-${draw.id}`}
                    className="break-words font-display text-lg font-black leading-tight text-foreground"
                  >
                    {draw.title}
                  </h2>
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                    {draw.description || "No description added."}
                  </p>
                  <p className="mt-1 text-[11px] font-semibold text-primary">
                    {luckyDrawStatusDescription(draw.status)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5" aria-label="Prizes">
                  {draw.prizes.slice(0, 4).map((prize) => (
                    <span
                      key={prize.id}
                      className="inline-flex max-w-full items-center gap-1 rounded-full border border-black bg-gold/20 px-2.5 py-1 font-display text-[11px] font-bold text-foreground"
                      title={prize.description || prize.name}
                    >
                      <Gift className="h-3 w-3 shrink-0 text-gold" aria-hidden="true" />
                      <span className="truncate">{prize.name}</span>
                      {prize.quantity > 1 && (
                        <span className="tabular-nums text-muted-foreground">
                          ×{prize.quantity}
                        </span>
                      )}
                    </span>
                  ))}
                  {draw.prizes.length > 4 && (
                    <span className="rounded-full border border-black bg-secondary px-2.5 py-1 font-display text-[11px] font-bold text-muted-foreground">
                      +{draw.prizes.length - 4} more
                    </span>
                  )}
                </div>

                <dl className="grid grid-cols-3 gap-2 rounded-lg border border-black bg-secondary/60 p-2.5">
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                      Entry fee
                    </dt>
                    <dd className="mt-0.5 inline-flex items-center gap-1 font-display text-sm font-extrabold tabular-nums text-gold">
                      <CoinIcon className="h-3.5 w-3.5" />
                      {draw.entryFee > 0 ? draw.entryFee.toLocaleString("en-IN") : "Free"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                      Slots filled
                    </dt>
                    <dd className="mt-0.5 font-display text-sm font-extrabold tabular-nums text-foreground">
                      {draw.filledSlots.toLocaleString("en-IN")} /{" "}
                      {draw.totalSlots.toLocaleString("en-IN")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                      Spots left
                    </dt>
                    <dd className="mt-0.5 font-display text-sm font-extrabold tabular-nums text-primary">
                      {remaining.toLocaleString("en-IN")}
                    </dd>
                  </div>
                </dl>

                <div
                  role="progressbar"
                  aria-label={`${draw.filledSlots} of ${draw.totalSlots} slots filled`}
                  aria-valuemin={0}
                  aria-valuemax={draw.totalSlots}
                  aria-valuenow={Math.min(draw.filledSlots, draw.totalSlots)}
                  className="h-2 overflow-hidden rounded-full border border-black bg-secondary"
                >
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
                    style={{ width: `${fillPercent}%` }}
                  />
                </div>

                {draw.status === "completed" && (
                  <div className="rounded-lg border border-black bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
                    <p className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-foreground">
                      <Trophy className="h-3.5 w-3.5 text-gold" aria-hidden="true" />
                      <span className="tabular-nums">
                        {draw.winners.length} {draw.winners.length === 1 ? "winner" : "winners"}
                      </span>
                      <span className="text-muted-foreground">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Video className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        {draw.resultVideoUrl ? "Result video added" : "No video"}
                      </span>
                    </p>
                    {draw.resultsPublishedAt && (
                      <p className="mt-0.5 text-[11px]">
                        Published {formatDateTime(draw.resultsPublishedAt)}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-auto grid grid-cols-2 gap-2 pt-1">
                  {draw.status !== "completed" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="min-h-11"
                      aria-label={`Edit ${draw.title}`}
                      disabled={busyKey !== null}
                      onClick={() => openEdit(draw)}
                    >
                      <Pencil className="h-4 w-4" />
                      Edit
                    </Button>
                  )}
                  {draw.status !== "completed" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="min-h-11"
                      disabled={busyKey !== null}
                      aria-label={
                        draw.status === "open"
                          ? `Close entries for ${draw.title}`
                          : `Reopen entries for ${draw.title}`
                      }
                      onClick={() => void toggleStatus(draw)}
                    >
                      {draw.status === "open" ? (
                        <Lock className="h-4 w-4" />
                      ) : (
                        <Unlock className="h-4 w-4" />
                      )}
                      {statusBusy
                        ? "Updating…"
                        : draw.status === "open"
                          ? "Close entries"
                          : "Reopen"}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant={draw.status === "completed" ? "glow" : "default"}
                    className={`min-h-11 ${draw.status === "completed" ? "col-span-2" : ""}`}
                    disabled={busyKey !== null || resultsBlockedReason !== null}
                    title={resultsBlockedReason ?? undefined}
                    aria-label={
                      draw.status === "completed"
                        ? `Edit results for ${draw.title}`
                        : `Publish results for ${draw.title}`
                    }
                    onClick={() => setResultsDraw(draw)}
                  >
                    <Trophy className="h-4 w-4" />
                    {draw.status === "completed" ? "Edit results & video" : "Publish results"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="cancel"
                    className={`min-h-11 ${draw.status === "completed" ? "col-span-2" : ""}`}
                    disabled={busyKey !== null || draw.entries.length > 0}
                    title={
                      draw.entries.length > 0
                        ? "This draw already has entries, so it cannot be deleted. Close it instead."
                        : `Delete ${draw.title}`
                    }
                    aria-label={`Delete ${draw.title}`}
                    onClick={() => setDeleting(draw)}
                  >
                    <Trash2 className="h-4 w-4" />
                    {deleteBusy ? "Deleting…" : "Delete"}
                  </Button>
                </div>
                {draw.entries.length > 0 && draw.status !== "completed" && (
                  <p className="text-[11px] text-muted-foreground">
                    {draw.entries.length} {draw.entries.length === 1 ? "entry is" : "entries are"}{" "}
                    locked in. Close entries when you are ready to pick winners.
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          if (!open) closeForm();
          else setFormOpen(true);
        }}
      >
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto p-4 sm:p-6">
          <LuckyDrawForm
            key={editing?.id ?? "new"}
            initial={editing}
            onSaved={() => {
              closeForm();
              void refresh();
            }}
            onCancel={closeForm}
          />
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(resultsDraw)}
        onOpenChange={(open) => {
          if (!open) setResultsDraw(null);
        }}
      >
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto p-4 sm:p-6">
          {resultsDraw && (
            <LuckyDrawResultsDialog
              key={resultsDraw.id}
              draw={resultsDraw}
              onSaved={() => {
                setResultsDraw(null);
                void refresh();
              }}
              onCancel={() => setResultsDraw(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open && !busyKey) setDeleting(null);
        }}
      >
        <DialogContent className="w-[calc(100vw-1rem)] max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-black tracking-tight">
              Delete {deleting?.title}?
            </DialogTitle>
            <DialogDescription>
              This removes the lucky draw and its prize list. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              disabled={Boolean(busyKey)}
              onClick={() => setDeleting(null)}
            >
              Keep it
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={Boolean(busyKey)}
              onClick={() => void handleDelete()}
            >
              {busyKey ? "Deleting…" : "Delete lucky draw"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
