import { createFileRoute, Outlet, redirect, Link, useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Gamepad2, Trophy, Users, ListChecks, Wallet, User, ArrowLeft } from "lucide-react";
import { CoinAmount, CoinIcon } from "@/components/CoinIcon";
import { useProfile } from "@/hooks/useAuth";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: AppLayout,
});

const navItems = [
  { to: "/play", label: "Play", icon: Gamepad2 },
  { to: "/leaderboard", label: "Ranks", icon: Trophy },
  { to: "/refer", label: "Refer", icon: Users },
  { to: "/tasks", label: "Tasks", icon: ListChecks },
  { to: "/wallet", label: "Wallet", icon: Wallet },
  { to: "/profile", label: "Profile", icon: User },
] as const;

function AppLayout() {
  const { data: profile } = useProfile();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <div className="relative min-h-screen bg-background">
      <div className="pointer-events-none fixed inset-0 bg-royale" />
      <header className="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-2 px-4">
          {pathname !== "/play" && (
            <button
              type="button"
              onClick={() => window.history.back()}
              aria-label="Go back"
              className="-ml-1 flex h-9 w-9 items-center justify-center rounded-full border border-border bg-secondary text-foreground transition-colors hover:text-primary"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <Link to="/play" className="flex items-center gap-2">
            <CoinIcon className="h-7 w-7" />
            <span className="font-display text-sm font-bold tracking-widest">ESPORTS ROYALE</span>
          </Link>
          <Link
            to="/wallet"
            className="ml-auto flex items-center gap-2 rounded-full border border-border bg-secondary px-3 py-1.5"
          >
            <CoinAmount value={profile?.coins} className="text-sm text-accent" />
          </Link>
        </div>
      </header>


      <main className="relative mx-auto w-full max-w-3xl px-4 pb-28 pt-5">
        <Outlet />
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 backdrop-blur">
        <div className="mx-auto grid max-w-3xl grid-cols-6">
          {navItems.map((item) => {
            const active = pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center gap-1 py-2.5 text-[11px] transition-colors ${
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <item.icon className="h-5 w-5" />
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
