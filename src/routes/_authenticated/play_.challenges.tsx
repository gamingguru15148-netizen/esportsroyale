import { useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Crosshair, KeyRound, Loader2, Plus, RefreshCw, Swords } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CoinAmount } from "@/components/CoinIcon";
import { CreateChallengeWizard } from "@/components/CreateChallengeWizard";
import { useProfile, useSession } from "@/hooks/useAuth";
import { cancelChallenge, joinChallenge } from "@/lib/app.functions";
import {
  challengePlayerCount,
  formatCoins,
  newIdempotencyKey,
  type ChallengeRow,
} from "@/lib/challenge";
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
      {
        property: "og:description",
        content: "Create a duel in under a minute. Winner takes 90% of the entry-fee pot.",
      },
    ],
  }),
  component: ChallengesPage,
});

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

type MyChallengeRow = ChallengeRow & {
  room: {
    room_id: string;
    room_password: string;
    updated_at: string;
  } | null;
};

function ChallengesPage() {
  const [wizardOpen, setWizardOpen] = useState(false);
  const [filters, setFilters] = useState<Set<ChallengeFilterKey>>(new Set());
  const { userId } = useSession();
  const { data: profile } = useProfile();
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

  const myChallenges = useQuery({
    queryKey: ["challenges", "mine", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data: participantData, error: participantError } = await supabase
        .from("challenge_participants")
        .select("challenge_id")
        .eq("user_id", userId!)
        .is("refunded_at", null);
      if (participantError) throw participantError;
      const joinedIds = [
        ...new Set((participantData ?? []).map((row) => row.challenge_id as string)),
      ];
      if (joinedIds.length === 0) return [] as MyChallengeRow[];
      const { data: challengeData, error: challengeError } = await supabase
        .from("challenges")
        .select("id, creator_id, mode, format, headshot_only, entry_fee, prize, status, created_at")
        .in("id", joinedIds)
        .eq("status", "accepted")
        .order("created_at", { ascending: false });
      if (challengeError) throw challengeError;
      const rows = (challengeData ?? []) as ChallengeRow[];
      if (rows.length === 0) return [] as MyChallengeRow[];
      const { data: roomData, error: roomError } = await supabase
        .from("challenge_room_details")
        .select("challenge_id, room_id, room_password, updated_at")
        .in(
          "challenge_id",
          rows.map((row) => row.id),
        );
      if (roomError) throw roomError;
      const rooms = new Map(
        (roomData ?? []).map((room) => [
          room.challenge_id,
          {
            room_id: room.room_id,
            room_password: room.room_password,
            updated_at: room.updated_at,
          },
        ]),
      );
      return rows.map((row) => ({ ...row, room: rooms.get(row.id) ?? null }));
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
        queryClient.invalidateQueries({ queryKey: ["challenges", "mine"] }),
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
        queryClient.invalidateQueries({ queryKey: ["challenges", "mine"] }),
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
    <div>
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
              <Link
                to="/play"
                className="inline-flex min-h-11 items-center gap-1 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft className="h-4 w-4" strokeWidth={3} aria-hidden="true" /> Play
              </Link>
              <span className="text-muted-foreground"> / Challenges</span>
            </p>
            <h1 className="font-display text-2xl font-black tracking-wide sm:text-3xl">
              Challenges
            </h1>
          </div>
          <Link
            to="/wallet"
            aria-label="Open Wallet"
            className="flex min-h-11 shrink-0 items-center rounded-full border border-black bg-muted px-3.5 shadow-[var(--shadow-button)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CoinAmount value={profile?.coins} className="text-sm text-accent" />
          </Link>
        </div>
        <Button type="button" size="lg" className="h-12 w-full" onClick={() => setWizardOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create Challenge
        </Button>

        <div role="group" aria-label="Filter challenges" className="flex flex-wrap gap-2">
          {CHALLENGE_FILTERS.map((filter) => {
            const active = filter.key === "all" ? filters.size === 0 : filters.has(filter.key);
            return (
              <button
                key={filter.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilters((current) => toggleChallengeFilter(current, filter.key))}
                className={`inline-flex min-h-11 items-center justify-center rounded-full border border-black px-4 font-display text-xs font-bold uppercase tracking-widest shadow-[var(--shadow-button)] ring-1 ring-inset transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-px motion-reduce:transition-none ${
                  active
                    ? "bg-primary text-primary-foreground ring-black"
                    : "bg-muted text-muted-foreground ring-[#65AFFF]/25 hover:bg-surface hover:text-foreground"
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>

        {myChallenges.isError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius)] border border-destructive/40 bg-destructive/10 p-4"
          >
            <p className="text-sm text-foreground">
              Couldn&apos;t load your accepted challenge room details.
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-11 border-border ring-border/60"
              onClick={() => myChallenges.refetch()}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry
            </Button>
          </div>
        ) : null}

        {myChallenges.data && myChallenges.data.length > 0 ? (
          <section aria-labelledby="my-challenges-heading" className="space-y-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2
                  id="my-challenges-heading"
                  className="font-display text-xl font-black tracking-tight sm:text-2xl"
                >
                  Accepted challenges
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Room ID and password are visible only to players who joined.
                </p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {myChallenges.data.map((challenge) => (
                <article
                  key={challenge.id}
                  className="space-y-4 rounded-[var(--radius)] border border-primary/35 bg-card p-4 shadow-[var(--shadow-card)] sm:p-5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-1 text-[11px] font-black uppercase tracking-[0.14em] text-primary">
                      Accepted
                    </span>
                    <span className="rounded-full border border-border bg-secondary px-2.5 py-1 text-xs font-bold text-foreground">
                      {challenge.mode.toUpperCase()} · {challenge.format}
                    </span>
                    <span className="rounded-full border border-border bg-secondary px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                      {challenge.headshot_only ? "Headshot" : "No Headshot"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      Prize <CoinAmount value={challenge.prize} className="text-accent" />
                    </span>
                    <span>
                      Entry{" "}
                      <span className="font-semibold tabular-nums text-foreground">
                        {formatCoins(challenge.entry_fee)}
                      </span>{" "}
                      Royal Coins
                    </span>
                  </div>
                  {challenge.room ? (
                    <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
                      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                        Room details
                      </p>
                      <dl className="mt-3 grid grid-cols-2 gap-3">
                        <div className="min-w-0">
                          <dt className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                            Room ID
                          </dt>
                          <dd className="mt-1 break-all font-mono text-sm font-bold text-foreground">
                            {challenge.room.room_id}
                          </dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                            Password
                          </dt>
                          <dd className="mt-1 break-all font-mono text-sm font-bold text-foreground">
                            {challenge.room.room_password}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  ) : (
                    <p className="rounded-xl border border-dashed border-border bg-secondary/40 px-3 py-3 text-sm text-muted-foreground">
                      Room ID and password will appear here once the admin shares them.
                    </p>
                  )}
                </article>
              ))}
            </div>
          </section>
        ) : null}

        <section aria-labelledby="open-challenges-heading" className="space-y-4">
          <div className="flex items-end justify-between gap-3">
            <h2
              id="open-challenges-heading"
              className="font-display text-xl font-black tracking-tight sm:text-2xl"
            >
              Open challenges
            </h2>
            {challenges.isSuccess ? (
              <span className="pb-1 text-xs font-medium tabular-nums text-muted-foreground">
                {filteredList.length === 0 ? "None waiting" : `${filteredList.length} waiting`}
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
              <p className="text-sm text-muted-foreground">Check your connection and try again.</p>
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
              <p className="font-display text-lg font-extrabold text-white">
                No challenges/tournaments are Live.
              </p>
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
          queryClient.invalidateQueries({ queryKey: ["challenges", "mine"] });
        }}
      />
    </div>
  );
}
