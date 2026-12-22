import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession, useProfile } from "@/hooks/useAuth";
import { joinTournament } from "@/lib/app.functions";
import { CoinAmount } from "@/components/CoinIcon";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { formatDateTime } from "@/lib/format";
import { Swords, Users, Skull, MapPin, Check, RefreshCw } from "lucide-react";

export const Route = createFileRoute("/_authenticated/play_/tournaments")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Play — Esports Royale" },
      { name: "description", content: "Join live and upcoming Free Fire BR, Clash Squad and Lone Wolf matches." },
      { property: "og:title", content: "Play — Esports Royale" },
      { property: "og:description", content: "Join live and upcoming Free Fire tournaments." },
    ],
  }),
  component: PlayPage,
});

const MODES = [
  { key: "all", label: "All" },
  { key: "BR", label: "BR" },
  { key: "CS", label: "CS" },
  { key: "LW", label: "LW" },
] as const;

function PlayPage() {
  const { userId } = useSession();
  const { data: profile } = useProfile();
  const queryClient = useQueryClient();
  const [setupTarget, setSetupTarget] = useState<{ id: string; title: string; fee: number } | null>(null);
  const [joining, setJoining] = useState<string | null>(null);
  const [joinTarget, setJoinTarget] = useState<{ id: string; title: string; fee: number } | null>(null);
  const [mode, setMode] = useState<(typeof MODES)[number]["key"]>("all");

  const tournaments = useQuery({
    queryKey: ["tournaments", "open"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tournaments")
        .select("id, title, game, map, mode, entry_fee, prize_pool, per_kill, total_slots, start_time, status, registration_closes_at, rules")
        .in("status", ["upcoming", "live"])
        .order("start_time", { ascending: true });
      if (error) throw error;
      return data;
    },
  });

  const entries = useQuery({
    queryKey: ["entries", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      if (!userId) return [];
      const { data, error } = await supabase
        .from("tournament_entries")
        .select("tournament_id")
        .eq("user_id", userId);
      if (error) throw error;
      return data;
    },
  });

  const joinedIds = new Set((entries.data ?? []).map((e) => e.tournament_id));
  const list = (tournaments.data ?? []).filter((t) => mode === "all" || t.mode === mode);

  async function confirmJoin(target = joinTarget) {
    if (!target || joining) return;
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
              className="inline-flex min-h-11 items-center transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Play
            </Link>
            <span className="text-muted-foreground"> / Tournaments</span>
          </p>
          <h1 className="font-display text-2xl font-black tracking-wide sm:text-3xl">Tournaments</h1>
          <p className="mt-1 text-sm text-muted-foreground">Join matches created by Royale admins.</p>
        </div>
        <Link
          to="/wallet"
          aria-label="Open Wallet"
          className="flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-black bg-muted px-3.5 py-1.5 shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CoinAmount value={profile?.coins} className="text-sm text-accent" />
        </Link>
      </div>

      <div className="grid grid-cols-4 gap-1 rounded-lg border border-black bg-muted p-1 shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            aria-pressed={mode === m.key}
            onClick={() => setMode(m.key)}
            className={`min-h-11 rounded-md px-2 font-display text-xs font-bold uppercase tracking-widest transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              mode === m.key
                ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                : "text-muted-foreground hover:bg-white/10 hover:text-foreground"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {tournaments.isLoading && <><Skeleton className="h-48 w-full" /><Skeleton className="h-48 w-full" /></>}
        {tournaments.isError && (
          <div className="glass-panel space-y-3 rounded-xl p-6 text-center">
            <p className="text-sm text-muted-foreground">Couldn't load matches. Check your connection.</p>
            <Button variant="outline" size="sm" onClick={() => tournaments.refetch()}>
              <RefreshCw className="h-4 w-4" /> Retry
            </Button>
          </div>
        )}
        {!tournaments.isLoading && !tournaments.isError && list.length === 0 && (
          <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
            No open matches in this mode. Check back shortly.
          </p>
        )}
        {list.map((t) => {
          const joined = joinedIds.has(t.id);
          return (
            <article key={t.id} className="glass-panel rounded-xl p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-bold">{t.title}</h2>
                    <Badge variant={t.status === "live" ? "destructive" : "secondary"}>
                      {t.status === "live" ? "LIVE" : "UPCOMING"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    FREE FIRE{t.mode ? ` · ${t.mode}` : ""} · {formatDateTime(t.start_time)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Prize Pool</p>
                  <CoinAmount value={t.prize_pool} className="text-accent" />
                </div>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <Stat icon={Swords} label="Entry" value={<CoinAmount value={t.entry_fee} iconClassName="h-3.5 w-3.5" />} />
                <Stat icon={Skull} label="Per Kill" value={<CoinAmount value={t.per_kill} iconClassName="h-3.5 w-3.5" />} />
                <Stat icon={Users} label="Slots" value={<span className="tabular-nums">{t.total_slots}</span>} />
              </div>

              {t.map && (
                <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5 text-primary" /> {t.map}
                </p>
              )}

              <div className="mt-4">
                {joined ? (
                  <Button variant="secondary" className="w-full text-success" disabled>
                    <Check className="h-4 w-4" /> Registered
                  </Button>
                ) : (
                  <Button
                    variant="glow"
                    className="w-full"
                    disabled={joining === t.id}
                    onClick={() => { const target = { id: t.id, title: t.title, fee: t.entry_fee }; if (hasGameIdentity(profile)) setJoinTarget(target); else setSetupTarget(target); }}
                  >
                    {joining === t.id ? (
                      "Entering…"
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        Enter Match · <CoinAmount value={t.entry_fee} iconClassName="h-4 w-4" /> Royal Coins
                      </span>
                    )}
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      <Dialog open={Boolean(joinTarget)} onOpenChange={(open) => !open && setJoinTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enter Match · {joinTarget?.title}</DialogTitle>
            <DialogDescription>
              {joinTarget?.fee ? (
                <span className="inline-flex flex-wrap items-center gap-1">
                  <CoinAmount value={joinTarget.fee} iconClassName="h-3.5 w-3.5" /> Royal Coins will be
                  deducted from your wallet.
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
        <DialogContent><DialogHeader><DialogTitle>Add Free Fire Details</DialogTitle><DialogDescription>Enter your Game UID and in-game name to lock this slot. Edit anytime in Profile.</DialogDescription></DialogHeader>
          <GameIdentityForm uid={profile?.game_uid ?? ""} name={profile?.game_name ?? ""} label={<>Save &amp; Enter · <CoinAmount value={setupTarget?.fee ?? 0} iconClassName="h-4 w-4" /> Royal Coins</>} onSaved={async () => { const target = setupTarget; setSetupTarget(null); await confirmJoin(target); }} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-black bg-muted px-2 py-2 text-center ring-1 ring-inset ring-[#65AFFF]/25">
      <Icon className="mx-auto h-3.5 w-3.5 text-primary" />
      <p className="mt-1 font-display text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="font-display font-bold tabular-nums">{value}</p>
    </div>
  );
}
