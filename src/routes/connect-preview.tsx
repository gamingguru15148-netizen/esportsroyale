import { createFileRoute, redirect } from "@tanstack/react-router";
import { BannerCarousel } from "@/components/BannerCarousel";
import { ConnectWithUsPage } from "@/components/ConnectWithUsPage";
import type { PublicBanner } from "@/lib/banners";
import type { SocialLink } from "@/lib/social-links";

export const Route = createFileRoute("/connect-preview")({
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw redirect({ to: "/auth" });
  },
  head: () => ({
    meta: [{ title: "Connect Preview — Esports Royale" }],
  }),
  component: ConnectPreviewPage,
});

const PREVIEW_BANNERS: PublicBanner[] = [
  {
    id: "preview",
    image_url: "/favicon.png",
    title: "Connect With Us",
    cta_text: "Join",
    cta_link: "https://youtube.com",
    display_order: 0,
    is_active: true,
    start_date: null,
    end_date: null,
    created_at: "2026-12-27T00:00:00.000Z",
  },
];

const PREVIEW_LINKS = [
  {
    id: "preview-youtube",
    platform: "youtube",
    label: "Live Channel",
    subtitle: null,
    url: "https://youtube.com",
    display_order: 0,
    is_active: true,
    created_at: "2026-12-27T00:00:00.000Z",
    updated_at: "2026-12-27T00:00:00.000Z",
  },
  {
    id: "preview-whatsapp",
    platform: "whatsapp",
    label: "Updates Channel",
    subtitle: null,
    url: "https://whatsapp.com",
    display_order: 1,
    is_active: true,
    created_at: "2026-12-27T00:00:00.000Z",
    updated_at: "2026-12-27T00:00:00.000Z",
  },
] as SocialLink[];

function ConnectPreviewPage() {
  return (
    <ConnectWithUsPage links={PREVIEW_LINKS} isLoading={false} isError={false} onRetry={() => {}}>
      <BannerCarousel banners={PREVIEW_BANNERS} />
    </ConnectWithUsPage>
  );
}
