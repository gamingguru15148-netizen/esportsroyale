import { createFileRoute } from "@tanstack/react-router";
import { Bot, Mail, Send } from "lucide-react";
import { useSettings } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
export const Route = createFileRoute("/_authenticated/support")({
  head: () => ({
    meta: [
      { title: "Support — Esports Royale" },
      {
        name: "description",
        content: "Contact Royale support on Telegram or email for account and payment help.",
      },
      { property: "og:title", content: "Support — Esports Royale" },
      {
        property: "og:description",
        content: "Get help with matches, Royal Coins and your account.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SupportPage,
});
function SupportPage() {
  const { data: settings } = useSettings();
  return (
    <div className="space-y-6">
      <div>
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
          Player Desk
        </p>
        <h1 className="mt-1 text-2xl font-black tracking-wide">Support</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Account, match or payout issue? Reach a referee directly.
        </p>
      </div>
      <div className="panel space-y-3 p-4">
        <div className="space-y-3">
          <Button asChild className="w-full">
            <a href="https://t.me/Royale_SupportBot" target="_blank" rel="noopener noreferrer">
              <Bot /> Open Support Bot
            </a>
          </Button>
          <Button asChild variant="outline" className="w-full">
            <a href="https://t.me/esportsroyale_support" target="_blank" rel="noopener noreferrer">
              <Send /> Telegram Support
            </a>
          </Button>
          <Button asChild variant="outline" className="w-full">
            <a href={`mailto:${settings?.support_email || "esportsroyalesupport@gmail.com"}`}>
              <Mail /> Email Support
            </a>
          </Button>
        </div>
      </div>
      <section className="panel p-4">
        <h2 className="mb-1 text-base font-bold uppercase tracking-wider">Quick Answers</h2>
        {[
          [
            "Adding money",
            "Pay using the Wallet QR or UPI ID, then submit the UTR within five minutes. Royal Coins are added after admin review.",
          ],
          [
            "Withdrawals",
            "Request at least 30 Royal Coins in Wallet and enter your UPI ID. You can have one pending withdrawal at a time.",
          ],
          [
            "Game UID",
            "Edit your UID and in-game name on Profile. Your UID must contain 6 to 15 digits and cannot be linked to another account.",
          ],
          [
            "Entering a match",
            "Tap Enter Match while registration is open. Add your game details if prompted, then your entry fee is deducted and your slot is locked.",
          ],
          [
            "Redeem codes",
            "Use Code in Wallet. Codes may have limited claims or require a minimum approved Add amount.",
          ],
          [
            "Referrals",
            "Share your referral code. Both players earn the reward when your friend meets the Add requirement. Suspicious referrals may need manual review.",
          ],
          [
            "Passwords",
            "Use at least eight characters and one number. Change your password on Profile using your current password.",
          ],
          ["Sessions", "Your session lasts seven days from login. Log in again when it expires."],
        ].map(([title, body]) => (
          <details key={title} className="group border-b border-black/60 py-1 last:border-b-0">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 font-display text-sm font-bold tracking-wide text-foreground marker:text-primary">
              {title}
            </summary>
            <p className="pb-3 text-sm leading-relaxed text-muted-foreground">{body}</p>
          </details>
        ))}
      </section>
    </div>
  );
}
