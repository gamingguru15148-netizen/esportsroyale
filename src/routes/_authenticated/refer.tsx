import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useProfile, useSession, useSettings } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CoinAmount } from "@/components/CoinIcon";
import { Copy, Share2, UserPlus } from "lucide-react";
import { formatDateTime } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/refer")({
  head: () => ({
    meta: [
      { title: "Refer & Earn — Esports Royale" },
      { name: "description", content: "Share your referral link — you and your friend both earn coins on their first deposit." },
      { property: "og:title", content: "Refer & Earn — Esports Royale" },
      { property: "og:description", content: "Both of you earn coins on their first deposit." },
    ],
  }),
  component: ReferPage,
});

function ReferPage() {
  const { data: profile } = useProfile();
  const { data: settings } = useSettings();
  const { userId } = useSession();
  const bonus = settings?.referral_bonus ?? 5;

  const referrals = useQuery({
    queryKey: ["referrals", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("referrals")
        .select("id, status, created_at, rewarded_at, profiles!referrals_referred_id_fkey(username)")
        .eq("referrer_id", userId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const link =
    typeof window !== "undefined" && profile
      ? `${window.location.origin}/auth?mode=register&ref=${profile.referral_code}`
      : "";

  async function copy(text: string) {
    await navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard");
  }

  async function share() {
    if (navigator.share) {
      await navigator.share({ title: "Esports Royale", text: "Join me on Esports Royale!", url: link });
    } else {
      await copy(link);
    }
  }

  const rewarded = (referrals.data ?? []).filter((r) => r.status === "rewarded").length;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-black tracking-wide">Refer &amp; Earn</h1>
        <p className="text-sm text-muted-foreground">
          You get <span className="text-accent">{bonus} coins</span> and your friend gets{" "}
          <span className="text-accent">{bonus} coins</span> on their first approved deposit.
        </p>
      </div>

      <div className="glass-panel rounded-xl p-4">
        <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Your code</p>
        <p className="font-display text-2xl font-black tracking-[0.2em] text-accent">
          {profile?.referral_code ?? "—"}
        </p>

        <div className="mt-4 flex gap-2">
          <Input readOnly value={link} className="text-xs" />
          <Button variant="secondary" size="icon" onClick={() => copy(link)} aria-label="Copy link">
            <Copy className="h-4 w-4" />
          </Button>
        </div>
        <Button variant="glow" className="mt-3 w-full" onClick={share}>
          <Share2 className="h-4 w-4" /> Share link
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="glass-panel rounded-xl p-4 text-center">
          <UserPlus className="mx-auto h-5 w-5 text-primary" />
          <p className="mt-2 font-display text-xl font-bold">{referrals.data?.length ?? 0}</p>
          <p className="text-xs text-muted-foreground">Friends joined</p>
        </div>
        <div className="glass-panel rounded-xl p-4 text-center">
          <CoinAmount value={rewarded * bonus} className="justify-center text-accent" />
          <p className="mt-2 text-xs text-muted-foreground">{rewarded} rewarded referrals</p>
        </div>
      </div>

      <section className="space-y-2">
        <h2 className="font-display text-sm font-bold tracking-wide">Your referrals</h2>
        {referrals.data?.length === 0 && (
          <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
            No referrals yet. Share your link to get started.
          </p>
        )}
        {referrals.data?.map((r) => {
          const friend = r.profiles as unknown as { username: string } | null;
          return (
            <div key={r.id} className="glass-panel flex items-center justify-between rounded-xl p-3">
              <div>
                <p className="font-semibold">{friend?.username ?? "Player"}</p>
                <p className="text-xs text-muted-foreground">Joined {formatDateTime(r.created_at)}</p>
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  r.status === "rewarded"
                    ? "bg-primary/15 text-primary"
                    : "bg-secondary text-muted-foreground"
                }`}
              >
                {r.status === "rewarded" ? `+${bonus} coins` : "Awaiting first deposit"}
              </span>
            </div>
          );
        })}
      </section>
    </div>
  );
}
