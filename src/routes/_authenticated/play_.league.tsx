import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Crown } from "lucide-react";

export const Route = createFileRoute("/_authenticated/play_/league")({
  head: () => ({
    meta: [
      { title: "League — Esports Royale" },
      { name: "description", content: "Compete across a full season of matches." },
    ],
  }),
  component: LeaguePage,
});

function LeaguePage() {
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
          League
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">
          Compete across a full season of matches.
        </p>
      </header>

      <section className="panel flex flex-col items-center gap-3 px-6 py-12 text-center">
        <div
          className="flex h-14 w-14 items-center justify-center rounded-xl border border-black bg-muted text-[var(--category-league)] shadow-[var(--shadow-button)] ring-1 ring-inset ring-white/15"
          aria-hidden="true"
        >
          <Crown className="h-7 w-7" />
        </div>
        <h2 className="font-display text-xl font-black uppercase tracking-tight">
          Season one is being scheduled
        </h2>
        <p className="max-w-sm text-sm text-muted-foreground">
          The Royale League has not started yet. Season fixtures, match nights and standings will
          appear here once the first campaign is announced.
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
