import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/lucky-draw")({
  beforeLoad: () => {
    throw redirect({ to: "/rewards" });
  },
});
