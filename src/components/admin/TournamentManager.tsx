import { useState } from "react";
import { toast } from "sonner";
import { CalendarClock, Pencil, Plus, Trash2, Trophy } from "lucide-react";
import { deleteTournament } from "@/lib/admin.functions";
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
import { formatDateTime } from "@/lib/format";
import { matchTypeLabel, teamModeLabel } from "@/lib/tournament-state";
import { TournamentForm, type AdminTournament } from "@/components/admin/TournamentForm";

const STATUS_PILLS: Record<string, string> = {
  upcoming: "border-black bg-secondary text-secondary-foreground",
  live: "border-black bg-success text-success-foreground",
  completed: "border-border bg-muted text-muted-foreground",
  cancelled: "border-black bg-destructive text-destructive-foreground",
};

function statusPillClass(status: string) {
  return (
    STATUS_PILLS[status.toLowerCase()] ?? "border-black bg-secondary text-secondary-foreground"
  );
}

export function TournamentManager({
  tournaments,
  onDone,
}: {
  tournaments: AdminTournament[];
  onDone: () => void;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminTournament | null>(null);
  const [deleting, setDeleting] = useState<AdminTournament | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const upcomingCount = tournaments.filter((t) => t.status.toLowerCase() === "upcoming").length;

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(tournament: AdminTournament) {
    setEditing(tournament);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditing(null);
  }

  async function handleDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      const res = await deleteTournament({ data: { id: deleting.id } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Tournament deleted");
      setDeleting(null);
      onDone();
    } catch {
      toast.error("Could not delete the tournament. Please try again.");
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {tournaments.length === 0
            ? "No tournaments created yet."
            : `${tournaments.length} ${tournaments.length === 1 ? "tournament" : "tournaments"} · ${upcomingCount} upcoming.`}
        </p>
        <Button type="button" variant="glow" className="min-h-11" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          New tournament
        </Button>
      </div>

      {tournaments.length === 0 ? (
        <div className="glass-panel flex flex-col items-center gap-3 rounded-xl px-6 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/15 text-primary">
            <Trophy className="h-7 w-7" />
          </div>
          <h2 className="font-display text-lg font-black tracking-tight">Set up the first match</h2>
          <p className="max-w-md text-sm text-muted-foreground">
            Pick Solo, Duo or Squad, choose Survival, Per Kill or Custom, add the prize pool and
            schedule, then publish it to the lobby.
          </p>
          <Button type="button" variant="glow" className="min-h-11" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Create tournament
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {tournaments.map((t) => (
            <article key={t.id} className="glass-panel flex flex-col gap-3 rounded-xl p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-display text-[11px] font-bold uppercase tracking-wide ${statusPillClass(t.status)}`}
                >
                  {t.status || "upcoming"}
                </span>
                <span className="text-xs font-semibold text-muted-foreground">{t.game}</span>
              </div>

              <div>
                <h3 className="break-words font-display text-base font-black leading-tight text-foreground">
                  {t.title}
                </h3>
                <p className="mt-1 text-xs font-semibold text-muted-foreground">
                  {teamModeLabel(t.team_mode, t.mode)} · {matchTypeLabel(t.match_type)}
                </p>
              </div>

              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CalendarClock className="h-3.5 w-3.5 shrink-0 text-primary" />
                {formatDateTime(t.start_time)}
              </p>

              <dl className="grid grid-cols-3 gap-2 rounded-lg border border-black bg-secondary/60 p-2.5">
                <div>
                  <dt className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                    Entry
                  </dt>
                  <dd className="mt-0.5 inline-flex items-center gap-1 font-display text-sm font-extrabold tabular-nums text-foreground">
                    <CoinIcon className="h-3.5 w-3.5" />
                    {Number(t.entry_fee || 0).toLocaleString("en-IN")}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                    Prize pool
                  </dt>
                  <dd className="mt-0.5 inline-flex items-center gap-1 font-display text-sm font-extrabold tabular-nums text-primary">
                    <CoinIcon className="h-3.5 w-3.5" />
                    {Number(t.prize_pool || 0).toLocaleString("en-IN")}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                    Slots
                  </dt>
                  <dd className="mt-0.5 font-display text-sm font-extrabold tabular-nums text-foreground">
                    {Number(t.total_slots || 0).toLocaleString("en-IN")}
                  </dd>
                </div>
              </dl>

              <div className="mt-auto flex gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="min-h-11 flex-1"
                  aria-label={`Edit ${t.title}`}
                  onClick={() => openEdit(t)}
                >
                  <Pencil className="h-4 w-4" />
                  Edit
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="cancel"
                  className="min-h-11 flex-1 border-destructive/50 text-foreground"
                  aria-label={`Delete ${t.title}`}
                  onClick={() => setDeleting(t)}
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          if (!open) closeForm();
          else setFormOpen(true);
        }}
      >
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] max-w-3xl overflow-y-auto p-4 sm:p-6">
          <DialogHeader className="sr-only">
            <DialogTitle>{editing ? `Edit ${editing.title}` : "Set up a tournament"}</DialogTitle>
            <DialogDescription>
              Fill in format, prizes and schedule. The card preview updates as you type.
            </DialogDescription>
          </DialogHeader>
          <TournamentForm
            key={editing?.id ?? "new"}
            initial={editing}
            onSaved={() => {
              closeForm();
              onDone();
            }}
            onCancel={closeForm}
          />
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !deleteBusy && !open && setDeleting(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-black tracking-tight">
              Delete {deleting?.title}?
            </DialogTitle>
            <DialogDescription>
              This removes the tournament from the lobby and admin lists. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              disabled={deleteBusy}
              onClick={() => setDeleting(null)}
            >
              Keep it
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={deleteBusy}
              onClick={() => void handleDelete()}
            >
              {deleteBusy ? "Deleting…" : "Delete tournament"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
