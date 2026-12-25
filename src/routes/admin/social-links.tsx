import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "@/components/admin/AdminShell";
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
      description="Manage the Connect With Us links shown on player profiles."
    >
      {(d, refresh) => (
        <SocialLinksManager
          links={(d.social_links ?? []) as SocialLink[]}
          isReady={d.socialLinksReady}
          onDone={() => {
            refresh();
          }}
        />
      )}
    </AdminPage>
  );
}
