import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/auth" });
  },
  head: () => ({
    meta: [
      { title: "Esports Royale — Account Access" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "description",
        content:
          "Sign in or create your Esports Royale account to join daily Free Fire tournaments and withdraw winnings via UPI.",
      },
      { property: "og:title", content: "Esports Royale — Account Access" },
      {
        property: "og:description",
        content:
          "Sign in or create your Esports Royale account to join daily Free Fire tournaments and withdraw winnings via UPI.",
      },
    ],
  }),
  component: () => null,
});
