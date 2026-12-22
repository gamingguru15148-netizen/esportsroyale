import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Swords } from "lucide-react";

export const Route = createFileRoute("/_authenticated/play_/challenges")({
  head: () => ({
    meta: [
      { title: "Challenges — Esports Royale" },
      { name: "description", content: "Challenge other players in 1v1 or 2v2." },
    ],
  }),
  component: ChallengesPage,
});

function ChallengesPage() {
  return (
    <div className="space-y-5">
      <header>
        <Link
          to="/play"
          className="inline-flex min-h-11 items-center gap-1.5 font-display text-[11px] font-bold uppercase tracking-[0.24em] text-accent transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Play
        </Link>
        <h1 className="mt-1 font-display text-3xl font-black uppercase tracking-tight sm:text-4xl">
          Challenges
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">
          Challenge other players in 1v1 or 2v2.
        </p>
      </header>

      <section className="panel flex flex-col items-center gap-3 px-6 py-12 text-center">
        <div
          className="flex h-14 w-14 items-center justify-center rounded-xl border border-black bg-muted text-[var(--category-challenges)] shadow-[var(--shadow-button)] ring-1 ring-inset ring-white/15"
          aria-hidden="true"
        >
          <Swords className="h-7 w-7" />
        </div>
        <h2 className="font-display text-xl font-black uppercase tracking-tight">
          Duel lobby opening soon
        </h2>
        <p className="max-w-sm text-sm text-muted-foreground">
          Player challenges are not live yet. When the lobby opens, you'll be able to post a 1v1 or
          2v2 match and settle it on the board.
        </p>
        <Link
          to="/play"
          className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-lg border border-black bg-primary px-4 font-display text-sm font-bold text-primary-foreground shadow-[var(--shadow-button)] transition-[filter] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Choose another mode
        </Link>
      </section>
    </div>
  );
}
