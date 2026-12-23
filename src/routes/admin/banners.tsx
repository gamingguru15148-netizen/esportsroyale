import { createFileRoute } from "@tanstack/react-router";
import type { Banner } from "@/lib/banners";
import { AdminPage } from "@/components/admin/AdminShell";
import { BannerManager } from "@/components/admin/BannerManager";

export const Route = createFileRoute("/admin/banners")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Banners — Admin — Esports Royale" }, { name: "robots", content: "noindex" }],
  }),
  component: BannersPage,
});

function BannersPage() {
  return (
    <AdminPage title="Banners" description="Manage the home page banner carousel.">
      {(d, refresh) => <BannerManager banners={(d.banners ?? []) as Banner[]} onDone={refresh} />}
    </AdminPage>
  );
}
