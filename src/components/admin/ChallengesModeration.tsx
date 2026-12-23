import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, CheckCircle2, Clock3, RefreshCw, Trophy } from "lucide-react";
import {
  adminCancelChallenge,
  completeChallenge,
  listChallengesForModeration,
  saveChallengeRoom,
  type ModerationChallenge,
  type ModerationParticipant,
} from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CoinAmount } from "@/components/CoinIcon";
import { formatDateTime } from "@/lib/format";
import { formatRules } from "@/lib/challenge";
import { cn } from "@/lib/utils";

function newKey() {
  return crypto.randomUUID();
}

function modeLabel(mode: ModerationChallenge["mode"]) {
  return mode === "cs" ? "CS" : "LW";
}

function headshotLabel(headshotOnly: boolean) {
  return headshotOnly ? "Headshot" : "No Headshot";
}

function ChallengeMeta({ challenge }: { challenge: ModerationChallenge }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="rounded-full bg-primary/15 px-2.5 py-1 font-bold text-primary">
        {modeLabel(challenge.mode)}
      </span>
      <span className="rounded-full border border-border bg-secondary px-2.5 py-1 font-bold text-foreground">
        {challenge.format}
      </span>
      <span className="rounded-full border border-border bg-secondary px-2.5 py-1 font-semibold text-muted-foreground">
        {headshotLabel(challenge.headshotOnly)}
      </span>
    </div>
  );
}

function ParticipantRow({ participant }: { participant: ModerationParticipant }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/40 px-3 py-2 text-sm">
      <span className="min-w-0 break-words font-semibold text-foreground">
        {participant.username}
      </span>
      <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <CoinAmount
          value={participant.entryFeePaid}
          className="tabular-nums"
          iconClassName="h-3.5 w-3.5"
        />
        <span>{formatDateTime(participant.joinedAt)}</span>
        {participant.refundedAt ? (
          <span className="rounded-full bg-warning/15 px-2 py-0.5 font-bold text-warning">
            Refunded
          </span>
        ) : participant.prizeWon > 0 ? (
          <span className="rounded-full bg-success/15 px-2 py-0.5 font-bold text-success">
            Won {participant.prizeWon.toLocaleString("en-IN")} RC
          </span>
        ) : null}
      </span>
    </li>
  );
}

