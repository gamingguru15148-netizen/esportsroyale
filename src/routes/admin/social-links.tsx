import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "@/components/admin/AdminShell";
import { LiveStreamManager } from "@/components/admin/LiveStreamManager";
import { SocialLinksManager } from "@/components/admin/SocialLinksManager";
import type { SocialLink } from "@/lib/social-links";

export const Route = createFileRoute("/admin/social-links")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Social Links — Admin — Esports Royale" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminSocialLinksPage,
});

function AdminSocialLinksPage() {
  return (
    <AdminPage
      title="Social Links"
      description="Manage the Connect With Us links and the live stream status shown on Play."
    >
      {(d, refresh) => {
        const settings = (d.settings ?? {}) as {
          live_stream_active?: boolean;
          live_stream_url?: string | null;
        };
        const liveReady = "live_stream_active" in settings;
        return (
          <div className="space-y-6">
            <LiveStreamManager
              isLive={Boolean(settings.live_stream_active)}
              url={settings.live_stream_url ?? null}
              isReady={liveReady}
              onDone={() => {
                refresh();
              }}
            />
            <SocialLinksManager
              links={(d.social_links ?? []) as SocialLink[]}
              isReady={d.socialLinksReady}
              onDone={() => {
                refresh();
              }}
            />
          </div>
        );
      }}
    </AdminPage>
  );
}
