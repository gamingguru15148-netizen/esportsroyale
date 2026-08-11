import { createFileRoute, Link } from "@tanstack/react-router";
import { Trophy, Users, Wallet, ListChecks } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/download")({
  head: () => ({
    meta: [
      { title: "Download Esports Royale — Experience the Royal" },
      {
        name: "description",
        content:
          "Daily Free Fire tournaments with real prize pools. Join matches, invite friends, complete tasks and withdraw your coins via UPI.",
      },
      { property: "og:title", content: "Download Esports Royale — Experience the Royal" },
      {
        property: "og:description",
        content: "Daily Free Fire tournaments with real prize pools. Join matches, invite friends, complete tasks and withdraw your coins via UPI.",
      },
    ],
  }),
  component: Landing,
});

const features = [
  { icon: Trophy, title: "Daily Free Fire", text: "Fresh Free Fire matches with prize pools and per-kill rewards." },
  { icon: Users, title: "Refer & Earn", text: "You and your friend both get coins on their first deposit." },
  { icon: ListChecks, title: "Tasks", text: "Simple tasks, instant coin rewards once approved." },
  { icon: Wallet, title: "Fast UPI Payouts", text: "Withdraw from just 30 coins straight to your UPI ID." },
];

function Landing() {
  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0 bg-royale" />
      <div className="relative mx-auto flex min-h-screen max-w-5xl flex-col px-5 py-10">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BrandLogo className="h-10 w-10" />
            <span className="font-display text-lg font-bold tracking-wide text-foreground">
              ESPORTS ROYALE
            </span>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link to="/auth">Sign in</Link>
          </Button>
        </header>

        <main className="flex flex-1 flex-col justify-center py-16">
          <p className="font-display text-xs tracking-[0.35em] text-accent">EXPERIENCE THE ROYAL</p>
          <h1 className="mt-4 max-w-2xl font-display text-4xl font-black leading-tight text-foreground sm:text-6xl">
            Battle daily.{" "}
            <span className="text-glow bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              Stack coins.
            </span>{" "}
            Cash out.
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted-foreground">
            Enter Free Fire tournaments, climb the leaderboard, invite your squad and withdraw your
            winnings over UPI — all in one place.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" variant="glow">
              <Link to="/auth" search={{ mode: "register" }}>
                Create account
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/auth">I already play</Link>
            </Button>
          </div>

          <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((f) => (
              <div key={f.title} className="glass-panel rounded-xl p-4">
                <f.icon className="h-6 w-6 text-primary" />
                <h2 className="mt-3 font-display text-sm font-bold tracking-wide text-foreground">
                  {f.title}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
              </div>
            ))}
          </div>
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6 text-sm text-muted-foreground">
          <span>© {new Date().getFullYear()} Esports Royale</span>
          <Link to="/terms" className="hover:text-primary">
            Terms &amp; Conditions
          </Link>
        </footer>
      </div>
    </div>
  );
}
