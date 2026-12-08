import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession, useProfile } from "@/hooks/useAuth";
import { joinTournament, saveGameIdentity } from "@/lib/app.functions";
import { CoinAmount } from "@/components/CoinIcon";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDateTime } from "@/lib/format";
import { Swords, Users, Skull, MapPin, ShieldAlert } from "lucide-react";

export const Route = createFileRoute("/_authenticated/play")({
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
  const { data: profile, isLoading: profileLoading } = useProfile();
  const queryClient = useQueryClient();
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

  async function confirmJoin() {
    if (!joinTarget) return;
    setJoining(joinTarget.id);
    try {
      const res = await joinTournament({ data: { tournamentId: joinTarget.id } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("You're in! Room details appear before the match.");
      setJoinTarget(null);
      queryClient.invalidateQueries();
    } finally {
      setJoining(null);
    }
  }

  const needsSetup = !profileLoading && profile && !profile.game_uid;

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

      <div className="grid grid-cols-4 gap-1 rounded-lg bg-secondary p-1">
        {MODES.map((m) => (
          <button
            key={m.key}
            type="button"
            onClick={() => setMode(m.key)}
            className={`rounded-md py-2 font-display text-xs tracking-widest transition-colors ${
              mode === m.key
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {tournaments.isLoading && <p className="text-sm text-muted-foreground">Loading matches…</p>}
        {!tournaments.isLoading && list.length === 0 && (
          <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
            No matches here right now. Check back soon.
          </p>
        )}
        {list.map((t) => {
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
      </div>

      <Dialog open={Boolean(joinTarget)} onOpenChange={(open) => !open && setJoinTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Join {joinTarget?.title}</DialogTitle>
            <DialogDescription>
              {joinTarget?.fee ? `${joinTarget.fee} coins will be deducted from your wallet.` : "Free entry."}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border border-border bg-secondary/60 p-3 text-sm">
            <p className="font-semibold">{profile?.game_name}</p>
            <p className="text-xs text-muted-foreground">UID {profile?.game_uid}</p>
          </div>
          <DialogFooter>
            <Button variant="glow" onClick={confirmJoin} disabled={Boolean(joining)}>
              {joining ? "Joining…" : "Confirm & join"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <GameSetupDialog open={Boolean(needsSetup)} />
    </div>
  );
}

function GameSetupDialog({ open }: { open: boolean }) {
  const queryClient = useQueryClient();
  const [uid, setUid] = useState("");
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!agree) {
      toast.error("Confirm your account is level 40 or above.");
      return;
    }
    setBusy(true);
    try {
      const res = await saveGameIdentity({
        data: { gameUid: uid.trim(), gameName: name.trim(), levelConfirmed: true },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Game details saved.");
      queryClient.invalidateQueries();
    } catch {
      toast.error("Enter a valid UID and in-game name.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open}>
      <DialogContent className="[&>button]:hidden">
        <DialogHeader>
          <DialogTitle>Add your Free Fire details</DialogTitle>
          <DialogDescription>
            These are saved once and used for every tournament. They cannot be changed later.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="uid">Game UID</Label>
          <Input
            id="uid"
            inputMode="numeric"
            value={uid}
            onChange={(e) => setUid(e.target.value.replace(/[^0-9]/g, "").slice(0, 15))}
            placeholder="123456789"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="ign">In-game name</Label>
          <Input
            id="ign"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your Free Fire name"
          />
        </div>

        <label className="flex items-start gap-3 rounded-lg border border-border bg-secondary/60 p-3 text-sm">
          <Checkbox checked={agree} onCheckedChange={(v) => setAgree(v === true)} className="mt-0.5" />
          <span>My Free Fire account is level 40 or above.</span>
        </label>

        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          Note: minimum account level to play tournaments is 40. Entries with a lower level may be
          removed without refund.
        </p>

        <DialogFooter>
          <Button variant="glow" className="w-full" disabled={busy} onClick={save}>
            {busy ? "Saving…" : "Save & continue"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
