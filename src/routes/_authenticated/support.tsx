import { createFileRoute } from "@tanstack/react-router";
import { useSettings } from "@/hooks/useAuth";
import { SupportContent } from "@/components/SupportContent";
import { supportFaqJsonLd } from "@/lib/support-faq";

const SUPPORT_EMAIL_FALLBACK = "esportsroyalesupport@gmail.com";

export const Route = createFileRoute("/_authenticated/support")({
  head: () => ({
    meta: [
      { title: "FAQ & Support — Esports Royale" },
      {
        name: "description",
        content:
          "Answers to common questions about Royal Coins, withdrawals, tournaments, challenges, referrals and your account — plus Telegram and email support.",
      },
      { property: "og:title", content: "FAQ & Support — Esports Royale" },
      {
        property: "og:description",
        content: "Royal Coins, withdrawals, matches and account help — answered.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify(supportFaqJsonLd()),
      },
    ],
  }),
  component: SupportPage,
});

function SupportPage() {
  const { data: settings } = useSettings();
  return <SupportContent supportEmail={settings?.support_email || SUPPORT_EMAIL_FALLBACK} />;
}
