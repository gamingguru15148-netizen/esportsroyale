import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useProfile, useSession, useSettings } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";

import { CoinAmount } from "@/components/CoinIcon";
import { RoyalCoinsRate } from "@/components/RoyalCoinsRate";
import { Copy, Share2, UserPlus } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { royalCoinsLabel } from "@/lib/royal-coins";

export const Route = createFileRoute("/_authenticated/refer")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Refer & Earn — Esports Royale" },
      {
        name: "description",
        content:
          "Share your referral link — you and your friend both earn Royal Coins on their first deposit.",
      },
      { property: "og:title", content: "Refer & Earn — Esports Royale" },
      {
        property: "og:description",
        content: "Both of you earn Royal Coins on their first deposit.",
      },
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
        .select(
          "id, status, created_at, rewarded_at, profiles!referrals_referred_id_fkey(username)",
        )
        .eq("referrer_id", userId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const code = profile?.referral_code ?? "";

  async function copy(text: string) {
    await navigator.clipboard.writeText(text);
    toast.success("Copied to clipboard");
  }

  async function share() {
    const text = `Squad up on Esports Royale! Use my referral code: ${code}`;
    if (navigator.share) {
      await navigator.share({ title: "Esports Royale", text });
    } else {
      await copy(code);
    }
  }

  const rewarded = (referrals.data ?? []).filter((r) => r.status === "rewarded").length;

  return (
    <div className="space-y-5">
      <div>
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
          Recruit Squadmates
        </p>
        <h1 className="mt-1 font-display text-2xl font-black tracking-wide">Refer &amp; Earn</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          You get <CoinAmount value={bonus} className="text-accent" /> and your friend gets{" "}
          <CoinAmount value={bonus} className="text-accent" /> when they deposit{" "}
          {royalCoinsLabel(10)} or more.
        </p>
        <div className="mt-3">
          <RoyalCoinsRate />
        </div>
      </div>

      <div className="glass-panel rounded-xl p-4">
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
          Your referral code
        </p>
        <p className="mt-1 font-display text-3xl font-black tracking-[0.2em] text-accent tabular-nums">
          {code || "—"}
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          Your friend enters this code when registering.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => copy(code)} disabled={!code}>
            <Copy className="h-4 w-4" /> Copy Code
          </Button>
          <Button variant="glow" onClick={share} disabled={!code}>
            <Share2 className="h-4 w-4" /> Share
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="glass-panel rounded-xl p-4 text-center">
          <UserPlus className="mx-auto h-5 w-5 text-primary" />
          <p className="mt-2 font-display text-xl font-bold tabular-nums">
            {referrals.data?.length ?? 0}
          </p>
          <p className="text-xs text-muted-foreground">Friends registered</p>
        </div>
        <div className="glass-panel rounded-xl p-4 text-center">
          <CoinAmount value={rewarded * bonus} className="justify-center text-accent" />
          <p className="mt-2 text-xs text-muted-foreground">{rewarded} rewarded referrals</p>
        </div>
      </div>

      <section className="space-y-2">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider">Your referrals</h2>
        {referrals.data?.length === 0 && (
          <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
            No referrals yet. Share your code to start earning.
          </p>
        )}
        {referrals.data?.map((r) => {
          const friend = r.profiles as unknown as { username: string } | null;
          return (
            <div
              key={r.id}
              className="glass-panel flex flex-col gap-2 rounded-xl p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
            >
              <div className="min-w-0">
                <p className="truncate font-display font-bold">{friend?.username ?? "Player"}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  Registered {formatDateTime(r.created_at)}
                </p>
              </div>
              <span
                className={`w-fit shrink-0 self-start rounded-full border border-black px-2.5 py-1 font-display text-[11px] font-bold uppercase tracking-wider shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 sm:self-auto ${
                  r.status === "rewarded"
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-muted-foreground"
                }`}
              >
                {r.status === "rewarded" ? (
                  <CoinAmount value={bonus} signed iconClassName="h-3 w-3" />
                ) : (
                  "Awaiting deposit"
                )}
              </span>
            </div>
          );
        })}
      </section>
    </div>
  );
}
