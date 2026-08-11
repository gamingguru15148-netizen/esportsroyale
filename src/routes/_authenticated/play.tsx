import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession, useProfile } from "@/hooks/useAuth";
import { joinTournament } from "@/lib/app.functions";
import { CoinAmount } from "@/components/CoinIcon";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDateTime } from "@/lib/format";
import { Swords, Users, Skull, MapPin } from "lucide-react";

export const Route = createFileRoute("/_authenticated/play")({
  head: () => ({
    meta: [
      { title: "Play — Esports Royale" },
      { name: "description", content: "Join live and upcoming esports tournaments and track your match history." },
      { property: "og:title", content: "Play — Esports Royale" },
      { property: "og:description", content: "Join live and upcoming esports tournaments." },
    ],
  }),
  component: PlayPage,
});

function PlayPage() {
  const { userId } = useSession();
  const { data: profile } = useProfile();
  const queryClient = useQueryClient();
  const [joining, setJoining] = useState<string | null>(null);
  const [joinTarget, setJoinTarget] = useState<{ id: string; title: string; fee: number } | null>(null);
  const [ingameName, setIngameName] = useState("");

  const tournaments = useQuery({
    queryKey: ["tournaments", "open"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tournaments")
        .select("*")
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
      const { data, error } = await supabase
        .from("tournament_entries")
        .select("*, tournaments(title, start_time, status, room_id, room_password)")
        .eq("user_id", userId!)
        .order("joined_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const joinedIds = new Set((entries.data ?? []).map((e) => e.tournament_id));

  async function confirmJoin() {
    if (!joinTarget) return;
    if (ingameName.trim().length < 2) {
      toast.error("Enter your in-game name.");
      return;
    }
    setJoining(joinTarget.id);
    try {
      const res = await joinTournament({
        data: { tournamentId: joinTarget.id, ingameName: ingameName.trim() },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("You're in! Room details appear before the match.");
      setJoinTarget(null);
      setIngameName("");
      queryClient.invalidateQueries();
    } finally {
      setJoining(null);
    }
  }


  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black tracking-wide">Play</h1>
          <p className="text-sm text-muted-foreground">Free Fire matches. Experience the Royal.</p>
        </div>
        <Link
          to="/wallet"
          className="flex shrink-0 items-center gap-2 rounded-full border border-border bg-secondary px-3 py-1.5"
        >
          <CoinAmount value={profile?.coins} className="text-sm text-accent" />
        </Link>
      </div>

      <Tabs defaultValue="tournaments">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="tournaments">Tournaments</TabsTrigger>
          <TabsTrigger value="history">Match history</TabsTrigger>
        </TabsList>

        <TabsContent value="tournaments" className="mt-4 space-y-3">
          {tournaments.isLoading && <p className="text-sm text-muted-foreground">Loading matches…</p>}
          {tournaments.data?.length === 0 && (
            <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
              No tournaments right now. Check back soon.
            </p>
          )}
          {tournaments.data?.map((t) => {
            const joined = joinedIds.has(t.id);
            return (
              <article key={t.id} className="glass-panel rounded-xl p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-base font-bold">{t.title}</h2>
                      <Badge variant={t.status === "live" ? "default" : "secondary"}>
                        {t.status === "live" ? "LIVE" : "UPCOMING"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      FREE FIRE{t.mode ? ` · ${t.mode}` : ""} · {formatDateTime(t.start_time)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Prize</p>
                    <CoinAmount value={t.prize_pool} className="text-accent" />
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <Stat icon={Swords} label="Entry" value={`${t.entry_fee}`} />
                  <Stat icon={Skull} label="Per kill" value={`${t.per_kill}`} />
                  <Stat icon={Users} label="Slots" value={`${t.total_slots}`} />
                </div>

                {t.map && (
                  <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5" /> {t.map}
                  </p>
                )}

                <div className="mt-4">
                  {joined ? (
                    <Button variant="secondary" className="w-full" disabled>
                      Joined
                    </Button>
                  ) : (
                    <Button
                      variant="glow"
                      className="w-full"
                      disabled={joining === t.id}
                      onClick={() => setJoinTarget({ id: t.id, title: t.title, fee: t.entry_fee })}
                    >
                      {joining === t.id ? "Joining…" : `Join for ${t.entry_fee} coins`}
                    </Button>
                  )}
                </div>

              </article>
            );
          })}
        </TabsContent>

        <TabsContent value="history" className="mt-4 space-y-3">
          {entries.data?.length === 0 && (
            <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
              You haven't played a match yet.
            </p>
          )}
          {entries.data?.map((e) => {
            const t = e.tournaments as unknown as {
              title: string;
              start_time: string;
              status: string;
              room_id: string | null;
              room_password: string | null;
            } | null;
            return (
              <article key={e.id} className="glass-panel rounded-xl p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-sm font-bold">{t?.title ?? "Match"}</h2>
                    <p className="text-xs text-muted-foreground">
                      FREE FIRE · Joined {formatDateTime(e.joined_at)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Starts {formatDateTime(t?.start_time)}
                    </p>
                  </div>
                  <Badge variant="secondary">{t?.status ?? "—"}</Badge>
                </div>

                {t?.room_id && t.status !== "completed" && (
                  <p className="mt-2 rounded-md bg-secondary px-3 py-2 text-xs">
                    Room <span className="font-semibold text-accent">{t.room_id}</span> · Password{" "}
                    <span className="font-semibold text-accent">{t.room_password}</span>
                  </p>
                )}

                {e.result_recorded && (
                  <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    <Stat icon={Swords} label="Rank" value={`#${e.placement}`} />
                    <Stat icon={Skull} label="Kills" value={`${e.kills}`} />
                    <Stat icon={Users} label="Won" value={`${e.coins_won}`} />
                  </div>
                )}
              </article>
            );
          })}
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(joinTarget)} onOpenChange={(open) => !open && setJoinTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Join {joinTarget?.title}</DialogTitle>
            <DialogDescription>
              {joinTarget?.fee ? `${joinTarget.fee} coins will be deducted from your wallet.` : "Free entry."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="ingame">In-game name</Label>
            <Input
              id="ingame"
              value={ingameName}
              onChange={(e) => setIngameName(e.target.value)}
              placeholder="Your username in the game"
            />
          </div>
          <DialogFooter>
            <Button variant="glow" onClick={confirmJoin} disabled={Boolean(joining)}>
              {joining ? "Joining…" : "Confirm & join"}
            </Button>
          </DialogFooter>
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
  value: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-secondary/60 px-2 py-2 text-center">
      <Icon className="mx-auto h-3.5 w-3.5 text-primary" />
      <p className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="font-semibold">{value}</p>
    </div>
  );
}
