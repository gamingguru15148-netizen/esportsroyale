import { createFileRoute, Link } from "@tanstack/react-router";
import { CoinIcon } from "@/components/CoinIcon";
import { Button } from "@/components/ui/button";
import { clearCookieConsent } from "@/lib/cookie-consent";

export const Route = createFileRoute("/privacy-policy")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Privacy Policy — Esports Royale" },
      {
        name: "description",
        content:
          "How Esports Royale collects, uses, shares and protects your personal information, payments data and cookies.",
      },
      { property: "og:title", content: "Privacy Policy — Esports Royale" },
      {
        property: "og:description",
        content: "How Esports Royale handles your data, payments information and cookies.",
      },
    ],
  }),
  component: PrivacyPage,
});

const policy = `Last Updated: August 2, 2026

This Privacy Policy explains how ESPORTS ROYALE ("we," "us," "the App") collects, uses, shares, and protects your personal information when you use the App.

1. INFORMATION WE COLLECT
Account information: username, email address, phone number (if collected), and password (stored securely, never in plain text).
Payment & transaction information: UPI ID, payment screenshots and UTR (transaction reference) numbers you submit, deposit and withdrawal amounts, and transaction timestamps. We do not collect or store your full bank account number, card details, or UPI PIN — payments happen directly between you and your UPI app.
Profile information: profile picture, if you choose to upload one.
Device & usage information: IP address, device type, app version, and general usage activity (pages visited, tournaments joined, tasks completed). This helps us secure accounts and detect fraud, such as multiple accounts run by the same person to abuse referrals or bonuses.
Communications: messages you send through Customer Support, and any correspondence related to disputes.

2. HOW WE USE YOUR INFORMATION
We use the information above to:
- Create and manage your account
- Process deposits, withdrawals, tournament entries, and referral/task rewards
- Detect and prevent fraud, including multiple-account abuse, referral farming, and payment fraud
- Communicate with you about your account, transactions, or support requests
- Improve the App and fix issues
- Comply with legal obligations, including tax reporting where applicable

3. HOW WE SHARE YOUR INFORMATION
We do not sell your personal information. We may share it with:
- Payment processors to the extent needed to confirm deposits and process withdrawals
- Service providers who help us operate the App (e.g. email/SMS delivery for OTPs, cloud hosting, analytics)
- Law enforcement or regulators, where required by law, or to investigate fraud, abuse, or illegal activity

4. DATA RETENTION
We retain account and transaction information for as long as your account is active, and for a reasonable period afterward as required for legal, tax, or fraud-prevention purposes.

5. YOUR RIGHTS
Depending on your location, you may have the right to:
- Request a copy of the personal information we hold about you
- Request correction of inaccurate information
- Request deletion of your account and associated data, subject to our legal obligation to retain certain transaction/tax records
- Withdraw consent for optional data collection (e.g. profile picture)
To exercise any of these rights, contact us through the official support section within the App.

6. SECURITY
We use reasonable technical and organizational measures to protect your information, including secure password storage, restricted access to sensitive data, and monitoring for suspicious account activity. No system is 100% secure, and we encourage you to use a strong, unique password and never share your login credentials.

7. CHILDREN'S PRIVACY
The App is not directed at children under the minimum age described in our Terms & Conditions. We do not knowingly collect personal information from children below that age without appropriate parental/guardian consent.

8. COOKIES & SIMILAR TECHNOLOGIES
If accessed via a web browser, the App may use cookies or similar technologies to keep you logged in, remember preferences, and understand usage patterns.

9. CHANGES TO THIS POLICY
We may update this Privacy Policy from time to time. Material changes will be flagged within the App where reasonably possible. Continued use of the App after an update means you accept the revised policy.

10. CONTACT US
For questions about this Privacy Policy or your data, contact us through the official support section within the App.`;

function PrivacyPage() {
  return (
    <div className="relative min-h-screen">
      <div className="pointer-events-none fixed inset-0 bg-royale" />
      <div className="relative mx-auto max-w-3xl px-5 py-10">
        <Link
          to="/"
          className="mb-6 inline-flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CoinIcon className="h-8 w-8" />
          <span className="font-display text-base font-black uppercase tracking-[0.16em]">
            Esports Royale
          </span>
        </Link>

        <div>
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
            Player Agreement
          </p>
          <h1 className="mt-1 font-display text-2xl font-black tracking-wide">Privacy Policy</h1>
        </div>

        <div className="glass-panel mt-5 whitespace-pre-wrap rounded-xl p-5 text-sm leading-relaxed text-muted-foreground">
          {policy}
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => clearCookieConsent()}>
            Cookie Preferences
          </Button>
          <Button variant="outline" asChild>
            <Link to="/terms">Terms &amp; Conditions</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
