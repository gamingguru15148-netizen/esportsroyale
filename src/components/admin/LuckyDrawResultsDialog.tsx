import { useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ExternalLink, Plus, Trash2, Trophy, Video } from "lucide-react";
import { LuckyDrawVideo } from "@/components/LuckyDrawVideo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { publishLuckyDrawResults } from "@/lib/lucky-draw-admin.functions";
import { formatDateTime } from "@/lib/format";
import {
  parseLuckyDrawVideo,
  resultWinnersError,
  type LuckyDrawAdminView,
  type LuckyDrawWinnerPick,
} from "@/lib/lucky-draw";

const selectClass =
  "h-11 w-full rounded-lg border border-black bg-input px-3 text-base text-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm";

export function LuckyDrawResultsDialog({
  draw,
  onSaved,
  onCancel,
}: {
  draw: LuckyDrawAdminView;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [videoUrl, setVideoUrl] = useState(draw.resultVideoUrl ?? "");
  const [winners, setWinners] = useState<LuckyDrawWinnerPick[]>(() =>
    draw.winners
      .filter((winner): winner is typeof winner & { prizeId: string } => Boolean(winner.prizeId))
      .sort((a, b) => a.rank - b.rank)
      .map((winner) => ({ entryId: winner.entryId, prizeId: winner.prizeId })),
  );
  const [entryChoice, setEntryChoice] = useState("");
  const [prizeChoice, setPrizeChoice] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const entryById = new Map(draw.entries.map((entry) => [entry.id, entry]));
  const prizeById = new Map(draw.prizes.map((prize) => [prize.id, prize]));
  const prizeUsage = new Map<string, number>();
  for (const winner of winners) {
    prizeUsage.set(winner.prizeId, (prizeUsage.get(winner.prizeId) ?? 0) + 1);
  }
  const availableEntries = draw.entries.filter(
    (entry) => !winners.some((winner) => winner.entryId === entry.id),
  );
  const availablePrizes = draw.prizes.filter(
    (prize) => (prizeUsage.get(prize.id) ?? 0) < prize.quantity,
  );
  const effectiveEntryId =
    entryChoice && availableEntries.some((entry) => entry.id === entryChoice)
      ? entryChoice
      : (availableEntries[0]?.id ?? "");
  const effectivePrizeId =
    prizeChoice && availablePrizes.some((prize) => prize.id === prizeChoice)
      ? prizeChoice
      : (availablePrizes[0]?.id ?? "");

  const videoPreview = parseLuckyDrawVideo(videoUrl);
  const isPublished = draw.status === "completed";

  function addWinner() {
    setAddError(null);
    if (!effectiveEntryId) {
      setAddError("Choose a player to add.");
      return;
    }
    if (!effectivePrizeId) {
      setAddError("Choose a prize for this winner.");
      return;
    }
    const next = [...winners, { entryId: effectiveEntryId, prizeId: effectivePrizeId }];
    const problem = resultWinnersError(videoUrl || "https://example.com", next, draw.prizes);
    if (problem && problem !== "Enter a valid video link starting with https://.") {
      setAddError(problem);
      return;
    }
    setWinners(next);
    setEntryChoice("");
    setPrizeChoice("");
  }

  function removeWinner(index: number) {
    setAddError(null);
    setWinners((current) => current.filter((_, position) => position !== index));
  }

  function moveWinner(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= winners.length) return;
    setWinners((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFormError(null);
    const problem = resultWinnersError(videoUrl, winners, draw.prizes);
    if (problem) {
      setFormError(problem);
      return;
    }
    setBusy(true);
    try {
      const result = await publishLuckyDrawResults({
        data: {
          drawId: draw.id,
          videoUrl: videoUrl.trim(),
          winners,
        },
      });
      if (!result.ok) {
        setFormError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success(isPublished ? "Results updated" : "Results published");
      onSaved();
    } catch {
      const message = "Could not publish the results. Please try again.";
      setFormError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
      <DialogHeader>
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
          {isPublished ? "Announced results" : "Ready to announce"}
        </p>
        <DialogTitle className="font-display text-xl font-black tracking-tight text-heading">
          {isPublished ? "Edit results" : "Publish results"} · {draw.title}
        </DialogTitle>
        <DialogDescription>
          Add the result video and order the winner list from first place down. Players see both as
          soon as you publish.
        </DialogDescription>
      </DialogHeader>

      {draw.status === "open" && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive"
        >
          Close entries before publishing results.
        </p>
      )}

      {formError && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive"
        >
          {formError}
        </p>
      )}

      <div className="space-y-1.5">
        <label
          htmlFor="result-video-url"
          className="block font-display text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
        >
          Result video link
        </label>
        <Input
          id="result-video-url"
          type="url"
          inputMode="url"
          value={videoUrl}
          onChange={(event) => {
            setVideoUrl(event.target.value);
            setFormError(null);
          }}
          maxLength={500}
          placeholder="https://youtube.com/watch?v=…"
          aria-describedby="result-video-hint"
          aria-invalid={Boolean(videoUrl.trim()) && !videoPreview}
        />
        <p id="result-video-hint" className="text-xs text-muted-foreground">
          YouTube, YouTube Shorts or a direct .mp4 / .webm link. A preview appears below when the
          link is valid.
        </p>
      </div>

      {videoPreview && (
        <div className="space-y-2">
          <p className="font-display text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Video preview
          </p>
          <LuckyDrawVideo url={videoUrl} title={`${draw.title} result video`} />
        </div>
      )}

      <section className="space-y-3 rounded-xl border border-black bg-secondary/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-2 font-display text-sm font-black uppercase tracking-wide">
            <Trophy className="h-4 w-4 text-gold" aria-hidden="true" />
            Winner list
          </h3>
          <span className="text-xs font-semibold tabular-nums text-muted-foreground">
            {winners.length} {winners.length === 1 ? "winner" : "winners"}
          </span>
        </div>

        {draw.entries.length === 0 ? (
          <p className="rounded-lg border border-dashed border-black/50 bg-card/60 p-4 text-center text-sm text-muted-foreground">
            No one joined this draw, so there are no winners to announce.
          </p>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <div className="space-y-1.5">
                <label
                  htmlFor="winner-entry"
                  className="block font-display text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
                >
                  Player
                </label>
                <select
                  id="winner-entry"
                  className={selectClass}
                  value={effectiveEntryId}
                  onChange={(event) => {
                    setEntryChoice(event.target.value);
                    setAddError(null);
                  }}
                  disabled={busy || availableEntries.length === 0}
                >
                  {availableEntries.length === 0 ? (
                    <option value="">All players added</option>
                  ) : (
                    availableEntries.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.username}
                        {entry.gameUid ? ` · UID ${entry.gameUid}` : ""}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="winner-prize"
                  className="block font-display text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
                >
                  Prize
                </label>
                <select
                  id="winner-prize"
                  className={selectClass}
                  value={effectivePrizeId}
                  onChange={(event) => {
                    setPrizeChoice(event.target.value);
                    setAddError(null);
                  }}
                  disabled={busy || availablePrizes.length === 0}
                >
                  {availablePrizes.length === 0 ? (
                    <option value="">All prizes assigned</option>
                  ) : (
                    availablePrizes.map((prize) => {
                      const left = prize.quantity - (prizeUsage.get(prize.id) ?? 0);
                      return (
                        <option key={prize.id} value={prize.id}>
                          {prize.name} · {left} left
                        </option>
                      );
                    })
                  )}
                </select>
              </div>
              <div className="flex items-end">
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-11 w-full sm:w-auto"
                  disabled={busy || !effectiveEntryId || !effectivePrizeId}
                  onClick={addWinner}
                >
                  <Plus className="h-4 w-4" />
                  Add winner
                </Button>
              </div>
            </div>
            {addError && (
              <p role="alert" className="text-xs font-semibold text-destructive">
                {addError}
              </p>
            )}
          </>
        )}

        {winners.length > 0 && (
          <ol className="space-y-2">
            {winners.map((winner, index) => {
              const entry = entryById.get(winner.entryId);
              const prize = prizeById.get(winner.prizeId);
              return (
                <li
                  key={winner.entryId}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-black bg-card p-2.5"
                >
                  <span className="flex h-9 min-w-11 items-center justify-center rounded-md border-2 border-black bg-gold px-2 font-display text-sm font-black tabular-nums text-black">
                    #{index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-sm font-bold text-foreground">
                      {entry?.username ?? "Player"}
                    </p>
                    <p className="truncate text-[11px] font-semibold text-muted-foreground">
                      {[entry?.gameName, entry?.gameUid ? `UID ${entry.gameUid}` : null]
                        .filter(Boolean)
                        .join(" · ") || "No game ID saved"}
                    </p>
                  </div>
                  <span className="max-w-full truncate rounded-full border border-black bg-gold/20 px-2.5 py-1 font-display text-[11px] font-bold text-foreground">
                    {prize?.name ?? "Prize"}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="min-h-11 min-w-11"
                      disabled={busy || index === 0}
                      aria-label={`Move ${entry?.username ?? "winner"} up`}
                      onClick={() => moveWinner(index, -1)}
                    >
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="min-h-11 min-w-11"
                      disabled={busy || index === winners.length - 1}
                      aria-label={`Move ${entry?.username ?? "winner"} down`}
                      onClick={() => moveWinner(index, 1)}
                    >
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="min-h-11 min-w-11 text-destructive"
                      disabled={busy}
                      aria-label={`Remove ${entry?.username ?? "winner"} from the winner list`}
                      onClick={() => removeWinner(index)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <div className="rounded-lg border border-black/60 bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
        <p className="inline-flex items-center gap-1.5">
          <Video className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          {isPublished && draw.resultsPublishedAt
            ? `Published ${formatDateTime(draw.resultsPublishedAt)}. Publishing again replaces the video and winner list.`
            : "Publishing locks this draw as completed. Only the video and winner list can be changed afterwards."}
        </p>
        {videoPreview && videoPreview.kind === "link" && (
          <a
            href={videoPreview.watchUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex items-center gap-1 font-bold text-primary underline"
          >
            Open video link <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="secondary"
          className="min-h-11"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          variant="glow"
          className="min-h-11"
          disabled={
            busy || draw.status === "open" || draw.entries.length === 0 || winners.length === 0
          }
        >
          {busy ? "Publishing…" : isPublished ? "Update results" : "Publish results"}
        </Button>
      </div>
    </form>
  );
}
