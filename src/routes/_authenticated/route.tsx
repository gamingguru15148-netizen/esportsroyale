import { useEffect, useRef } from "react";
import { createFileRoute, Outlet, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Gamepad2, Users, Wallet, Gift, UserPlus } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { useProfile } from "@/hooks/useAuth";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    return { user: error ? null : data.user };
  },
  component: AppLayout,
});

const navItems = [
  { to: "/play", label: "Play", icon: Gamepad2, color: "text-yellow", bar: "bg-yellow" },
  { to: "/refer", label: "Refer", icon: Users, color: "text-cyan", bar: "bg-cyan" },
  { to: "/rewards", label: "Rewards", icon: Gift, color: "text-violet", bar: "bg-violet" },
  { to: "/friends", label: "Friends", icon: UserPlus, color: "text-green", bar: "bg-green" },
] as const;

function AppLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { data: profile } = useProfile();
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();

  useEffect(() => {
    if (!user) navigate({ to: "/auth", replace: true });
  }, [user, navigate]);

  if (!user) return null;

  return (
    <div className="relative min-h-screen bg-background">
      <div className="pointer-events-none fixed inset-0 bg-royale" />

      <header className="relative border-b border-black bg-muted/80 backdrop-blur">
        <div className="h-1 w-full bg-signal-strip" aria-hidden="true" />
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-3">
          <Link
            to="/play"
            className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
          >
            <BrandLogo className="h-8 w-8" />
            <span className="font-display text-sm font-black uppercase tracking-[0.16em] text-foreground">
              Esports Royale
            </span>
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden rounded-full border border-black bg-card px-3 py-1 font-display text-[10px] font-bold uppercase tracking-[0.2em] text-cyan shadow-[var(--shadow-button)] ring-1 ring-inset ring-cyan/30 sm:inline-flex">
              Live Lobby
            </span>
            <Link
              to="/wallet"
              aria-label="Open wallet"
              className="glow-success flex h-11 w-11 items-center justify-center rounded-full border border-black bg-green text-success-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-black/25 transition-[filter,transform] hover:scale-105 hover:brightness-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-muted motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100"
            >
              <Wallet className="h-5 w-5" />
            </Link>
            <Link
              to="/profile"
              aria-label="Open profile"
              className="flex h-11 w-11 items-center justify-center rounded-full ring-2 ring-violet/70 ring-offset-2 ring-offset-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-muted"
            >
              <PlayerAvatar
                avatarUrl={profile?.avatar_url}
                name={profile?.username}
                className="h-9 w-9 transition-transform duration-150 hover:scale-105"
              />
            </Link>
          </div>
        </div>
      </header>

      <main className="relative mx-auto w-full max-w-3xl px-4 pb-52 pt-6">
        <Outlet />
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-black bg-muted/95 shadow-[0_-6px_18px_rgba(0,0,0,0.4)] backdrop-blur">
        <div className="mx-auto grid max-w-3xl grid-cols-4">
          {navItems.map((item) => {
            const active = pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-2 font-display text-[9px] font-bold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:text-[10px] sm:tracking-wider ${
                  active ? item.color : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {active && (
                  <span
                    className={`absolute inset-x-4 top-0 h-1 rounded-b ${item.bar}`}
                    aria-hidden="true"
                  />
                )}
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
