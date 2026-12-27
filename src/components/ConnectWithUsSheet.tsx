import { ChevronRight, RefreshCw, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Skeleton } from "@/components/ui/skeleton";
import { SocialPlatformIcon } from "@/components/SocialPlatformIcon";
import { useSocialLinks } from "@/hooks/useSocialLinks";
import type { SocialLink } from "@/lib/social-links";

export interface ConnectWithUsListProps {
  links: SocialLink[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}

export function ConnectWithUsList({ links, isLoading, isError, onRetry }: ConnectWithUsListProps) {
  if (isLoading) {
    return (
      <div
        className="glass-panel space-y-3 rounded-2xl p-4"
        role="status"
        aria-busy="true"
        aria-label="Loading social links"
      >
        <div className="flex items-center gap-3">
          <Skeleton className="h-11 w-11 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-3/4" />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="h-11 w-11 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="glass-panel flex flex-col items-center gap-3 rounded-2xl p-6 text-center">
        <p className="text-sm text-muted-foreground">Couldn't load our links right now.</p>
        <Button size="sm" variant="outline" onClick={onRetry}>
          <RefreshCw aria-hidden="true" />
          Try again
        </Button>
      </div>
    );
  }

  if (links.length === 0) {
    return (
      <div className="glass-panel rounded-2xl p-6 text-center">
        <p className="font-display text-sm font-bold text-cyan">No links added yet</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Official channels will appear here once they are added.
        </p>
      </div>
    );
  }

  return (
    <div className="glass-panel divide-y divide-white/10 overflow-hidden rounded-2xl">
      {links.map((link) => (
        <a
          key={link.id}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-white/5 active:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <SocialPlatformIcon platform={link.platform} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-display text-sm font-bold sm:text-base">
              {link.label}
            </span>
            {link.subtitle ? (
              <span className="block truncate text-xs text-muted-foreground sm:text-sm">
                {link.subtitle}
              </span>
            ) : null}
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ))}
    </div>
  );
}

export function ConnectWithUsSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data, isLoading, isError, refetch } = useSocialLinks();

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="rounded-t-2xl border-t border-white/10 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <DrawerHeader className="items-center gap-3 px-0 pb-4 pt-3">
          <div className="flex items-center justify-center gap-3">
            <span
              className="glow-cyan flex h-11 w-11 items-center justify-center rounded-full border border-black bg-cyan text-accent-foreground"
              aria-hidden="true"
            >
              <Share2 className="h-5 w-5" />
            </span>
            <DrawerTitle className="font-display text-xl font-black tracking-tight text-cyan">
              Connect With Us
            </DrawerTitle>
          </div>
          <DrawerDescription className="sr-only">
            Open our official channels in a new tab.
          </DrawerDescription>
        </DrawerHeader>
        <ConnectWithUsList
          links={data ?? []}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
        />
      </DrawerContent>
    </Drawer>
  );
}
