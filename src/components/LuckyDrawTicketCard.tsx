import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Gift,
  Lock,
  Sparkles,
  Ticket,
  Trophy,
  Users,
} from "lucide-react";
import { LuckyDrawVideo } from "@/components/LuckyDrawVideo";
import { CoinIcon } from "@/components/CoinIcon";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import {
  canJoinLuckyDraw,
  slotsRemaining,
  type LuckyDrawPlayerView,
  type LuckyDrawStatus,
} from "@/lib/lucky-draw";

const STATUS_PILLS: Record<LuckyDrawStatus, string> = {
  open: "border-black bg-success text-success-foreground",
  closed: "border-black bg-gold text-black",
  completed: "border-black bg-primary text-primary-foreground",
};

const STATUS_LABELS: Record<LuckyDrawStatus, string> = {
  open: "Open now",
  closed: "Awaiting results",
  completed: "Results announced",
};

export function LuckyDrawTicketCard({
  draw,
  coinBalance,
  currentUserId,
  onJoin,
  onAddCoins,
}: {
  draw: LuckyDrawPlayerView;
  coinBalance: number | null;
  currentUserId: string | null;
  onJoin: (draw: LuckyDrawPlayerView) => void;
  onAddCoins: () => void;
}) {
  const remaining = slotsRemaining(draw.filledSlots, draw.totalSlots);
  const fillPercent =
    draw.totalSlots > 0 ? Math.min(100, Math.round((draw.filledSlots / draw.totalSlots) * 100)) : 0;
  const firstPrize = draw.prizes[0];
  const morePrizes = draw.prizes.slice(1);
  const myWin = draw.winners.find((winner) => winner.userId === currentUserId);
  const joinCheck =
    coinBalance === null
      ? null
      : canJoinLuckyDraw({
          status: draw.status,
          filledSlots: draw.filledSlots,
          totalSlots: draw.totalSlots,
          joined: draw.joined,
          entryFee: draw.entryFee,
          coinBalance,
        });
  const shortfall =
    coinBalance !== null && draw.entryFee > coinBalance ? draw.entryFee - coinBalance : 0;
  const feeLabel =
    draw.entryFee > 0 ? `${draw.entryFee.toLocaleString("en-IN")} Royal Coins` : "Free entry";

  return (
    <article
      aria-labelledby={`lucky-draw-title-${draw.id}`}
      className="relative overflow-hidden rounded-2xl border-2 border-black bg-card shadow-[var(--shadow-card)]"
    >
      <div
        className="absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,#38e0ff_0%,#2358d6_55%,#ffd000_100%)]"
        aria-hidden="true"
      />
      <div className="space-y-4 p-4 pt-5 sm:p-5 sm:pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`rounded-full border px-2.5 py-1 font-display text-[11px] font-bold uppercase tracking-wide ${STATUS_PILLS[draw.status]}`}
          >
            {STATUS_LABELS[draw.status]}
          </span>
          <span className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
            Lucky Draw · {formatDateTime(draw.createdAt)}
          </span>
        </div>

        <div>
          <h2
            id={`lucky-draw-title-${draw.id}`}
            className="break-words font-display text-2xl font-black leading-tight tracking-tight text-foreground"
          >
            {draw.title}
          </h2>
          {draw.description && (
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              {draw.description}
            </p>
          )}
        </div>

        {myWin && (
          <div className="flex items-start gap-2 rounded-xl border-2 border-gold bg-gold/15 p-3">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-gold" aria-hidden="true" />
            <div>
              <p className="font-display text-sm font-black uppercase tracking-wide text-gold">
                You won
              </p>
              <p className="text-sm font-bold text-foreground">{myWin.prizeName}</p>
            </div>
          </div>
        )}

        <section
          aria-label={`Prizes for ${draw.title}`}
          className="rounded-xl border border-black bg-secondary/60 p-3"
        >
          {firstPrize ? (
            <>
              <p className="inline-flex items-center gap-1.5 font-display text-[10px] font-bold uppercase tracking-[0.16em] text-accent">
                <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                {draw.prizes.length > 1 ? "Top prize" : "Prize"}
              </p>
              <div className="mt-1.5 flex items-start gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 border-black bg-gold/25 text-gold">
                  <Trophy className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="break-words font-display text-base font-black leading-snug text-foreground">
                    {firstPrize.name}
                    {firstPrize.quantity > 1 && (
                      <span className="ml-1.5 font-sans text-xs font-bold tabular-nums text-muted-foreground">
                        ×{firstPrize.quantity}
                      </span>
                    )}
                  </p>
                  {firstPrize.description && (
                    <p className="mt-0.5 text-xs text-muted-foreground">{firstPrize.description}</p>
                  )}
                </div>
              </div>
              {morePrizes.length > 0 && (
                <ul className="mt-3 space-y-1.5 border-t border-dashed border-black/40 pt-2.5">
                  {morePrizes.map((prize) => (
                    <li
                      key={prize.id}
                      className="flex items-start justify-between gap-2 text-xs text-muted-foreground"
                    >
                      <span className="min-w-0 break-words">
                        <span className="font-bold text-foreground">{prize.name}</span>
                        {prize.description ? ` — ${prize.description}` : ""}
                      </span>
                      {prize.quantity > 1 && (
                        <span className="shrink-0 font-display font-bold tabular-nums text-foreground">
                          ×{prize.quantity}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Prizes are being finalised.</p>
          )}
        </section>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-black bg-card px-3 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              Entry fee
            </p>
            <p className="mt-1 inline-flex items-center gap-1.5 font-display text-base font-black tabular-nums text-gold">
              <CoinIcon className="h-4 w-4" />
              {draw.entryFee > 0 ? draw.entryFee.toLocaleString("en-IN") : "Free"}
            </p>
          </div>
          <div className="rounded-xl border border-black bg-card px-3 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              Slots filled
            </p>
            <p className="mt-1 flex items-center gap-1.5 font-display text-base font-black tabular-nums text-foreground">
              <Users className="h-4 w-4 text-primary" aria-hidden="true" />
              {draw.filledSlots.toLocaleString("en-IN")} / {draw.totalSlots.toLocaleString("en-IN")}
            </p>
          </div>
        </div>

        <div>
          <div
            role="progressbar"
            aria-label={`${draw.filledSlots} of ${draw.totalSlots} slots filled`}
            aria-valuemin={0}
            aria-valuemax={draw.totalSlots}
            aria-valuenow={Math.min(draw.filledSlots, draw.totalSlots)}
            className="h-2.5 overflow-hidden rounded-full border border-black bg-secondary"
          >
            <div
              className="h-full rounded-full bg-[linear-gradient(90deg,#38e0ff_0%,#2358d6_100%)] transition-[width] duration-300 motion-reduce:transition-none"
              style={{ width: `${fillPercent}%` }}
            />
          </div>
          <p className="mt-1.5 text-xs font-semibold text-muted-foreground">
            {draw.status === "open"
              ? remaining === 0
                ? "All slots are filled — no more entries."
                : `${remaining.toLocaleString("en-IN")} ${remaining === 1 ? "spot" : "spots"} left at ${feeLabel}.`
              : draw.status === "closed"
                ? "Entries are locked. The result video and winners will be posted here."
                : `${draw.filledSlots.toLocaleString("en-IN")} ${draw.filledSlots === 1 ? "entry" : "entries"} were in this draw.`}
          </p>
        </div>

        {draw.joined && draw.status !== "completed" && (
          <div className="flex min-h-12 items-center gap-2 rounded-xl border-2 border-black bg-success px-3 py-2.5 text-success-foreground">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-display text-sm font-black uppercase tracking-wide">You're in</p>
              <p className="text-xs font-semibold opacity-90">
                Entry confirmed {draw.joinedAt ? formatDateTime(draw.joinedAt) : ""}
              </p>
            </div>
          </div>
        )}

        {draw.status === "open" && !draw.joined && (
          <div className="space-y-2">
            {joinCheck === null ? (
              <Button type="button" variant="secondary" className="min-h-12 w-full" disabled>
                Checking your balance…
              </Button>
            ) : joinCheck.ok ? (
              <Button
                type="button"
                variant="glow"
                className="min-h-12 w-full"
                onClick={() => onJoin(draw)}
              >
                <Ticket className="h-4 w-4" />
                {draw.entryFee > 0
                  ? `Join for ${draw.entryFee.toLocaleString("en-IN")} Royal Coins`
                  : "Join free"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : joinCheck.reason === "Not enough Royal Coins." ? (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-12 w-full"
                  onClick={onAddCoins}
                >
                  <CoinIcon className="h-4 w-4" />
                  Add {shortfall.toLocaleString("en-IN")} Royal Coins
                </Button>
                <p className="text-center text-xs font-semibold text-muted-foreground">
                  You need {shortfall.toLocaleString("en-IN")} more to join this draw.
                </p>
              </>
            ) : (
              <>
                <Button type="button" variant="secondary" className="min-h-12 w-full" disabled>
                  <Lock className="h-4 w-4" />
                  {joinCheck.reason}
                </Button>
                <p className="text-center text-xs font-semibold text-muted-foreground">
                  {draw.joined
                    ? "Your entry is already confirmed."
                    : "Keep an eye out for the next draw."}
                </p>
              </>
            )}
          </div>
        )}

        {draw.status === "closed" && (
          <div className="flex min-h-12 items-center gap-2 rounded-xl border border-dashed border-black/60 bg-secondary/50 px-3 py-2.5">
            <Clock3 className="h-5 w-5 shrink-0 text-gold" aria-hidden="true" />
            <p className="text-xs font-semibold text-muted-foreground">
              {draw.joined
                ? "You're in. Winners are picked from all entries — watch this space."
                : "Entries have closed. Winners and the result video are coming soon."}
            </p>
          </div>
        )}
      </div>

      {draw.status === "completed" && (
        <div className="space-y-4 border-t-2 border-dashed border-black/60 bg-secondary/30 p-4 sm:p-5">
          {draw.resultVideoUrl ? (
            <section aria-label={`Result video for ${draw.title}`} className="space-y-2">
              <h3 className="inline-flex items-center gap-2 font-display text-sm font-black uppercase tracking-wider text-foreground">
                <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
                Result video
              </h3>
              <LuckyDrawVideo url={draw.resultVideoUrl} title={`${draw.title} result video`} />
            </section>
          ) : (
            <p className="text-xs font-semibold text-muted-foreground">
              The result video has not been attached yet.
            </p>
          )}

          <section aria-label={`Winners for ${draw.title}`} className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-2 font-display text-sm font-black uppercase tracking-wider text-foreground">
                <Trophy className="h-4 w-4 text-gold" aria-hidden="true" />
                Winner list
              </h3>
              <span className="font-display text-[11px] font-bold tabular-nums uppercase tracking-wider text-muted-foreground">
                {draw.winners.length} {draw.winners.length === 1 ? "winner" : "winners"}
              </span>
            </div>
            {draw.winners.length === 0 ? (
              <p className="rounded-xl border border-dashed border-black/50 bg-card/60 p-3 text-xs text-muted-foreground">
                The winner list is being finalised.
              </p>
            ) : (
              <ol className="space-y-2">
                {draw.winners.map((winner) => {
                  const isMe = winner.userId === currentUserId;
                  return (
                    <li
                      key={`${winner.rank}-${winner.userId}`}
                      className={`flex flex-wrap items-center gap-2.5 rounded-xl border-2 p-2.5 ${
                        isMe ? "border-gold bg-gold/15" : "border-black bg-card"
                      }`}
                    >
                      <span
                        className={`flex h-9 min-w-11 items-center justify-center rounded-lg border-2 border-black px-2 font-display text-sm font-black tabular-nums ${
                          winner.rank === 1
                            ? "bg-gold text-black"
                            : "bg-secondary text-secondary-foreground"
                        }`}
                      >
                        #{winner.rank}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-sm font-bold text-foreground">
                          {winner.username}
                          {isMe && (
                            <span className="ml-1.5 rounded-full border border-black bg-gold px-1.5 py-0.5 font-display text-[9px] font-black uppercase tracking-wide text-black">
                              You
                            </span>
                          )}
                        </p>
                        {winner.gameName && (
                          <p className="truncate text-[11px] font-semibold text-muted-foreground">
                            {winner.gameName}
                          </p>
                        )}
                      </div>
                      <span className="max-w-full break-words rounded-full border border-black bg-secondary px-2.5 py-1 text-right font-display text-[11px] font-bold text-foreground">
                        {winner.prizeName}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
            {draw.resultsPublishedAt && (
              <p className="text-[11px] text-muted-foreground">
                Announced {formatDateTime(draw.resultsPublishedAt)}
              </p>
            )}
          </section>
        </div>
      )}
    </article>
  );
}
