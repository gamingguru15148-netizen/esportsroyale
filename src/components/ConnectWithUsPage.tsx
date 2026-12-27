import type { ReactNode } from "react";
import { Share2 } from "lucide-react";
import { ConnectWithUsList } from "@/components/ConnectWithUsSheet";
import type { SocialLink } from "@/lib/social-links";

export interface ConnectWithUsPageProps {
  links: SocialLink[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  children?: ReactNode;
}

export function ConnectWithUsPage({
  links,
  isLoading,
  isError,
  onRetry,
  children,
}: ConnectWithUsPageProps) {
  return (
    <div className="relative min-h-screen bg-background px-4 py-6">
      <div className="pointer-events-none fixed inset-0 bg-royale" />
      <main className="relative mx-auto w-full max-w-3xl space-y-4">
        {children}
        <section className="glass-panel rounded-2xl border-l-4 border-l-cyan p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <span
              className="glow-cyan flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-black bg-cyan text-accent-foreground"
              aria-hidden="true"
            >
              <Share2 className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-cyan">
                Stay Updated
              </p>
              <h1 className="mt-0.5 font-display text-xl font-black tracking-tight text-cyan sm:text-2xl">
                Connect With Us
              </h1>
            </div>
          </div>
          <p className="mt-3 text-sm text-muted-foreground sm:text-base">
            Follow our official channels for live streams, match codes and updates.
          </p>
        </section>
        <ConnectWithUsList
          links={links}
          isLoading={isLoading}
          isError={isError}
          onRetry={onRetry}
        />
      </main>
    </div>
  );
}
