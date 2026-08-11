import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/auth" });
  },
  head: () => ({
    meta: [
      { title: "Sign in — Esports Royale" },
      {
        name: "description",
        content:
          "Sign in or create your Esports Royale account to join daily Free Fire tournaments and withdraw winnings via UPI.",
      },
      { property: "og:title", content: "Sign in — Esports Royale" },
      {
        property: "og:description",
        content:
          "Sign in or create your Esports Royale account to join daily Free Fire tournaments and withdraw winnings via UPI.",
      },
    ],
  }),
  component: () => null,
});
