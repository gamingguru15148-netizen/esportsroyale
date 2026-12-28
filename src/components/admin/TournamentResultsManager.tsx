import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  getTournamentResults,
  publishTournamentPrizes,
  saveTournamentResults,
} from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CoinAmount } from "@/components/CoinIcon";
import { formatDateTime } from "@/lib/format";
import {
  MAX_KILLS_PER_PLAYER,
  calculateResultPoints,
  parseKillsDraft,
  validateResultsDraft,
} from "@/lib/tournament-results";

type TournamentOption = {
  id: string;
  title: string;
  start_time: string;
  status?: string | null;
};

type DraftRow = { kills: string; booyah: boolean | null };

function newRequestKey() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "00000000-0000-4000-8000-" + String(Date.now()).padStart(12, "0").slice(-12);
}

export function TournamentResultsManager({
  tournaments,
  onDone,
}: {
  tournaments: TournamentOption[];
  onDone: () => void;
}) {
  const [selected, setSelected] = useState(tournaments[0]?.id ?? "");
  const [draft, setDraft] = useState<Record<string, DraftRow>>({});
  const [errors, setErrors] = useState<Record<string, { kills?: string; booyah?: string }>>({});
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const saveKeyRef = useRef<string | null>(null);
  const publishKeyRef = useRef<string | null>(null);

  const results = useQuery({
    queryKey: ["admin_tournament_results", selected],
    queryFn: () => getTournamentResults({ data: { tournamentId: selected } }),
    enabled: Boolean(selected),
    retry: false,
  });

  const data = results.data;
  const tournament = data?.ok ? data.tournament : null;
  const entries = useMemo(() => (data?.ok ? data.entries : []), [data]);

  useEffect(() => {
    if (!data?.ok) return;
    const next: Record<string, DraftRow> = {};
    for (const entry of data.entries) {
      next[entry.id] = {
        kills: entry.result_saved_at ? String(entry.kills ?? 0) : String(entry.kills ?? 0),
        booyah: entry.result_saved_at ? Boolean(entry.booyah) : null,
      };
    }
    setDraft(next);
    setErrors({});
    setConfirmPublish(false);
    saveKeyRef.current = null;
    publishKeyRef.current = null;
  }, [data]);

  const savedCount = entries.filter((entry) => Boolean(entry.result_saved_at)).length;
  const allSaved = entries.length > 0 && savedCount === entries.length;
  const prizesPaid = Boolean(tournament?.prizes_paid_at);
  const cancelled = tournament?.status === "cancelled";

  function updateRow(entryId: string, patch: Partial<DraftRow>) {
    setDraft((current) => ({
      ...current,
      [entryId]: {
        kills: current[entryId]?.kills ?? "",
        booyah: current[entryId]?.booyah ?? null,
        ...patch,
      },
    }));
    setErrors((current) => {
      if (!current[entryId]) return current;
      const next = { ...current, [entryId]: { ...current[entryId], ...patchErrorKeys(patch) } };
      for (const key of Object.keys(patch)) delete (next[entryId] as Record<string, unknown>)[key];
      if (!next[entryId].kills && !next[entryId].booyah) delete next[entryId];
      return next;
    });
    saveKeyRef.current = null;
  }

  async function handleSave() {
    if (!tournament || saving) return;
    const check = validateResultsDraft(
      entries.map((entry) => ({ entryId: entry.id })),
      draft,
    );
    if (!check.ok) {
      setErrors(check.errors);
      const firstEntry = entries.find((entry) => check.errors[entry.id]);
      const firstError = firstEntry ? check.errors[firstEntry.id] : null;
      toast.error(firstError?.kills ?? firstError?.booyah ?? "Check the highlighted results.");
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      if (!saveKeyRef.current) saveKeyRef.current = newRequestKey();
      const payload = entries.map((entry) => ({
        entryId: entry.id,
        kills: parseKillsDraft(draft[entry.id]?.kills ?? "").value ?? 0,
        booyah: Boolean(draft[entry.id]?.booyah),
      }));
      const res = await saveTournamentResults({
        data: { tournamentId: tournament.id, results: payload, idempotencyKey: saveKeyRef.current },
      });
      if (!res.ok) {
        toast.error(res.error ?? "Could not save results.");
        return;
      }
      saveKeyRef.current = null;
      if (res.corrected) {
        toast.success(
          res.prizes_locked
            ? "Results corrected and leaderboard updated. Paid prizes were left unchanged."
            : "Results corrected and leaderboard updated.",
        );
      } else {
        toast.success("Results saved and leaderboard updated.");
      }
      await results.refetch();
      onDone();
    } finally {
      setSaving(false);
    }
  }

  async function handlePublish() {
    if (!tournament || publishing) return;
    setPublishing(true);
    try {
      if (!publishKeyRef.current) publishKeyRef.current = newRequestKey();
      const res = await publishTournamentPrizes({
        data: { tournamentId: tournament.id, idempotencyKey: publishKeyRef.current },
      });
      if (!res.ok) {
        toast.error(res.error ?? "Could not pay prizes.");
        return;
      }
      publishKeyRef.current = null;
      setConfirmPublish(false);
      if (res.duplicate || res.already_paid) {
        toast.success("Prizes for this tournament were already paid.");
      } else {
        toast.success(
          `Prizes paid: ${res.winners ?? 0} winner${res.winners === 1 ? "" : "s"}, ${res.total ?? 0} Royal Coins.`,
        );
      }
      await results.refetch();
      onDone();
    } finally {
      setPublishing(false);
    }
  }

  if (tournaments.length === 0) {
    return (
      <div className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
        No tournaments created yet. Create a tournament first, then enter player results here.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section className="glass-panel space-y-3 rounded-xl p-4">
        <div>
          <Label htmlFor="results-tournament">Tournament</Label>
          <select
            id="results-tournament"
            value={selected}
            onChange={(event) => {
              setSelected(event.target.value);
              setErrors({});
              setConfirmPublish(false);
            }}
            className="mt-2 h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {tournaments.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title} — {formatDateTime(item.start_time)}
              </option>
            ))}
          </select>
        </div>
        {tournament && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="rounded-full bg-secondary px-2.5 py-1 font-semibold text-foreground">
              {tournament.match_type === "survival"
                ? "Survival"
                : tournament.match_type === "custom"
                  ? "Custom"
                  : "Per Kill"}
            </span>
            <span className="rounded-full bg-secondary px-2.5 py-1 font-semibold text-foreground">
              {tournament.team_mode === "duo"
                ? "Duo"
                : tournament.team_mode === "squad"
                  ? "Squad"
                  : "Solo"}
            </span>
            <span>
              {entries.length} registered · {savedCount} with saved results
            </span>
            {prizesPaid && (
              <span className="rounded-full bg-primary/15 px-2.5 py-1 font-semibold text-primary">
                Prizes paid
              </span>
            )}
            {cancelled && (
              <span className="rounded-full bg-destructive/15 px-2.5 py-1 font-semibold text-destructive">
                Cancelled
              </span>
            )}
          </div>
        )}
      </section>

      {!selected && (
        <p className="text-sm text-muted-foreground">Choose a tournament to enter results.</p>
      )}
      {selected && results.isLoading && (
        <p className="glass-panel rounded-xl p-4 text-sm text-muted-foreground" role="status">
          Loading registered players…
        </p>
      )}
      {selected && results.isError && (
        <div className="glass-panel space-y-2 rounded-xl p-4 text-sm" role="alert">
          <p className="text-destructive">Could not load results for this tournament.</p>
          <Button variant="secondary" size="sm" onClick={() => void results.refetch()}>
            Try again
          </Button>
        </div>
      )}
      {selected && data && !data.ok && (
        <div className="glass-panel space-y-2 rounded-xl p-4 text-sm" role="alert">
          <p className="text-destructive">{data.error}</p>
          <Button variant="secondary" size="sm" onClick={() => void results.refetch()}>
            Try again
          </Button>
        </div>
      )}

      {data?.ok && entries.length === 0 && (
        <div className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
          No players have registered for this tournament yet. Results can be entered once players
          join.
        </div>
      )}

      {prizesPaid && entries.length > 0 && (
        <p className="rounded-xl border border-primary/30 bg-primary/10 p-3 text-xs text-foreground">
          Prizes are already paid. Correcting results updates player statistics and the leaderboard
          only. It will not change paid amounts or create another payout.
        </p>
      )}

      {entries.length > 0 && (
        <>
          <div className="space-y-3">
            {entries.map((entry, index) => {
              const row = draft[entry.id] ?? { kills: "", booyah: null };
              const rowError = errors[entry.id];
              const killsParsed = parseKillsDraft(row.kills);
              const points =
                killsParsed.value !== null && row.booyah !== null
                  ? calculateResultPoints(killsParsed.value, row.booyah)
                  : null;
              return (
                <div key={entry.id} className="glass-panel space-y-3 rounded-xl p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-secondary text-xs font-bold">
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-bold">
                          {entry.ingame_name || entry.username}{" "}
                          <span className="text-xs font-normal text-muted-foreground">
                            UID {entry.game_uid ?? "—"}
                          </span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {entry.username} · joined {formatDateTime(entry.joined_at)}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {entry.result_saved_at ? (
                        <span className="rounded-full bg-primary/15 px-2 py-0.5 font-semibold text-primary">
                          Saved v{entry.result_version}
                        </span>
                      ) : (
                        <span className="rounded-full bg-secondary px-2 py-0.5 font-semibold text-muted-foreground">
                          Pending result
                        </span>
                      )}
                      {entry.prize_paid_at && (
                        <span className="rounded-full bg-secondary px-2 py-0.5 font-semibold text-foreground">
                          Paid
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-[minmax(0,150px)_minmax(0,1fr)_auto] sm:items-end">
                    <div className="space-y-1.5">
                      <Label htmlFor={`kills-${entry.id}`}>Kills</Label>
                      <Input
                        id={`kills-${entry.id}`}
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="0"
                        value={row.kills}
                        aria-invalid={Boolean(rowError?.kills)}
                        aria-describedby={rowError?.kills ? `kills-error-${entry.id}` : undefined}
                        onChange={(event) =>
                          updateRow(entry.id, {
                            kills: event.target.value.replace(/[^0-9]/g, "").slice(0, 4),
                          })
                        }
                        className="h-11"
                      />
                      {rowError?.kills && (
                        <p id={`kills-error-${entry.id}`} className="text-xs text-destructive">
                          {rowError.kills}
                        </p>
                      )}
                    </div>

                    <fieldset className="space-y-1.5">
                      <legend className="text-sm font-medium">Booyah?</legend>
                      <div className="grid grid-cols-2 gap-2">
                        {([true, false] as const).map((value) => {
                          const active = row.booyah === value;
                          return (
                            <button
                              key={String(value)}
                              type="button"
                              aria-pressed={active}
                              onClick={() => updateRow(entry.id, { booyah: value })}
                              className={
                                "h-11 rounded-md border px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
                                (active
                                  ? "border-primary bg-primary/20 text-foreground"
                                  : "border-input bg-background text-muted-foreground hover:text-foreground")
                              }
                            >
                              {value ? "Yes" : "No"}
                            </button>
                          );
                        })}
                      </div>
                      {rowError?.booyah && (
                        <p className="text-xs text-destructive">{rowError.booyah}</p>
                      )}
                    </fieldset>

                    <div className="rounded-lg bg-secondary/60 px-3 py-2 text-sm sm:text-right">
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        Points
                      </p>
                      <p className="font-display text-lg font-bold tabular-nums">
                        {points === null ? "—" : points}
                      </p>
                    </div>
                  </div>

                  {(entry.coins_won > 0 || entry.placement) && (
                    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {entry.placement ? <span>Rank #{entry.placement}</span> : null}
                      {entry.coins_won > 0 ? (
                        <span className="inline-flex items-center gap-1 text-primary">
                          Prize <CoinAmount value={entry.coins_won} iconClassName="h-3.5 w-3.5" />{" "}
                          Royal Coins
                        </span>
                      ) : null}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="glass-panel sticky bottom-3 z-10 space-y-3 rounded-xl p-4 shadow-lg">
            <p className="text-xs text-muted-foreground">
              Points = kills + 10 bonus for a Booyah. Booyah also counts as a win. Prizes are
              calculated on the server from the tournament rules.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <Button
                variant="glow"
                size="lg"
                className="min-h-11 w-full sm:w-auto"
                disabled={saving || cancelled || entries.length === 0}
                onClick={() => void handleSave()}
              >
                {saving ? "Saving results…" : allSaved ? "Save corrected results" : "Save results"}
              </Button>

              {!prizesPaid && (
                <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
                  {!confirmPublish ? (
                    <Button
                      variant="secondary"
                      size="lg"
                      className="min-h-11 w-full sm:w-auto"
                      disabled={!allSaved || cancelled || publishing}
                      onClick={() => setConfirmPublish(true)}
                    >
                      {allSaved ? "Publish & pay prizes" : "Save results before paying"}
                    </Button>
                  ) : (
                    <div className="flex flex-col gap-2 rounded-lg border border-primary/30 bg-primary/10 p-3 sm:flex-row sm:items-center">
                      <p className="text-xs">
                        Pay Royal Coin prizes from the saved results? This cannot be paid twice.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          variant="glow"
                          size="sm"
                          className="min-h-10"
                          disabled={publishing}
                          onClick={() => void handlePublish()}
                        >
                          {publishing ? "Paying…" : "Confirm payout"}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="min-h-10"
                          disabled={publishing}
                          onClick={() => setConfirmPublish(false)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function patchErrorKeys(patch: Partial<DraftRow>): { kills?: string; booyah?: string } {
  const keys: { kills?: string; booyah?: string } = {};
  if ("kills" in patch) keys.kills = undefined;
  if ("booyah" in patch) keys.booyah = undefined;
  return keys;
}
