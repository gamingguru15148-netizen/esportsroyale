import { useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Crosshair, Loader2, Plus, RefreshCw, Swords } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CoinAmount } from "@/components/CoinIcon";
import { CreateChallengeWizard } from "@/components/CreateChallengeWizard";
import { useSession } from "@/hooks/useAuth";
import { cancelChallenge, joinChallenge } from "@/lib/app.functions";
import { challengePlayerCount, formatCoins, newIdempotencyKey, type ChallengeRow } from "@/lib/challenge";
import {
  CHALLENGE_FILTERS,
  challengeMatchesFilters,
  toggleChallengeFilter,
  type ChallengeFilterKey,
} from "@/lib/challenge-filters";

export const Route = createFileRoute("/_authenticated/play_/challenges")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Challenges — Esports Royale" },
      {
        name: "description",
        content: "Post a Clash Squad or Lone Wolf challenge in Royal Coins and name your prize.",
      },
      { property: "og:title", content: "Challenges — Esports Royale" },
      { property: "og:description", content: "Create a duel in under a minute. Winner takes 90% of the entry-fee pot." },
    ],
  }),
  component: ChallengesPage,
});

const EYEBROW = "text-[11px] font-semibold uppercase tracking-[0.2em] text-primary";

function ChallengeLobbyCard({
  challenge,
  userId,
  participantCount,
  joined,
  joining,
  cancelling,
  onJoin,
  onCancel,
}: {
  challenge: ChallengeRow;
  userId: string | null;
  participantCount: number;
  joined: boolean;
  joining: boolean;
  cancelling: boolean;
  onJoin: () => void;
  onCancel: () => void;
}) {
  const capacity = challengePlayerCount(challenge.format);
  const isCreator = userId !== null && challenge.creator_id === userId;
  const full = participantCount >= capacity;
  const canJoin = challenge.status === "open" && !full && !joined && !isCreator;

  return (
    <article className="relative flex flex-col overflow-hidden rounded-[var(--radius)] border border-border bg-card p-4 shadow-[var(--shadow-card)] transition-[transform,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-primary/40 motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:p-5">
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-primary/70"
        aria-hidden="true"
      />
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-success/15 px-2.5 py-1 text-[11px] font-black uppercase tracking-[0.14em] text-success">
          <span className="relative flex h-2 w-2" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-70 motion-reduce:hidden" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
          </span>
          LIVE
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-1 text-xs font-bold text-primary">
          <Swords className="h-3.5 w-3.5" aria-hidden="true" />
          {challenge.mode.toUpperCase()}
        </span>
        <span className="rounded-full border border-border bg-secondary px-2.5 py-1 text-xs font-bold text-foreground">
          {challenge.format}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-1 text-xs font-semibold text-muted-foreground">
          <Crosshair className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          {challenge.headshot_only ? "Headshot" : "No Headshot"}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-border bg-secondary/40 p-3">
          <dt className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Entry
          </dt>
          <dd className="mt-1">
            <CoinAmount
              value={challenge.entry_fee}
              className="text-base text-foreground"
              iconClassName="h-4 w-4"
            />
          </dd>
        </div>
        <div className="rounded-xl border border-primary/35 bg-primary/10 p-3">
          <dt className="text-[10px] font-semibold uppercase tracking-[0.16em] text-primary">
            Prize
          </dt>
          <dd className="mt-1">
            <CoinAmount
              value={challenge.prize}
              className="text-base text-primary"
              iconClassName="h-4 w-4"
            />
          </dd>
        </div>
      </dl>

      <div className="mt-4">
        {isCreator ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full border-destructive/50 text-destructive ring-destructive/20 hover:bg-destructive/10"
            onClick={onCancel}
            disabled={cancelling}
          >
            {cancelling ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {cancelling ? "Cancelling…" : "Cancel challenge"}
          </Button>
        ) : (
          <Button
            type="button"
            className="h-11 w-full"
            onClick={onJoin}
            disabled={!canJoin || joining}
          >
            {joining ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {joining
              ? "Joining…"
              : joined
                ? "Joined"
                : full
                  ? "Challenge full"
                  : `Join for ${formatCoins(challenge.entry_fee)} Royal Coins`}
          </Button>
        )}
      </div>
    </article>
  );
}

function ChallengesPage() {
  const [wizardOpen, setWizardOpen] = useState(false);
  const [filters, setFilters] = useState<Set<ChallengeFilterKey>>(new Set());
  const { userId } = useSession();
  const queryClient = useQueryClient();
  const joinKeys = useRef<Record<string, string>>({});
  const cancelKeys = useRef<Record<string, string>>({});
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const challenges = useQuery({
    queryKey: ["challenges", "open"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("challenges")
        .select("id, creator_id, mode, format, headshot_only, entry_fee, prize, status, created_at")
        .eq("status", "open")
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as ChallengeRow[];
    },
  });

  const list = challenges.data ?? [];
  const filteredList = list.filter((challenge) => challengeMatchesFilters(challenge, filters));
  const challengeIds = list.map((challenge) => challenge.id);

  const participants = useQuery({
    queryKey: ["challenge-participants", challengeIds],
    enabled: challengeIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("challenge_participants")
        .select("challenge_id, user_id, refunded_at")
        .in("challenge_id", challengeIds);
      if (error) throw error;
      return (data ?? []) as Array<{
        challenge_id: string;
        user_id: string;
        refunded_at: string | null;
      }>;
    },
  });

  const participantRows = participants.data ?? [];

  const handleJoin = async (challenge: ChallengeRow) => {
    const key = joinKeys.current[challenge.id] ?? newIdempotencyKey();
    joinKeys.current[challenge.id] = key;
    setJoiningId(challenge.id);
    try {
      const result = await joinChallenge({
        data: { challengeId: challenge.id, idempotencyKey: key },
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      delete joinKeys.current[challenge.id];
      toast.success(
        result.duplicate
          ? "You already joined this challenge."
          : `Joined! ${formatCoins(result.prize ?? challenge.prize)} Royal Coins prize pool.`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["challenges", "open"] }),
        queryClient.invalidateQueries({ queryKey: ["challenge-participants"] }),
        queryClient.invalidateQueries({ queryKey: ["profile"] }),
      ]);
    } catch {
      toast.error("Could not join this challenge. Check your connection and try again.");
    } finally {
      setJoiningId(null);
    }
  };

  const handleCancel = async (challenge: ChallengeRow) => {
    const key = cancelKeys.current[challenge.id] ?? newIdempotencyKey();
    cancelKeys.current[challenge.id] = key;
    setCancellingId(challenge.id);
    try {
      const result = await cancelChallenge({
        data: { challengeId: challenge.id, idempotencyKey: key, reason: "Cancelled by creator" },
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      delete cancelKeys.current[challenge.id];
      toast.success(
        result.duplicate
          ? "This challenge was already cancelled."
          : `Challenge cancelled. Refunded ${formatCoins(result.refundedTotal)} Royal Coins to ${result.refundedCount} player${result.refundedCount === 1 ? "" : "s"}.`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["challenges", "open"] }),
        queryClient.invalidateQueries({ queryKey: ["challenge-participants"] }),
        queryClient.invalidateQueries({ queryKey: ["profile"] }),
      ]);
    } catch {
      toast.error("Could not cancel this challenge. Check your connection and try again.");
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="midnight-lobby relative -mx-4 -mt-6 min-h-[calc(100vh-4.5rem)] bg-background px-4 pb-14 pt-4 text-foreground sm:px-6">
      <div className="mx-auto w-full max-w-3xl space-y-7">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/play"
            className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Play
          </Link>
          <Button
            type="button"
            size="lg"
            className="h-12 border-primary ring-primary/40"
            onClick={() => setWizardOpen(true)}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create Challenge
          </Button>
        </div>

        <div
          role="group"
          aria-label="Filter challenges"
          className="flex flex-wrap gap-2"
        >
          {CHALLENGE_FILTERS.map((filter) => {
            const active = filter.key === "all" ? filters.size === 0 : filters.has(filter.key);
            return (
              <button
                key={filter.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilters((current) => toggleChallengeFilter(current, filter.key))}
                className={
                  active
                    ? "inline-flex min-h-11 items-center rounded-full border border-primary bg-primary px-4 text-sm font-bold text-primary-foreground shadow-[var(--shadow-button)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.97] motion-reduce:transition-none"
                    : "inline-flex min-h-11 items-center rounded-full border border-border bg-secondary px-4 text-sm font-semibold text-foreground transition-colors duration-150 hover:border-primary/50 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.97] motion-reduce:transition-none"
                }
              >
                {filter.label}
              </button>
            );
          })}
        </div>

        <section className="relative overflow-hidden rounded-[var(--radius)] border border-border bg-[var(--gradient-surface)] p-5 shadow-[var(--shadow-card)] sm:p-7">
          <div
            className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-primary/20 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative space-y-3">
            <p className={EYEBROW}>Royal Coins League</p>
            <h1 className="max-w-md font-display text-3xl font-black leading-[1.05] tracking-tight text-white sm:text-5xl">
              Prize up. Clock&apos;s running.
            </h1>
            <p className="max-w-[52ch] text-sm leading-relaxed text-muted-foreground sm:text-base">
              Post a Clash Squad or Lone Wolf duel, set your entry fee in Royal Coins,
              and let the lobby send you a rival. Winner takes 90% of the pot.
            </p>
            <ul className="flex flex-wrap gap-2 pt-1 text-xs font-semibold text-foreground">
              <li className="rounded-full border border-border bg-secondary/60 px-3 py-1.5">
                4 quick steps
              </li>
              <li className="rounded-full border border-border bg-secondary/60 px-3 py-1.5">
                From 5 Royal Coins
              </li>
              <li className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1.5 text-primary">
                90% prize pool
              </li>
            </ul>
          </div>
        </section>

        <section aria-labelledby="open-challenges-heading" className="space-y-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className={EYEBROW}>Live lobby</p>
              <h2
                id="open-challenges-heading"
                className="mt-1 font-display text-xl font-black tracking-tight text-white sm:text-2xl"
              >
                Open challenges
              </h2>
            </div>
            {challenges.isSuccess ? (
              <span className="pb-1 text-xs font-medium tabular-nums text-muted-foreground">
                {filteredList.length === 0
                  ? "None waiting"
                  : `${filteredList.length} waiting`}
              </span>
            ) : null}
          </div>

          {challenges.isLoading ? (
            <div className="grid gap-3 sm:grid-cols-2" aria-label="Loading challenges">
              {[0, 1].map((item) => (
                <div
                  key={item}
                  className="space-y-4 rounded-[var(--radius)] border border-border bg-card p-4 sm:p-5"
                >
                  <div className="flex gap-2">
                    <Skeleton className="h-6 w-28" />
                    <Skeleton className="h-6 w-14" />
                  </div>
                  <Skeleton className="h-7 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                  <div className="grid grid-cols-2 gap-2">
                    <Skeleton className="h-16 w-full" />
                    <Skeleton className="h-16 w-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {challenges.isError ? (
            <div
              role="alert"
              className="flex flex-col items-start gap-3 rounded-[var(--radius)] border border-destructive/40 bg-destructive/10 p-5"
            >
              <p className="font-display text-sm font-bold text-foreground">
                Couldn&apos;t load open challenges.
              </p>
              <p className="text-sm text-muted-foreground">
                Check your connection and try again.
              </p>
              <Button
                type="button"
                variant="outline"
                className="h-11 border-border ring-border/60"
                onClick={() => challenges.refetch()}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Retry
              </Button>
            </div>
          ) : null}

          {challenges.isSuccess && list.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-[var(--radius)] border border-dashed border-border bg-card/70 px-5 py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/15 text-primary">
                <Swords className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <p className="font-display text-lg font-extrabold text-white">
                  No open challenges yet
                </p>
                <p className="mx-auto max-w-[40ch] text-sm text-muted-foreground">
                  Be the first in the lobby. Post a duel and set the prize you want to play for.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="mt-1 h-12 border-primary/50 text-primary ring-primary/30 hover:bg-primary/10"
                onClick={() => setWizardOpen(true)}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create Challenge
              </Button>
            </div>
          ) : null}

          {challenges.isSuccess && list.length > 0 && filteredList.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-[var(--radius)] border border-dashed border-border bg-card/70 px-5 py-8 text-center">
              <p className="font-display text-base font-extrabold text-white">
                No challenges match these filters
              </p>
              <p className="max-w-[40ch] text-sm text-muted-foreground">
                Clear the filters to see every open duel in the lobby.
              </p>
              <Button
                type="button"
                variant="outline"
                className="h-11 border-primary/50 text-primary ring-primary/30 hover:bg-primary/10"
                onClick={() => setFilters(new Set())}
              >
                Show all challenges
              </Button>
            </div>
          ) : null}

          {challenges.isSuccess && filteredList.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {filteredList.map((challenge) => {
                const rows = participantRows.filter(
                  (row) => row.challenge_id === challenge.id && row.refunded_at === null,
                );
                return (
                  <ChallengeLobbyCard
                    key={challenge.id}
                    challenge={challenge}
                    userId={userId}
                    participantCount={rows.length}
                    joined={rows.some((row) => row.user_id === userId)}
                    joining={joiningId === challenge.id}
                    cancelling={cancellingId === challenge.id}
                    onJoin={() => void handleJoin(challenge)}
                    onCancel={() => void handleCancel(challenge)}
                  />
                );
              })}
            </div>
          ) : null}
        </section>
      </div>

      <CreateChallengeWizard
        open={wizardOpen}
        onOpenChange={setWizardOpen}
        onCreated={(challenge) => {
          queryClient.setQueryData<ChallengeRow[]>(["challenges", "open"], (current) => [
            challenge,
            ...(current ?? []).filter((item) => item.id !== challenge.id),
          ]);
          queryClient.invalidateQueries({ queryKey: ["challenges", "open"] });
        }}
      />
    </div>
  );
}
