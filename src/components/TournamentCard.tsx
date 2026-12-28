import type { ReactNode } from "react";
import { Check, Clock, Crosshair, Flag, Lock, MapPin, Radio, Users } from "lucide-react";
import { CoinAmount } from "@/components/CoinIcon";
import { Button } from "@/components/ui/button";
import {
  availableSlots,
  formatCountdown,
  getTournamentState,
  matchTypeLabel,
  msUntilStart,
  normalizeSurvivalPayouts,
  teamModeLabel,
} from "@/lib/tournament-state";

export interface TournamentCardData {
  id: string;
  title: string;
  game: string;
  map: string | null;
  mode: string | null;
  team_mode: string | null;
  match_type: string;
  entry_fee: number;
  prize_pool: number;
  per_kill: number;
  total_slots: number;
  start_time: string;
  status: string;
  registration_closes_at: string | null;
  custom_description: string | null;
  survival_payouts: unknown;
}

type Props = {
  tournament: TournamentCardData;
  joined: boolean;
  takenSlots: number;
  now: number;
  joining: boolean;
  onJoin: () => void;
};

export function TournamentCard({ tournament: t, joined, takenSlots, now, joining, onJoin }: Props) {
  const total = Math.max(0, t.total_slots);
  const available = availableSlots(total, takenSlots);
  const state = getTournamentState(t, { joined, slotsFull: total > 0 && available === 0, now });
  const matchType = matchTypeLabel(t.match_type);
  const normalizedMatchType = (t.match_type ?? "").toLowerCase().replace(/[\s-]+/g, "_");
  const payouts =
    normalizedMatchType === "survival" ? normalizeSurvivalPayouts(t.survival_payouts) : [];
  const countdown = formatCountdown(msUntilStart(t.start_time, now));
  const filledPercent = total > 0 ? Math.min(100, Math.round((takenSlots / total) * 100)) : 0;
  const description = t.custom_description?.trim();

  return (
    <article className="glass-panel relative overflow-hidden rounded-xl border-l-4 border-l-accent p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge>{matchType}</Badge>
            <Badge>{teamModeLabel(t.team_mode, t.mode)}</Badge>
            {t.map && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                <MapPin className="h-3 w-3 text-primary" aria-hidden="true" /> {t.map}
              </span>
            )}
          </div>
          <h2 className="mt-1.5 break-words font-display text-lg font-bold leading-tight">
            {t.title}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {new Date(t.start_time).toLocaleString("en-IN", {
              day: "2-digit",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        </div>

        <div
          className={`flex shrink-0 flex-col items-start rounded-lg border border-black px-3 py-2 ring-1 ring-inset sm:items-end ${
            state === "live"
              ? "bg-destructive text-destructive-foreground ring-black"
              : state === "finished"
                ? "bg-muted text-muted-foreground ring-[#65AFFF]/25"
                : "bg-background/70 text-foreground ring-[#65AFFF]/25"
          }`}
        >
          {state === "live" ? (
            <span className="inline-flex items-center gap-1.5 font-display text-xs font-black uppercase tracking-widest">
              <Radio className="h-3.5 w-3.5 motion-safe:animate-pulse" aria-hidden="true" /> Live
              now
            </span>
          ) : state === "finished" ? (
            <span className="inline-flex items-center gap-1.5 font-display text-xs font-black uppercase tracking-widest">
              <Flag className="h-3.5 w-3.5" aria-hidden="true" /> Finished
            </span>
          ) : (
            <>
              <span className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                Starts in
              </span>
              <span
                className="inline-flex items-center gap-1.5 font-display text-sm font-black tabular-nums"
                aria-live="off"
              >
                <Clock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                {countdown}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-lg bg-background/50 px-3 py-2 ring-1 ring-inset ring-[#65AFFF]/15">
        <span className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
          Prize Pool
        </span>
        <CoinAmount
          value={t.prize_pool}
          className="text-base text-accent"
          iconClassName="h-5 w-5"
        />
      </div>

      <div className="mt-3 space-y-2 text-xs">
        {normalizedMatchType === "per_kill" && (
          <div className="flex items-center justify-between gap-3 rounded-lg bg-background/50 px-3 py-2 ring-1 ring-inset ring-[#65AFFF]/15">
            <span className="inline-flex items-center gap-1.5 font-semibold text-muted-foreground">
              <Crosshair className="h-3.5 w-3.5 text-accent" aria-hidden="true" /> Per Kill
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CoinAmount
                value={t.per_kill}
                className="text-sm text-accent"
                iconClassName="h-4 w-4"
              />
              <span className="text-muted-foreground">per elimination</span>
            </span>
          </div>
        )}

        {normalizedMatchType === "survival" && payouts.length > 0 && (
          <div className="rounded-lg bg-background/50 px-3 py-2 ring-1 ring-inset ring-[#65AFFF]/15">
            <p className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              Top {payouts[payouts.length - 1].rank} Payouts
            </p>
            <ul className="mt-1.5 space-y-1.5">
              {payouts.map((payout) => (
                <li key={payout.rank} className="flex items-center justify-between gap-3">
                  <span className="font-semibold text-muted-foreground tabular-nums">
                    #{payout.rank}
                  </span>
                  <CoinAmount
                    value={payout.prize}
                    className="text-sm text-accent"
                    iconClassName="h-4 w-4"
                  />
                </li>
              ))}
            </ul>
          </div>
        )}

        {normalizedMatchType === "custom" && (
          <div className="rounded-lg bg-background/50 px-3 py-2 ring-1 ring-inset ring-[#65AFFF]/15">
            <p className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              Custom Match
            </p>
            <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-foreground">
              {description || "Match rules announced by the admin before start."}
            </p>
          </div>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-lg bg-background/50 px-3 py-2 ring-1 ring-inset ring-[#65AFFF]/15">
          <p className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
            Entry Fee
          </p>
          <CoinAmount value={t.entry_fee} className="mt-0.5 text-sm" iconClassName="h-4 w-4" />
        </div>
        <div className="rounded-lg bg-background/50 px-3 py-2 ring-1 ring-inset ring-[#65AFFF]/15">
          <p className="inline-flex items-center gap-1 font-display text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
            <Users className="h-3 w-3" aria-hidden="true" /> Slots Left
          </p>
          <p className="mt-0.5 font-display text-sm font-bold tabular-nums">
            {available} <span className="text-muted-foreground">/ {total}</span>
          </p>
        </div>
      </div>

      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-background/60" aria-hidden="true">
        <div
          className={`h-full rounded-full transition-[width] motion-reduce:transition-none ${
            filledPercent >= 100 ? "bg-destructive" : "bg-primary"
          }`}
          style={{ width: `${filledPercent}%` }}
        />
      </div>

      <div className="mt-4">
        {state === "join" && (
          <Button variant="glow" className="w-full" disabled={joining} onClick={onJoin}>
            {joining ? (
              "Joining…"
            ) : (
              <span className="inline-flex items-center justify-center gap-1.5">
                Join Match
                <span aria-hidden="true">·</span>
                <CoinAmount value={t.entry_fee} iconClassName="h-4 w-4" />
              </span>
            )}
          </Button>
        )}
        {state === "joined" && (
          <Button variant="secondary" className="w-full text-success" disabled>
            <Check className="h-4 w-4" aria-hidden="true" /> Joined
          </Button>
        )}
        {state === "registration_closed" && (
          <Button variant="secondary" className="w-full text-muted-foreground" disabled>
            <Lock className="h-4 w-4" aria-hidden="true" /> Registration Closed
          </Button>
        )}
        {state === "live" && (
          <Button variant="secondary" className="w-full text-destructive" disabled>
            <Radio className="h-4 w-4" aria-hidden="true" /> Live Now
          </Button>
        )}
        {state === "finished" && (
          <Button variant="outline" className="w-full text-muted-foreground" disabled>
            <Flag className="h-4 w-4" aria-hidden="true" /> Finished
          </Button>
        )}
      </div>
    </article>
  );
}

function Badge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full border border-black bg-muted px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider text-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25">
      {children}
    </span>
  );
}
