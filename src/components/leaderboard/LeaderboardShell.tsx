import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  LeaderboardBoard,
  LeaderboardBoardSkeleton,
  LeaderboardErrorState,
} from "@/components/leaderboard/LeaderboardBoard";
import { LEADERBOARD_SECTIONS } from "@/components/leaderboard/sections";
import type { LeaderboardData } from "@/lib/leaderboard.functions";

export function LeaderboardShell({
  data,
  loading,
  error,
  onRetry,
  previewNote,
}: {
  data?: LeaderboardData;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  previewNote?: string;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <header className="glass-panel rounded-xl px-4 py-4">
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
          Season Standings
        </p>
        <h1 className="mt-1 font-display text-2xl font-black tracking-wide">Leaderboard</h1>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          Kills, Booyah wins and approved referrals from every settled match.
        </p>
      </header>

      {previewNote ? (
        <p className="glass-panel rounded-xl px-4 py-2.5 text-center text-xs text-muted-foreground">
          {previewNote}
        </p>
      ) : null}

      <p className="glass-panel rounded-xl px-4 py-3 text-center font-display text-sm font-bold tracking-wide text-primary">
        Leaderboard rewards are incoming.
      </p>

      <Tabs defaultValue="kills">
        <TabsList className="grid h-auto w-full grid-cols-3 gap-1 p-1">
          {LEADERBOARD_SECTIONS.map((section) => {
            const Icon = section.icon;
            return (
              <TabsTrigger
                key={section.id}
                value={section.id}
                className="flex min-h-12 flex-col gap-0.5 px-1.5 py-1.5 text-xs leading-tight data-[state=inactive]:text-muted-foreground sm:flex-row sm:gap-1.5 sm:px-3"
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {section.label}
              </TabsTrigger>
            );
          })}
        </TabsList>

        {LEADERBOARD_SECTIONS.map((section) => (
          <TabsContent key={section.id} value={section.id} className="mt-4 focus-visible:ring-0">
            {loading ? (
              <LeaderboardBoardSkeleton />
            ) : error ? (
              <LeaderboardErrorState onRetry={onRetry} />
            ) : (
              <LeaderboardBoard
                section={section}
                players={data?.[section.id] ?? { weekly: [], allTime: [] }}
              />
            )}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
