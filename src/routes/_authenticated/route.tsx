import { useEffect, useRef } from "react";
import { createFileRoute, Outlet, Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { PageTransition } from "@/components/PageTransition";
import { supabase } from "@/integrations/supabase/client";
import { Gamepad2, Users, ListChecks, Wallet, Gift } from "lucide-react";
import { BackButton } from "@/components/BackButton";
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
  { to: "/play", label: "Play", icon: Gamepad2 },
  { to: "/refer", label: "Refer", icon: Users },
  { to: "/tasks", label: "Tasks", icon: ListChecks },
  { to: "/lucky-draw", label: "Lucky Draw", icon: Gift },
] as const;

function AppLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { data: profile } = useProfile();
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const prevPathRef = useRef(pathname);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!user) navigate({ to: "/auth", replace: true });
  }, [user, navigate]);

  useEffect(() => {
    prevPathRef.current = pathname;
    mountedRef.current = true;
  }, [pathname]);

  const navIndex = (path: string) => navItems.findIndex((item) => path.startsWith(item.to));
  const prevNavIndex = navIndex(prevPathRef.current);
  const nextNavIndex = navIndex(pathname);
  const direction =
    prevNavIndex !== -1 && nextNavIndex !== -1 && nextNavIndex < prevNavIndex
      ? "backward"
      : "forward";

  if (!user) return null;

  return (
    <div className="relative min-h-screen bg-background">
      <div className="pointer-events-none fixed inset-0 bg-royale" />

      <header className="relative border-b border-black bg-muted/80 backdrop-blur">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-3">
          <BackButton />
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
            <span className="hidden rounded-full border border-black bg-card px-3 py-1 font-display text-[10px] font-bold uppercase tracking-[0.2em] text-accent shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 sm:inline-flex">
              Live Lobby
            </span>
            <Link
              to="/wallet"
              aria-label="Open wallet"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-black bg-card text-accent shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-muted"
            >
              <Wallet className="h-5 w-5" />
            </Link>
            <Link
              to="/profile"
              aria-label="Open profile"
              className="flex h-11 w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-muted"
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
        <PageTransition key={pathname} direction={direction} animate={mountedRef.current}>
          <Outlet />
        </PageTransition>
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
                  active ? "text-primary" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {active && (
                  <span
                    className="absolute inset-x-4 top-0 h-0.5 rounded-b bg-primary"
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
