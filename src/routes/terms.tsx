import { createFileRoute, Link } from "@tanstack/react-router";
import { CoinIcon } from "@/components/CoinIcon";
import { RoyalCoinsRate } from "@/components/RoyalCoinsRate";
import { useSettings } from "@/hooks/useAuth";
import { withRoyalCoinsWording } from "@/lib/royal-coins";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Terms & Conditions — Esports Royale" },
      {
        name: "description",
        content:
          "The rules for playing tournaments, earning Royal Coins and withdrawing on Esports Royale.",
      },
      { property: "og:title", content: "Terms & Conditions — Esports Royale" },
      {
        property: "og:description",
        content: "Rules for tournaments, Royal Coins and withdrawals.",
      },
    ],
  }),
  component: TermsPage,
});

const fallback = `Last Updated: July 30, 2026

1. ACCEPTANCE OF TERMS
By creating an account or using ESPORTS ROYALE ("the App," "we," "us"), you agree to these Terms & Conditions and our Privacy Policy. If you do not agree, please do not use the App.

2. ELIGIBILITY
- Users must meet the minimum age required by the laws of their country of residence. Where no specific minimum is set by law, users must be at least 18 years old.
- If you are a minor permitted to use the App under your local law, you must have permission from a parent or legal guardian, who accepts responsibility for your use of the App, including any deposits or withdrawals.
- The App is not available where prohibited by local law. You are responsible for confirming that participation, deposits, and withdrawals are legal in your jurisdiction.

3. USER ACCOUNTS
- One account per person. Creating multiple accounts to claim extra bonuses, referral rewards, or task rewards is prohibited and may result in forfeiture of Royal Coins and suspension of all linked accounts.
- You are responsible for keeping your login credentials secure and must not share them with anyone.
- You are responsible for all activity on your account, including any deposits or withdrawals initiated from it.
- Notify us immediately if you suspect unauthorized access to your account.

4. FAIR PLAY
Users must not:
- Cheat, use hacks, bots, or unauthorized third-party software.
- Exploit bugs or glitches for personal gain.
- Harass, threaten, or abuse other users or staff.
- Post offensive, hateful, or illegal content.
- Attempt to disrupt the App, its servers, or other users' access.
- Collude with other players to manipulate tournament outcomes.
Violations may result in a warning, forfeiture of Royal Coins earned through the violation, suspension, or permanent termination, at our discretion.

5. TOURNAMENTS
- Tournament schedules, entry fees, and rules may change with notice where reasonably possible.
- Entry fees (in Royal Coins) are deducted at the time of registration and are non-refundable once a tournament has started, except where the tournament is cancelled by us.
- Players must follow all tournament-specific rules published at registration.
- Match results and rankings are determined by admin review of submitted results/screenshots. Admin decisions on disputes are final.

6. ROYAL COINS, WALLET & PAYMENTS
- Royal Coins are the App's in-app currency, used for tournament entry, task rewards, and referral rewards.
- The conversion rate is shown above and on the Wallet, Redeem and Refer pages.
- Adding Royal Coins: Deposits are made via the QR code or UPI shown in the Wallet section. After payment, you must upload a clear screenshot of the payment confirmation within the displayed time window. Deposits are confirmed manually and may take up to 24 hours. We are not responsible for delays or failures caused by an unclear screenshot or paying to the wrong QR/account.
- Withdrawals: The minimum withdrawal amount is 30 Royal Coins. You must provide a valid UPI ID in your own name. Withdrawal requests are processed within 24-48 hours. We may decline or delay a withdrawal for verification purposes if fraud is suspected.
- Failed or disputed transactions: If a deposit is not confirmed within a reasonable time after submitting your payment screenshot, contact support with proof of payment. Refunds for accidental or duplicate payments will be reviewed on a case-by-case basis.
- Royal Coins have no cash value except through the withdrawal mechanism described above, and cannot be transferred between accounts outside of that mechanism.
- We reserve the right to reverse Royal Coin balances obtained through fraud, payment reversal (e.g. chargebacks), or violation of these Terms.

7. REFERRAL PROGRAM
- Sharing your referral link and having someone sign up through it makes you a "referrer" and them a "referred user."
- The referrer receives 5 Royal Coins when a referred user signs up; both the referrer and the referred user receive an additional 5 Royal Coins once the referred user completes their first successful deposit.
- Referral rewards may be reversed or forfeited if the qualifying deposit is later reversed, refunded, or found to be fraudulent, or if either account is found to violate the one-account-per-person rule.
- Using fake accounts, bots, or paid sign-up services to generate referrals is prohibited and will result in forfeiture of the related rewards and possible account suspension.

8. TASKS & REWARDS
- Tasks are added by the App and completed by users in exchange for Royal Coins, as described in the Tasks section.
- Reward eligibility is subject to verification. Submitting false proof of task completion will result in forfeiture of the reward and may lead to suspension.

9. LEADERBOARD REWARDS
- Leaderboard rankings (Ranked, Top Players, Top Referrers) and any associated rewards are determined and awarded at our discretion, based on criteria we may update from time to time.

10. VERIFICATION (KYC)
- We may request identity verification (such as a government ID) before processing a withdrawal, particularly for large amounts or where fraud is suspected.
- We may withhold a withdrawal until verification is complete.

11. TAXES
- You are responsible for determining and paying any taxes that may apply to winnings or Royal Coins withdrawn from the App under the laws of your jurisdiction.

12. INTELLECTUAL PROPERTY
All logos, graphics, designs, trademarks, and content within ESPORTS ROYALE belong to us or our licensors. Users may not copy, reproduce, or distribute them without permission.

13. SERVICE AVAILABILITY
We aim to provide reliable service but do not guarantee uninterrupted availability. Maintenance, technical issues, or events outside our control may temporarily affect access.

14. ACCOUNT SUSPENSION & TERMINATION
We reserve the right to suspend or permanently terminate accounts that violate these Terms, including forfeiture of Royal Coin balances obtained through the violation, at our discretion.

15. LIMITATION OF LIABILITY
To the fullest extent permitted by law, ESPORTS ROYALE is not responsible for indirect losses, data loss, or damages resulting from use of, or inability to use, the App, including losses arising from payment errors caused by user mistake (e.g. incorrect UPI details or an unclear payment screenshot).

16. PRIVACY
Our collection and use of your personal and payment-related information is described in our Privacy Policy. By using the App, you consent to that collection and use.

17. GOVERNING LAW & DISPUTES
These Terms are governed by the laws of India. Any disputes will be resolved through the courts having jurisdiction at the operator's registered location.

18. CHANGES TO THESE TERMS
These Terms may be updated at any time. Continued use of the App after updates means you accept the revised Terms. Material changes will be flagged within the App where reasonably possible.

19. CONTACT
For support or questions, contact us on Telegram at @esportsroyale_support or through the support section within the App.`;

function TermsPage() {
  const { data: settings } = useSettings();

  const text = withRoyalCoinsWording(settings?.terms?.trim() || fallback);

  return (
    <div className="relative min-h-screen">
      <div className="pointer-events-none fixed inset-0 bg-royale" />
      <div className="relative mx-auto max-w-2xl px-5 py-10">
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CoinIcon className="h-7 w-7" />
          <span className="font-display text-sm font-black uppercase tracking-[0.16em]">
            Esports Royale
          </span>
        </Link>
        <p className="mt-8 font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
          Rulebook
        </p>
        <h1 className="mt-1 font-display text-2xl font-black tracking-wide">
          Terms &amp; Conditions
        </h1>
        <div className="mt-4">
          <RoyalCoinsRate />
        </div>
        <div className="glass-panel mt-6 whitespace-pre-wrap rounded-xl p-5 text-sm leading-relaxed text-muted-foreground">
          {text}
        </div>
      </div>
    </div>
  );
}
