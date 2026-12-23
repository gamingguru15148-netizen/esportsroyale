import { useState } from "react";
import { toast } from "sonner";
import { deleteTournament } from "@/lib/admin.functions";
import { TournamentForm } from "@/components/admin/TournamentForm";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";

export type Tournament = {
  id: string;
  title: string;
  game: string;
  map: string | null;
  mode: string | null;
  team_mode: string;
  match_type: string;
  survival_payouts: unknown;
  custom_description: string | null;
  entry_fee: number;
  prize_pool: number;
  per_kill: number;
  total_slots: number;
  start_time: string;
  room_id: string | null;
  room_password: string | null;
  release_at: string | null;
  status: string;
  registration_closes_at?: string | null;
  rules?: string | null;
};

export function TournamentManager({
  tournaments,
  onDone,
}: {
  tournaments: Tournament[];
  onDone: () => void;
}) {
  const [editing, setEditing] = useState<Tournament | null>(null);

  return (
    <div className="space-y-4">
      <TournamentForm
        key={editing?.id ?? "new"}
        initial={editing}
        onSaved={() => {
          setEditing(null);
          onDone();
        }}
        onCancel={editing ? () => setEditing(null) : undefined}
      />

      {tournaments.map((t) => (
        <div
          key={t.id}
          className="glass-panel flex items-center justify-between gap-3 rounded-xl p-3"
        >
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-bold">
              {t.title} <span className="text-xs text-muted-foreground">({t.status})</span>
            </p>
            <p className="text-xs text-muted-foreground">
              Free Fire · {formatDateTime(t.start_time)} · {t.total_slots} slots
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button size="sm" variant="secondary" onClick={() => setEditing(t)}>
              Edit
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const res = await deleteTournament({ data: { id: t.id } });
                if (!res.ok) {
                  toast.error(res.error);
                  return;
                }
                toast.success("Deleted");
                onDone();
              }}
            >
              Delete
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
