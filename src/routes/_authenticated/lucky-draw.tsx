import { createFileRoute } from "@tanstack/react-router";
import { Gift } from "lucide-react";

export const Route = createFileRoute("/_authenticated/lucky-draw")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Lucky Draw — Esports Royale" },
      {
        name: "description",
        content: "Enter Esports Royale lucky draws for a chance to win Royal Coins and prizes.",
      },
      { property: "og:title", content: "Lucky Draw — Esports Royale" },
      {
        property: "og:description",
        content: "Enter lucky draws for a chance to win Royal Coins and prizes.",
      },
    ],
  }),
  component: LuckyDrawPage,
});

function LuckyDrawPage() {
  return (
    <div className="space-y-5">
      <div>
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-violet">
          Try Your Luck
        </p>
        <h1 className="mt-1 font-display text-2xl font-black tracking-wide text-violet">Lucky Draw</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Entry tickets, draw timers and winners will appear here once draws open.
        </p>
      </div>

      <section className="glass-panel flex flex-col items-center gap-3 rounded-xl border-l-4 border-l-violet px-6 py-10 text-center">
        <span className="glow-violet flex h-14 w-14 items-center justify-center rounded-full border border-black bg-violet text-violet-foreground">
          <Gift className="h-6 w-6" aria-hidden="true" />
        </span>
        <h2 className="font-display text-base font-bold uppercase tracking-wider text-violet">
          No open draws right now
        </h2>
        <p className="max-w-sm text-sm text-muted-foreground">
          Check back soon — new lucky draws are announced here, and winners are picked at random
          from all entries.
        </p>
      </section>
    </div>
  );
}
