import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { CoinIcon } from "@/components/CoinIcon";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms & Conditions — Esports Royale" },
      { name: "description", content: "The rules for playing tournaments, earning coins and withdrawing on Esports Royale." },
      { property: "og:title", content: "Terms & Conditions — Esports Royale" },
      { property: "og:description", content: "Rules for tournaments, coins and withdrawals." },
    ],
  }),
  component: TermsPage,
});

const fallback = `1. You must provide accurate account details. One account per person.
2. Entry fees are deducted in coins at the time of joining a tournament and are non-refundable once a match starts.
3. Deposits are credited only after the submitted UTR number is verified by an admin.
4. Withdrawals are paid to the UPI ID you provide, after manual review. Minimum withdrawal is 30 coins.
5. Referral bonuses are paid to both users only after the referred user's first deposit is approved.
6. Cheating, hacking, teaming or abusive behaviour results in a permanent ban and forfeited coins.
7. Match results, rewards and leaderboard rankings are decided by admins and are final.`;

function TermsPage() {
  const settings = useQuery({
    queryKey: ["terms"],
    queryFn: async () => {
      const { data } = await supabase.from("app_settings").select("terms").eq("id", 1).maybeSingle();
      return data;
    },
  });

  const text = settings.data?.terms?.trim() || fallback;

  return (
    <div className="relative min-h-screen">
      <div className="pointer-events-none absolute inset-0 bg-royale" />
      <div className="relative mx-auto max-w-2xl px-5 py-10">
        <Link to="/" className="flex items-center gap-2">
          <CoinIcon className="h-7 w-7" />
          <span className="font-display text-sm font-bold tracking-widest">ESPORTS ROYALE</span>
        </Link>
        <h1 className="mt-8 font-display text-3xl font-black">Terms &amp; Conditions</h1>
        <div className="glass-panel mt-6 whitespace-pre-wrap rounded-xl p-5 text-sm leading-relaxed text-muted-foreground">
          {text}
        </div>
      </div>
    </div>
  );
}
