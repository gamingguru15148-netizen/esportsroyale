import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession, useProfile } from "@/hooks/useAuth";
import { joinTournament } from "@/lib/app.functions";
import { CoinAmount } from "@/components/CoinIcon";
import { TournamentCard } from "@/components/TournamentCard";
import { Button } from "@/components/ui/button";
import { GameIdentityForm } from "@/components/GameIdentityForm";
import { hasGameIdentity } from "@/lib/account-validation";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { getTournamentState } from "@/lib/tournament-state";
import {
  MATCH_TYPE_FILTERS,
  toggleMatchTypeFilter,
  tournamentMatchesFilters,
  type MatchType,
} from "@/lib/tournament-filters";

export const Route = createFileRoute("/_authenticated/play_/tournaments")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Tournaments — Esports Royale" },
      {
        name: "description",
        content: "Join live and upcoming Free Fire BR, Clash Squad and Lone Wolf matches.",
      },
      { property: "og:title", content: "Tournaments — Esports Royale" },
      { property: "og:description", content: "Join live and upcoming Free Fire tournaments." },
    ],
  }),
  component: PlayPage,
});

function PlayPage() {
  const { userId } = useSession();
  const { data: profile } = useProfile();
  const queryClient = useQueryClient();
  const [setupTarget, setSetupTarget] = useState<{ id: string; title: string; fee: number } | null>(
    null,
  );
  const [joining, setJoining] = useState<string | null>(null);
  const [joinTarget, setJoinTarget] = useState<{ id: string; title: string; fee: number } | null>(
    null,
  );
  const [matchFilters, setMatchFilters] = useState<Set<MatchType>>(() => new Set());
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const tournaments = useQuery({
    queryKey: ["tournaments", "open"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tournaments")
        .select(
          "id, title, game, map, mode, team_mode, match_type, entry_fee, prize_pool, per_kill, survival_payouts, custom_description, total_slots, start_time, status, registration_closes_at",
        )
        .in("status", ["upcoming", "live", "completed", "cancelled"])
        .order("start_time", { ascending: true });
      if (!error) return data;
      const missingColumn = error.code === "42703" || /does not exist/i.test(error.message);
      if (!missingColumn) throw error;
      const legacy = await supabase
        .from("tournaments")
        .select(
          "id, title, game, map, mode, entry_fee, prize_pool, per_kill, total_slots, start_time, status, registration_closes_at",
        )
        .in("status", ["upcoming", "live", "completed", "cancelled"])
        .order("start_time", { ascending: true });
      if (legacy.error) throw legacy.error;
      return (legacy.data ?? []).map((row) => ({
        ...row,
        team_mode: "solo",
        match_type: "survival",
        survival_payouts: [],
        custom_description: null,
      }));
    },
  });

  const entries = useQuery({
    queryKey: ["entries", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      if (!userId) return [];
      const { data, error } = await supabase
        .from("tournament_entries")
        .select("tournament_id, user_id");
      if (error) throw error;
      return data;
    },
  });

  const allEntries = entries.data ?? [];
  const joinedIds = new Set(
    allEntries.filter((e) => e.user_id === userId).map((e) => e.tournament_id),
  );
  const takenByTournament = new Map<string, number>();
  for (const entry of allEntries) {
    takenByTournament.set(
      entry.tournament_id,
      (takenByTournament.get(entry.tournament_id) ?? 0) + 1,
    );
  }

  const stateOrder = { join: 0, registration_closed: 1, joined: 1, live: 2, finished: 3 } as const;
  const list = (tournaments.data ?? [])
    .filter((t) => tournamentMatchesFilters(t.match_type, matchFilters))
    .map((t) => ({
      tournament: t,
      taken: takenByTournament.get(t.id) ?? 0,
      state: getTournamentState(t, {
        joined: joinedIds.has(t.id),
        slotsFull: t.total_slots > 0 && (takenByTournament.get(t.id) ?? 0) >= t.total_slots,
        now,
      }),
    }))
    .sort(
      (a, b) =>
        stateOrder[a.state] - stateOrder[b.state] ||
        Date.parse(a.tournament.start_time) - Date.parse(b.tournament.start_time),
    );

  async function confirmJoin(target = joinTarget) {
    if (!target || joining) return;
    const match = tournaments.data?.find((item) => item.id === target.id);
    if (match) {
      const taken = takenByTournament.get(match.id) ?? 0;
      const state = getTournamentState(match, {
        joined: joinedIds.has(match.id),
        slotsFull: match.total_slots > 0 && taken >= match.total_slots,
        now: Date.now(),
      });
      if (state !== "join") {
        toast.error("Registration is closed for this match.");
        setJoinTarget(null);
        queryClient.invalidateQueries();
        return;
      }
    }
    setJoining(target.id);
    try {
      const res = await joinTournament({ data: { tournamentId: target.id } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Slot locked. Room details unlock before the match.");
      setJoinTarget(null);
      queryClient.invalidateQueries();
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setJoining(null);
    }
  }

  return (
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
            <span className="text-muted-foreground"> / Tournaments</span>
          </p>
          <h1 className="font-display text-2xl font-black tracking-wide sm:text-3xl">
            Tournaments
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Join matches created by Royale admins.
          </p>
        </div>
        <Link
          to="/wallet"
          aria-label="Open Wallet"
          className="flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-black bg-muted px-3.5 py-1.5 shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CoinAmount value={profile?.coins} className="text-sm text-accent" />
        </Link>
      </div>

      <div
        role="group"
        aria-label="Filter tournaments by match type"
        className="flex flex-wrap gap-2"
      >
        {[{ key: "all" as const, label: "All" }, ...MATCH_TYPE_FILTERS].map((filter) => {
          const active =
            filter.key === "all" ? matchFilters.size === 0 : matchFilters.has(filter.key);
          return (
            <button
              key={filter.key}
              type="button"
              aria-pressed={active}
              onClick={() => setMatchFilters((prev) => toggleMatchTypeFilter(prev, filter.key))}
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

      <div className="space-y-3">
        {tournaments.isLoading && (
          <>
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-48 w-full" />
          </>
        )}
        {tournaments.isError && (
          <div className="glass-panel space-y-3 rounded-xl p-6 text-center">
            <p className="text-sm text-muted-foreground">
              Couldn't load matches. Check your connection.
            </p>
            <Button variant="outline" size="sm" onClick={() => tournaments.refetch()}>
              <RefreshCw className="h-4 w-4" /> Retry
            </Button>
          </div>
        )}
        {!tournaments.isLoading && !tournaments.isError && list.length === 0 && (
          <p className="glass-panel rounded-xl p-6 text-center text-sm font-semibold text-foreground">
            No challenges/tournaments are Live.
          </p>
        )}
        {list.map(({ tournament: t, taken, state }) => (
          <TournamentCard
            key={t.id}
            tournament={t}
            joined={joinedIds.has(t.id)}
            takenSlots={taken}
            now={now}
            joining={joining === t.id}
            onJoin={() => {
              const target = { id: t.id, title: t.title, fee: t.entry_fee };
              if (hasGameIdentity(profile)) setJoinTarget(target);
              else setSetupTarget(target);
            }}
          />
        ))}
      </div>

      <Dialog open={Boolean(joinTarget)} onOpenChange={(open) => !open && setJoinTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enter Match · {joinTarget?.title}</DialogTitle>
            <DialogDescription>
              {joinTarget?.fee ? (
                <span className="inline-flex flex-wrap items-center gap-1">
                  <CoinAmount value={joinTarget.fee} iconClassName="h-3.5 w-3.5" /> Royal Coins will
                  be deducted from your wallet.
                </span>
              ) : (
                "Free entry."
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border border-black bg-muted p-3 text-sm ring-1 ring-inset ring-[#65AFFF]/25">
            <p className="font-display font-bold">{profile?.game_name}</p>
            <p className="text-xs text-muted-foreground tabular-nums">UID {profile?.game_uid}</p>
          </div>
          <DialogFooter>
            <Button variant="glow" onClick={() => confirmJoin()} disabled={Boolean(joining)}>
              {joining ? "Entering…" : "Confirm Entry"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(setupTarget)} onOpenChange={(open) => !open && setSetupTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Free Fire Details</DialogTitle>
            <DialogDescription>
              Enter your Game UID and in-game name to lock this slot. Edit anytime in Profile.
            </DialogDescription>
          </DialogHeader>
          <GameIdentityForm
            uid={profile?.game_uid ?? ""}
            name={profile?.game_name ?? ""}
            label={
              <>
                Save &amp; Enter ·{" "}
                <CoinAmount value={setupTarget?.fee ?? 0} iconClassName="h-4 w-4" /> Royal Coins
              </>
            }
            onSaved={async () => {
              const target = setupTarget;
              setSetupTarget(null);
              await confirmJoin(target);
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
