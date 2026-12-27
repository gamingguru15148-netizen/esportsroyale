import { createFileRoute } from "@tanstack/react-router";
import { UserPlus } from "lucide-react";

export const Route = createFileRoute("/_authenticated/friends")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Friends — Esports Royale" },
      {
        name: "description",
        content: "Add friends on Esports Royale and team up for tournaments and challenges.",
      },
      { property: "og:title", content: "Friends — Esports Royale" },
      { property: "og:description", content: "Add friends and team up for matches." },
    ],
  }),
  component: FriendsPage,
});

function FriendsPage() {
  return (
    <div className="space-y-5">
      <div>
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-green">
          Squad Up
        </p>
        <h1 className="mt-1 font-display text-2xl font-black tracking-wide text-green">Friends</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your friends list and friend requests will appear here.
        </p>
      </div>

      <section className="glass-panel flex flex-col items-center gap-3 rounded-xl border-l-4 border-l-green px-6 py-10 text-center">
        <span className="glow-success flex h-14 w-14 items-center justify-center rounded-full border border-black bg-green text-success-foreground">
          <UserPlus className="h-6 w-6" aria-hidden="true" />
        </span>
        <h2 className="font-display text-base font-bold uppercase tracking-wider text-green">
          No friends yet
        </h2>
        <p className="max-w-sm text-sm text-muted-foreground">
          Friends you add will show up here so you can invite them to tournaments and challenges.
        </p>
      </section>
    </div>
  );
}
