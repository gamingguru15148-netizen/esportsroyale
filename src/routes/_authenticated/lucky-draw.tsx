import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RefreshCw, Ticket, Trophy, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CoinAmount } from "@/components/CoinIcon";
import { LuckyDrawTicketCard } from "@/components/LuckyDrawTicketCard";
import { useProfile, useSession } from "@/hooks/useAuth";
import { getLuckyDraws, joinLuckyDraw } from "@/lib/lucky-draw.functions";
import type { LuckyDrawPlayerView, LuckyDrawStatus } from "@/lib/lucky-draw";

export const Route = createFileRoute("/_authenticated/lucky-draw")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Lucky Draw — Esports Royale" },
      {
        name: "description",
        content:
          "Join Esports Royale lucky draws with Royal Coins, then watch the result video and winner list.",
      },
      { property: "og:title", content: "Lucky Draw — Esports Royale" },
      {
        property: "og:description",
        content: "Pick a ticket, join with Royal Coins and watch the winners revealed.",
      },
    ],
  }),
  component: LuckyDrawPage,
});

const STATUS_ORDER: Record<LuckyDrawStatus, number> = { open: 0, closed: 1, completed: 2 };

const FILTERS: { value: "all" | LuckyDrawStatus; label: string }[] = [
  { value: "all", label: "All draws" },
  { value: "open", label: "Open" },
  { value: "closed", label: "Awaiting" },
  { value: "completed", label: "Results" },
];

function LuckyDrawPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { userId } = useSession();
  const profileQuery = useProfile();
  const profile = profileQuery.data;
  const coinBalance = profile ? profile.coins : profileQuery.isError ? 0 : null;

  const [filter, setFilter] = useState<"all" | LuckyDrawStatus>("all");
  const [joiningDraw, setJoiningDraw] = useState<LuckyDrawPlayerView | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinBusy, setJoinBusy] = useState(false);

  const drawsQuery = useQuery({
    queryKey: ["lucky_draws"],
    queryFn: () => getLuckyDraws(),
    refetchInterval: 15000,
    retry: false,
  });

  const draws = [...(drawsQuery.data ?? [])].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  const filtered = draws.filter((draw) => filter === "all" || draw.status === filter);
  const openCount = draws.filter((draw) => draw.status === "open").length;

  function openJoin(draw: LuckyDrawPlayerView) {
    setJoinError(null);
    setJoiningDraw(draw);
  }

  function closeJoin() {
    if (joinBusy) return;
    setJoiningDraw(null);
    setJoinError(null);
  }

  async function confirmJoin() {
    if (!joiningDraw || joinBusy) return;
    setJoinError(null);
    setJoinBusy(true);
    try {
      const result = await joinLuckyDraw({ data: { drawId: joiningDraw.id } });
      if (!result.ok) {
        setJoinError(result.error);
        void drawsQuery.refetch();
        return;
      }
      const fee = result.fee ?? joiningDraw.entryFee;
      toast.success(
        fee > 0 ? `You're in! ${fee.toLocaleString("en-IN")} Royal Coins deducted.` : "You're in!",
      );
      setJoiningDraw(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["profile"] }),
        queryClient.invalidateQueries({ queryKey: ["lucky_draws"] }),
        queryClient.invalidateQueries({ queryKey: ["wallet_transactions"] }),
      ]);
    } catch {
      setJoinError("Could not join this lucky draw. Check your connection and try again.");
    } finally {
      setJoinBusy(false);
    }
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
              Lucky Draw
            </p>
            <h1 className="mt-1 font-display text-3xl font-black uppercase leading-[0.95] tracking-tight sm:text-4xl">
              Pick a ticket.
              <span className="block text-gold">Watch the reveal.</span>
            </h1>
            <p className="mt-2 max-w-prose text-sm text-muted-foreground sm:text-base">
              Join open draws with Royal Coins. Every result video and winner list lands right here.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="glass-panel inline-flex min-h-11 items-center gap-2 rounded-full px-3.5 py-2">
              <span className="flex flex-col leading-none">
                <span className="font-display text-[9px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  Your balance
                </span>
                {profile ? (
                  <CoinAmount
                    value={profile.coins}
                    className="mt-1 text-sm text-gold"
                    iconClassName="h-4 w-4"
                  />
                ) : (
                  <span className="mt-1 font-display text-sm font-bold tabular-nums text-muted-foreground">
                    {profileQuery.isError ? "—" : "Loading…"}
                  </span>
                )}
              </span>
            </div>
            <button
              type="button"
              aria-label="Refresh lucky draws"
              disabled={drawsQuery.isFetching}
              onClick={() => void drawsQuery.refetch()}
              className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-black bg-secondary text-secondary-foreground shadow-[var(--shadow-button)] transition-[filter,transform] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
            >
              <RefreshCw
                className={`h-4 w-4 ${drawsQuery.isFetching ? "animate-spin motion-reduce:animate-none" : ""}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-black bg-secondary/50 px-3 py-2 text-xs font-semibold text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 text-foreground">
            <Ticket className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {openCount > 0
              ? `${openCount} ${openCount === 1 ? "draw is" : "draws are"} open right now`
              : "No draws open right now"}
          </span>
          <span aria-hidden="true">·</span>
          <span>Entry fees are final once you join.</span>
        </div>
      </header>

      {draws.length > 0 && (
        <div role="group" aria-label="Filter lucky draws" className="flex flex-wrap gap-2">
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

      {drawsQuery.isLoading ? (
        <div className="space-y-4" aria-busy="true">
          <p className="sr-only">Loading lucky draws…</p>
          {[0, 1].map((item) => (
            <div
              key={item}
              className="h-80 animate-pulse rounded-2xl border-2 border-black bg-card/70 motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : drawsQuery.isError ? (
        <div role="alert" className="glass-panel space-y-3 rounded-2xl p-5">
          <h2 className="font-display text-lg font-black uppercase tracking-wide">
            Lucky draws couldn't load
          </h2>
          <p className="text-sm text-muted-foreground">
            Check your connection and try again. Your Royal Coins are safe.
          </p>
          <Button
            type="button"
            variant="glow"
            className="min-h-11"
            onClick={() => void drawsQuery.refetch()}
          >
            <RefreshCw className="h-4 w-4" />
            Try again
          </Button>
        </div>
      ) : draws.length === 0 ? (
        <div className="glass-panel flex flex-col items-center gap-3 rounded-2xl px-5 py-10 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-black bg-card text-accent shadow-[var(--shadow-button)]">
            <Ticket className="h-7 w-7" aria-hidden="true" />
          </span>
          <h2 className="font-display text-xl font-black uppercase tracking-wide">
            No lucky draws live yet
          </h2>
          <p className="max-w-md text-sm text-muted-foreground">
            New draws drop here the moment they open. Entry fees, slots and prizes are shown on
            every ticket before you join.
          </p>
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            onClick={() => navigate({ to: "/rewards" })}
          >
            Back to rewards
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-panel flex flex-col items-center gap-3 rounded-2xl px-5 py-8 text-center">
          <p className="text-sm text-muted-foreground">
            {filter === "open"
              ? "No draws are open right now."
              : filter === "closed"
                ? "No draws are waiting for results."
                : "No results have been announced yet."}
          </p>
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
        <div className="space-y-4">
          {filtered.map((draw) => (
            <LuckyDrawTicketCard
              key={draw.id}
              draw={draw}
              coinBalance={coinBalance}
              currentUserId={userId}
              onJoin={openJoin}
              onAddCoins={() => navigate({ to: "/wallet/topup" })}
            />
          ))}
        </div>
      )}

      <section aria-labelledby="how-lucky-draw-works" className="glass-panel rounded-2xl p-4">
        <h2
          id="how-lucky-draw-works"
          className="font-display text-sm font-black uppercase tracking-wider"
        >
          How lucky draws work
        </h2>
        <ol className="mt-3 grid gap-3 sm:grid-cols-3">
          <li className="flex gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-black bg-primary/15 font-display text-xs font-black text-primary">
              1
            </span>
            <div>
              <p className="font-display text-xs font-bold uppercase tracking-wide">Pick a draw</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Check the entry fee, prize and open slots.
              </p>
            </div>
          </li>
          <li className="flex gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-black bg-primary/15 font-display text-xs font-black text-primary">
              2
            </span>
            <div>
              <p className="font-display text-xs font-bold uppercase tracking-wide">Join once</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Royal Coins are deducted when your slot is confirmed.
              </p>
            </div>
          </li>
          <li className="flex gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-black bg-primary/15 font-display text-xs font-black text-primary">
              3
            </span>
            <div>
              <p className="inline-flex items-center gap-1 font-display text-xs font-bold uppercase tracking-wide">
                <Video className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Watch results
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Winners and the reveal video appear on the draw card.
              </p>
            </div>
          </li>
        </ol>
      </section>

      <Dialog
        open={Boolean(joiningDraw)}
        onOpenChange={(open) => {
          if (!open) closeJoin();
        }}
      >
        <DialogContent className="max-h-[90dvh] w-[calc(100vw-1rem)] max-w-md overflow-y-auto p-4 sm:p-6">
          {joiningDraw && (
            <>
              <DialogHeader>
                <p className="inline-flex items-center gap-1.5 font-display text-[11px] font-bold uppercase tracking-[0.18em] text-accent">
                  <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                  Confirm entry
                </p>
                <DialogTitle className="break-words font-display text-xl font-black leading-tight tracking-tight">
                  {joiningDraw.title}
                </DialogTitle>
                <DialogDescription>
                  Your slot is reserved as soon as you confirm. One entry per player.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-2 rounded-xl border-2 border-black bg-secondary/60 p-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Entry fee</span>
                  <CoinAmount
                    value={joiningDraw.entryFee}
                    className={joiningDraw.entryFee > 0 ? "text-gold" : "text-foreground"}
                    iconClassName="h-4 w-4"
                  />
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-dashed border-black/40 pt-2">
                  <span className="text-muted-foreground">Balance after joining</span>
                  <CoinAmount
                    value={Math.max(0, (profile?.coins ?? 0) - joiningDraw.entryFee)}
                    className="text-foreground"
                    iconClassName="h-4 w-4"
                  />
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-dashed border-black/40 pt-2">
                  <span className="text-muted-foreground">Prize pool</span>
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-right font-display text-xs font-bold text-foreground">
                    <Trophy className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden="true" />
                    <span className="truncate">
                      {joiningDraw.prizes.map((prize) => prize.name).join(", ") || "TBA"}
                    </span>
                  </span>
                </div>
              </div>

              {joinError && (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive"
                >
                  {joinError}
                </p>
              )}

              <p className="text-xs leading-relaxed text-muted-foreground">
                Entry fees are spent immediately and cannot be refunded. Winners are announced on
                this page with a result video and winner list.
              </p>

              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-11"
                  disabled={joinBusy}
                  onClick={closeJoin}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="glow"
                  className="min-h-11"
                  disabled={joinBusy}
                  onClick={() => void confirmJoin()}
                >
                  {joinBusy
                    ? "Joining…"
                    : joiningDraw.entryFee > 0
                      ? `Confirm · ${joiningDraw.entryFee.toLocaleString("en-IN")} Royal Coins`
                      : "Confirm free entry"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
