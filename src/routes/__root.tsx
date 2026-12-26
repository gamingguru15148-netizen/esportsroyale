import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { CookieConsentBanner } from "@/components/CookieConsentBanner";
import { PageTransition } from "@/components/PageTransition";
import { supabase } from "@/integrations/supabase/client";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-royale px-4">
      <div className="panel max-w-md p-8 text-center">
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
          Off the bracket
        </p>
        <h1 className="mt-2 text-7xl font-black text-foreground">404</h1>
        <h2 className="mt-3 text-xl font-bold text-foreground">Arena not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          This page doesn't exist or has been moved. Head back to the lobby.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-black bg-primary px-5 py-2 font-display text-sm font-bold tracking-wide text-primary-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Back to Play
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-royale px-4">
      <div className="panel max-w-md p-8 text-center">
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
          Connection dropped
        </p>
        <h1 className="mt-2 text-xl font-bold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. Retry the request or head back to the lobby.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-black bg-primary px-5 py-2 font-display text-sm font-bold tracking-wide text-primary-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-md border border-black bg-surface px-5 py-2 font-display text-sm font-bold tracking-wide text-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Esports Royale — Experience the Royal" },
      {
        name: "description",
        content:
          "Daily Free Fire tournaments with real prize pools. Join matches, invite friends, complete tasks and withdraw your Royal Coins via UPI.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:title", content: "Esports Royale — Experience the Royal" },
      { name: "twitter:title", content: "Esports Royale — Experience the Royal" },
      { property: "og:description", content: "Daily Free Fire tournaments with real prize pools. Join matches, invite friends, complete tasks and withdraw your Royal Coins via UPI." },
      { name: "twitter:description", content: "Daily Free Fire tournaments with real prize pools. Join matches, invite friends, complete tasks and withdraw your Royal Coins via UPI." },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});


function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const pageKey = useRouterState({
    select: (s) => {
      const childId = s.matches[1]?.routeId ?? "/";
      return childId === "/_authenticated" ? "__authenticated__" : childId;
    },
  });

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => sub.subscription.unsubscribe();
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <PageTransition key={pageKey}>
        <Outlet />
      </PageTransition>
      <CookieConsentBanner />
      <Toaster position="top-center" richColors />
    </QueryClientProvider>
  );
}