function OpenChallengeCard({
  challenge,
  onChanged,
}: {
  challenge: ModerationChallenge;
  onChanged: () => void;
}) {
  const [panel, setPanel] = useState<"none" | "cancel" | "result">("none");
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [roomId, setRoomId] = useState(challenge.roomId ?? "");
  const [roomPassword, setRoomPassword] = useState(challenge.roomPassword ?? "");
  const [roomError, setRoomError] = useState<string | null>(null);
  const [winners, setWinners] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const cancelKeys = useRef<Record<string, string>>({});
  const resultKeys = useRef<Record<string, string>>({});

  const { requiredPlayers: capacity, requiredWinners } = formatRules(challenge.format);
  const eligible = challenge.participants.filter((p) => !p.refundedAt);
  const isFull = eligible.length >= capacity;

  const trimmedReason = reason.trim();
  const reasonValid = trimmedReason.length >= 3 && trimmedReason.length <= 300;
  const trimmedRoomId = roomId.trim();
  const trimmedRoomPassword = roomPassword.trim();
  const roomValid =
    trimmedRoomId.length > 0 &&
    trimmedRoomId.length <= 120 &&
    trimmedRoomPassword.length > 0 &&
    trimmedRoomPassword.length <= 120;

  const handleSaveRoom = async () => {
    if (!roomValid) {
      setRoomError("Enter both the room ID and password (up to 120 characters each).");
      return;
    }
    setRoomError(null);
    setBusy(true);
    try {
      const res = await saveChallengeRoom({
        data: {
          challengeId: challenge.id,
          roomId: trimmedRoomId,
          roomPassword: trimmedRoomPassword,
        },
      });
      if (!res.ok) {
        setRoomError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success("Room details shared with joined players.");
      onChanged();
    } catch {
      setRoomError("Could not save room details. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    if (!reasonValid) {
      setReasonError("Enter a cancellation reason (at least 3 characters).");
      return;
    }
    setReasonError(null);
    setBusy(true);
    try {
      const key = (cancelKeys.current[challenge.id] ??= newKey());
      const res = await adminCancelChallenge({
        data: { challengeId: challenge.id, reason: trimmedReason, idempotencyKey: key },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `Challenge cancelled. ${res.refundedCount} player${res.refundedCount === 1 ? "" : "s"} refunded (${res.refundedTotal.toLocaleString("en-IN")} RC).`,
      );
      setPanel("none");
      setReason("");
      onChanged();
    } catch {
      toast.error("Could not cancel this challenge. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const toggleWinner = (userId: string) => {
    setWinners((current) => {
      if (current.includes(userId)) return current.filter((id) => id !== userId);
      if (current.length >= requiredWinners) return [...current.slice(1), userId];
      return [...current, userId];
    });
  };

  const handleComplete = async () => {
    if (winners.length !== requiredWinners) return;
    setBusy(true);
    try {
      const key = (resultKeys.current[challenge.id] ??= newKey());
      const res = await completeChallenge({
        data: { challengeId: challenge.id, winnerIds: winners, idempotencyKey: key },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Results published. ${res.totalPaid.toLocaleString("en-IN")} RC paid out.`);
      setPanel("none");
      setWinners([]);
      onChanged();
    } catch {
      toast.error("Could not publish results. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="glass-panel space-y-3 rounded-xl p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <ChallengeMeta challenge={challenge} />
          <p className="text-xs text-muted-foreground">
            Created by{" "}
            <span className="font-semibold text-foreground">{challenge.creatorUsername}</span>
            {" · "}
            {formatDateTime(challenge.createdAt)}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-success/15 px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-success">
          <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
          {challenge.status === "accepted" ? "In progress" : "Open"}
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-lg border border-border/70 bg-background/40 px-3 py-2">
          <dt className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Entry fee
          </dt>
          <dd className="mt-0.5">
            <CoinAmount
              value={challenge.entryFee}
              className="font-bold text-foreground"
              iconClassName="h-4 w-4"
            />
          </dd>
        </div>
        <div className="rounded-lg border border-border/70 bg-background/40 px-3 py-2">
          <dt className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Prize
          </dt>
          <dd className="mt-0.5">
            <CoinAmount
              value={challenge.prize}
              className="font-bold text-accent"
              iconClassName="h-4 w-4"
            />
          </dd>
        </div>
      </dl>

      <div>
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          Participants ({eligible.length}/{capacity})
        </p>
        {challenge.participants.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">
            No players have joined yet.
          </p>
        ) : (
          <ul className="space-y-2">
            {challenge.participants.map((participant) => (
              <ParticipantRow key={participant.userId} participant={participant} />
            ))}
          </ul>
        )}
      </div>

      {challenge.status === "accepted" ? (
        <div className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-foreground">Room details</p>
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {challenge.roomUpdatedAt
                ? `Shared ${formatDateTime(challenge.roomUpdatedAt)}`
                : "Not shared yet"}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Only the players who joined this accepted challenge can see the room ID and password.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor={`room-id-${challenge.id}`}
                className="text-xs font-semibold text-foreground"
              >
                Room ID
              </label>
              <input
                id={`room-id-${challenge.id}`}
                value={roomId}
                onChange={(event) => {
                  setRoomId(event.target.value);
                  if (roomError) setRoomError(null);
                }}
                maxLength={120}
                placeholder="Enter room ID"
                className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor={`room-password-${challenge.id}`}
                className="text-xs font-semibold text-foreground"
              >
                Room password
              </label>
              <input
                id={`room-password-${challenge.id}`}
                value={roomPassword}
                onChange={(event) => {
                  setRoomPassword(event.target.value);
                  if (roomError) setRoomError(null);
                }}
                maxLength={120}
                placeholder="Enter room password"
                className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
              />
            </div>
          </div>
          {roomError ? (
            <p className="text-xs font-semibold text-destructive" role="alert">
              {roomError}
            </p>
          ) : null}
          <Button
            type="button"
            className="min-h-11"
            disabled={busy || !roomValid}
            onClick={handleSaveRoom}
          >
            {busy
              ? "Saving…"
              : challenge.roomUpdatedAt
                ? "Update room details"
                : "Share room details"}
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 border-primary/50 text-primary ring-primary/30 hover:bg-primary/10"
          aria-expanded={panel === "result"}
          disabled={!isFull || busy}
          onClick={() => setPanel(panel === "result" ? "none" : "result")}
        >
          <Trophy className="mr-1.5 h-4 w-4" aria-hidden="true" />
          Mark results
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 border-destructive/50 text-destructive ring-destructive/30 hover:bg-destructive/10"
          aria-expanded={panel === "cancel"}
          disabled={busy}
          onClick={() => setPanel(panel === "cancel" ? "none" : "cancel")}
        >
          <Ban className="mr-1.5 h-4 w-4" aria-hidden="true" />
          Cancel &amp; refund
        </Button>
        {!isFull ? (
          <span className="self-center text-xs text-muted-foreground">
            Results unlock once all {capacity} slots are filled.
          </span>
        ) : null}
      </div>

      {panel === "result" ? (
        <div className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-3">
          <p className="text-sm font-semibold text-foreground">
            Pick {requiredWinners} winner{requiredWinners === 1 ? "" : "s"} for this{" "}
            {challenge.format}
          </p>
          <fieldset className="space-y-2">
            <legend className="sr-only">Winners</legend>
            {eligible.map((participant) => {
              const checked = winners.includes(participant.userId);
              return (
                <label
                  key={participant.userId}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors",
                    checked
                      ? "border-primary bg-primary/15 text-foreground"
                      : "border-border bg-background/40 text-muted-foreground hover:border-primary/50",
                  )}
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--primary)]"
                    checked={checked}
                    onChange={() => toggleWinner(participant.userId)}
                  />
                  <span className="font-semibold">{participant.username}</span>
                </label>
              );
            })}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="min-h-11"
              disabled={busy || winners.length !== requiredWinners}
              onClick={handleComplete}
            >
              <CheckCircle2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {busy ? "Publishing…" : "Confirm winners & pay"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              disabled={busy}
              onClick={() => setPanel("none")}
            >
              Close
            </Button>
          </div>
        </div>
      ) : null}

      {panel === "cancel" ? (
        <div className="space-y-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
          <label
            htmlFor={`cancel-reason-${challenge.id}`}
            className="block text-sm font-semibold text-foreground"
          >
            Cancellation reason <span className="text-destructive">*</span>
          </label>
          <Textarea
            id={`cancel-reason-${challenge.id}`}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              if (reasonError) setReasonError(null);
            }}
            placeholder="Why is this challenge being cancelled?"
            maxLength={300}
            aria-invalid={reasonError ? true : undefined}
            aria-describedby={reasonError ? `cancel-reason-error-${challenge.id}` : undefined}
            className="min-h-20"
          />
          {reasonError ? (
            <p
              id={`cancel-reason-error-${challenge.id}`}
              className="text-xs font-semibold text-destructive"
              role="alert"
            >
              {reasonError}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Required. Every eligible participant is refunded their entry fee atomically.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={busy || !reasonValid}
              onClick={handleCancel}
            >
              {busy ? "Cancelling…" : "Confirm cancel & refund"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              disabled={busy}
              onClick={() => setPanel("none")}
            >
              Keep challenge
            </Button>
          </div>
        </div>
      ) : null}
    </article>
  );
}

function HistoryChallengeCard({ challenge }: { challenge: ModerationChallenge }) {
  const completed = challenge.status === "completed";
  return (
    <article className="glass-panel space-y-3 rounded-xl p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <ChallengeMeta challenge={challenge} />
          <p className="text-xs text-muted-foreground">
            Created by{" "}
            <span className="font-semibold text-foreground">{challenge.creatorUsername}</span>
            {" · "}
            {formatDateTime(challenge.createdAt)}
          </p>
        </div>
        <span
          className={cn(
            "rounded-full px-2.5 py-1 text-[11px] font-black uppercase tracking-wider",
            completed ? "bg-primary/15 text-primary" : "bg-destructive/15 text-destructive",
          )}
        >
          {completed ? "Completed" : "Cancelled"}
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-lg border border-border/70 bg-background/40 px-3 py-2">
          <dt className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Entry fee
          </dt>
          <dd className="mt-0.5">
            <CoinAmount
              value={challenge.entryFee}
              className="font-bold text-foreground"
              iconClassName="h-4 w-4"
            />
          </dd>
        </div>
        <div className="rounded-lg border border-border/70 bg-background/40 px-3 py-2">
          <dt className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Prize
          </dt>
          <dd className="mt-0.5">
            <CoinAmount
              value={challenge.prize}
              className="font-bold text-accent"
              iconClassName="h-4 w-4"
            />
          </dd>
        </div>
      </dl>

      {challenge.cancellationReason ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-foreground">
          <span className="font-semibold text-destructive">Reason:</span>{" "}
          {challenge.cancellationReason}
        </p>
      ) : null}

      <ul className="space-y-2">
        {challenge.participants.length === 0 ? (
          <li className="rounded-lg border border-dashed border-border px-3 py-3 text-center text-sm text-muted-foreground">
            No participants.
          </li>
        ) : (
          challenge.participants.map((participant) => (
            <ParticipantRow key={participant.userId} participant={participant} />
          ))
        )}
      </ul>
    </article>
  );
}

export function ChallengesModeration({ onChanged }: { onChanged?: () => void }) {
  const queryClient = useQueryClient();
  const challenges = useQuery({
    queryKey: ["admin", "challenges_moderation"],
    queryFn: async () => {
      const res = await listChallengesForModeration();
      if (!res.ok) throw new Error(res.error);
      return res.challenges;
    },
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "challenges_moderation"] });
    onChanged?.();
  };

  const list = challenges.data ?? [];
  const open = list.filter((c) => c.status === "open");
  const accepted = list.filter((c) => c.status === "accepted");
  const history = list.filter((c) => c.status === "completed" || c.status === "cancelled");

  if (challenges.isLoading) {
    return (
      <div className="space-y-2" aria-busy="true" aria-label="Loading challenges">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="glass-panel h-28 animate-pulse rounded-xl motion-reduce:animate-none"
          />
        ))}
      </div>
    );
  }

  if (challenges.isError) {
    return (
      <div className="glass-panel flex flex-col items-center gap-3 rounded-xl p-6 text-center">
        <p className="text-sm text-muted-foreground">
          Could not load challenges. Please try again.
        </p>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => void challenges.refetch()}
        >
          <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" />
          Retry
        </Button>
      </div>
    );
  }

  return (
    <Tabs defaultValue="open" className="space-y-4">
      <TabsList className="flex w-full flex-wrap">
        <TabsTrigger value="open" className="min-h-10">
          Open ({open.length})
        </TabsTrigger>
        <TabsTrigger value="accepted" className="min-h-10">
          Accepted ({accepted.length})
        </TabsTrigger>
        <TabsTrigger value="history" className="min-h-10">
          Completed &amp; cancelled ({history.length})
        </TabsTrigger>
      </TabsList>

      <TabsContent value="open" className="space-y-3">
        {open.length === 0 ? (
          <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
            No open challenges right now.
          </p>
        ) : (
          open.map((challenge) => (
            <OpenChallengeCard key={challenge.id} challenge={challenge} onChanged={refresh} />
          ))
        )}
      </TabsContent>

      <TabsContent value="accepted" className="space-y-3">
        {accepted.length === 0 ? (
          <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
            No accepted challenges waiting for room details.
          </p>
        ) : (
          accepted.map((challenge) => (
            <OpenChallengeCard key={challenge.id} challenge={challenge} onChanged={refresh} />
          ))
        )}
      </TabsContent>

      <TabsContent value="history" className="space-y-3">
        {history.length === 0 ? (
          <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
            No completed or cancelled challenges yet.
          </p>
        ) : (
          history.map((challenge) => (
            <HistoryChallengeCard key={challenge.id} challenge={challenge} />
          ))
        )}
      </TabsContent>
    </Tabs>
  );
}
