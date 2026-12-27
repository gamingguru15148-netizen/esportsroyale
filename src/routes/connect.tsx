import { createFileRoute } from "@tanstack/react-router";
import { ConnectWithUsPage } from "@/components/ConnectWithUsPage";
import { useSocialLinks } from "@/hooks/useSocialLinks";

export const Route = createFileRoute("/connect")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Connect With Us — Esports Royale" },
      {
        name: "description",
        content:
          "Open Esports Royale's official channels for live streams, updates and community links.",
      },
      { property: "og:title", content: "Connect With Us — Esports Royale" },
      {
        property: "og:description",
        content: "Follow our official channels for live streams, match codes and updates.",
      },
    ],
  }),
  component: ConnectPage,
});

function ConnectPage() {
  const { data, isLoading, isError, refetch } = useSocialLinks();
  return (
    <ConnectWithUsPage
      links={data ?? []}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => void refetch()}
    />
  );
}
