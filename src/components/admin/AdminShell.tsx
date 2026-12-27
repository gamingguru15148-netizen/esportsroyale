import { useEffect, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getAdminOverview } from "@/lib/admin.functions";
import { BackButton } from "@/components/BackButton";
import { Button } from "@/components/ui/button";
import { CoinIcon } from "@/components/CoinIcon";

export type AdminOverview = Awaited<ReturnType<typeof getAdminOverview>>;

const AUTH_ERROR = /unauthorized|forbidden|session expired/i;

export function AdminPage({
  title,
  description,
  backFallback = "/admin/dashboard",
  children,
}: {
  title: string;
  description?: string;
  backFallback?: "/play" | "/admin/dashboard";
  children: (data: AdminOverview, refresh: () => void) => ReactNode;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const overview = useQuery({
    queryKey: ["admin_overview"],
    queryFn: () => getAdminOverview(),
    retry: false,
  });

  useEffect(() => {
    if (!overview.isError) return;
    const message = overview.error instanceof Error ? overview.error.message : "";
    if (AUTH_ERROR.test(message)) {
      navigate({ to: "/admin/login", replace: true });
    }
  }, [overview.isError, overview.error, navigate]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin_overview"] });

  async function signOut() {
    await supabase.auth.signOut();
    navigate({ to: "/admin/login", replace: true });
  }

  if (overview.isLoading) {
    return <p className="p-8 text-sm text-muted-foreground">Loading admin panel…</p>;
  }
  if (overview.isError) {
    const message = overview.error instanceof Error ? overview.error.message : "";
    const authError = AUTH_ERROR.test(message);
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
        <div className="glass-panel space-y-3 rounded-xl p-5" role="alert">
          <h1 className="font-display text-lg font-bold">Admin panel could not load</h1>
          <p className="text-sm text-muted-foreground">
            {authError
              ? "Your admin session has ended. Sign in again to continue."
              : "The admin data could not be loaded. Check your connection, then try again."}
          </p>
          <div className="flex flex-wrap gap-2">
            {!authError && <Button onClick={() => void overview.refetch()}>Try again</Button>}
            <Button variant="secondary" asChild>
              <Link to="/admin/login">Admin login</Link>
            </Button>
          </div>
        </div>
      </main>
    );
  }
  if (!overview.data) return null;
  const d = overview.data;

  return (
    <div className="relative min-h-screen">
      <div className="pointer-events-none fixed inset-0 bg-royale" />
      <header className="sticky top-0 z-20 border-b border-black bg-muted/90 backdrop-blur">
        <div className="h-1 w-full bg-signal-strip" aria-hidden="true" />
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <BackButton fallback={backFallback} />
            <CoinIcon className="h-7 w-7" />
            <span className="font-display text-sm font-bold tracking-widest">ADMIN PANEL</span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" asChild>
              <Link to="/play">App</Link>
            </Button>
            <Button variant="secondary" size="sm" onClick={signOut}>
              <LogOut className="h-4 w-4" /> Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-5xl px-4 py-6">
        <div className="mb-6">
          <h1 className="font-display text-xl font-black uppercase tracking-wide text-yellow">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        {children(d, refresh)}
      </main>
    </div>
  );
}
