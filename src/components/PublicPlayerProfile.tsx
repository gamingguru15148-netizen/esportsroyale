import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronRight,
  Clock,
  Loader2,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Swords,
  Trophy,
  UserPlus,
  Users,
  UserX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CoinAmount } from "@/components/CoinIcon";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { formatDateOnly } from "@/lib/format";
import type { PlayerRelation } from "@/lib/friends";
import type { PublicFriend, PublicProfilePayload } from "@/lib/public-profile";

export type ProfilePlayerRef = { id: string; username: string };

export function PublicPlayerProfileView({
  data,
  busyPlayerId,
  onAddFriend,
  onAcceptRequest,
}: {
  data: PublicProfilePayload;
  busyPlayerId: string | null;
  onAddFriend: (player: ProfilePlayerRef) => void;
  onAcceptRequest: (requestId: string, player: ProfilePlayerRef) => void;
}) {
  const { profile, stats, friends, isSelf, relation, incomingRequestId } = data;

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Button asChild variant="outline" className="-ml-2">
          <Link to="/friends">
            <ArrowLeft aria-hidden="true" />
            Friends
          </Link>
        </Button>
        <span className="rounded-full border border-black/70 bg-card px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-foreground ring-1 ring-inset ring-[#65AFFF]/25">
          Public player card
        </span>
      </div>

      <section
        className="glass-panel relative overflow-hidden rounded-2xl p-5 sm:p-6"
        aria-labelledby="public-player-name"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-80"
          style={{ backgroundImage: "var(--gradient-glow)" }}
        />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-start">
          <PlayerAvatar
            avatarUrl={profile.avatarUrl}
            name={profile.username}
            ringColor={profile.ringColor}
            className="h-24 w-24 text-3xl ring-2"
            fallbackClassName="text-3xl"
          />

          <div className="min-w-0 flex-1">
            <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
              Player profile
            </p>
            <h1
              id="public-player-name"
              className="mt-1 break-words font-display text-3xl font-black leading-tight tracking-tight text-foreground sm:text-4xl"
            >
              {profile.username}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-black/70 bg-surface/75 px-3 py-1 text-xs font-semibold text-muted-foreground ring-1 ring-inset ring-[#65AFFF]/20">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                Member since {formatDateOnly(profile.memberSince)}
              </span>
              {isSelf ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-black/70 bg-accent/15 px-3 py-1 text-xs font-bold text-accent ring-1 ring-inset ring-accent/30">
                  Your public view
                </span>
              ) : null}
            </div>
            <p className="mt-3 flex max-w-lg items-start gap-2 text-xs leading-5 text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              Only public player details are shown. Contact information and wallet activity stay
              private.
            </p>
          </div>

          <div className="w-full shrink-0 sm:w-48">
            <RelationAction
              isSelf={isSelf}
              relation={relation}
              busy={busyPlayerId === profile.id}
              onAdd={() => onAddFriend(profile)}
              onAccept={() => {
                if (incomingRequestId) onAcceptRequest(incomingRequestId, profile);
              }}
            />
          </div>
        </div>
      </section>

      <section className="glass-panel rounded-2xl p-5" aria-labelledby="public-career-stats">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-display text-[11px] font-bold uppercase tracking-[0.25em] text-accent">
              Career stats
            </p>
            <h2
              id="public-career-stats"
              className="mt-0.5 font-display text-xl font-black tracking-tight"
            >
              Tournament record
            </h2>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-black bg-card text-accent shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25">
            <Trophy className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <StatTile label="Matches played" value={stats.matchesPlayed.toLocaleString("en-IN")} />
          <StatTile label="Matches won" value={stats.matchesWon.toLocaleString("en-IN")} />
          <StatTile
            label="Win rate"
            value={
              stats.matchesPlayed > 0
                ? `${Math.round((stats.matchesWon / stats.matchesPlayed) * 100)}%`
                : "—"
            }
          />
          <StatTile
            label="Winnings"
            value={
              <CoinAmount
                value={stats.winnings}
                className="text-xl text-foreground sm:text-2xl"
                iconClassName="h-4 w-4"
              />
            }
          />
        </dl>
        {stats.matchesPlayed === 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">No tournament results recorded yet.</p>
        ) : null}
      </section>

      <section className="glass-panel rounded-2xl p-5" aria-labelledby="public-free-fire-details">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-black bg-card text-accent ring-1 ring-inset ring-[#65AFFF]/25">
            <Swords className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2
            id="public-free-fire-details"
            className="font-display text-xl font-black tracking-tight"
          >
            Free Fire details
          </h2>
        </div>

        <dl className="mt-4 grid gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-black/70 bg-muted/55 px-4 py-3">
            <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              In-game name
            </dt>
            <dd className="mt-1 break-words font-display text-base font-bold">
              {profile.gameName ?? <span className="text-muted-foreground">Not added</span>}
            </dd>
          </div>
          <div className="rounded-xl border border-black/70 bg-muted/55 px-4 py-3">
            <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Game UID
            </dt>
            <dd className="mt-1 break-all font-display text-base font-bold tabular-nums">
              {profile.gameUid ?? <span className="text-muted-foreground">Not added</span>}
            </dd>
          </div>
        </dl>
        {!profile.gameName && !profile.gameUid ? (
          <p className="mt-3 text-xs text-muted-foreground">
            This player has not added their Free Fire details yet.
          </p>
        ) : null}
      </section>

      <section className="glass-panel rounded-2xl p-5" aria-labelledby="public-player-friends">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-display text-[11px] font-bold uppercase tracking-[0.25em] text-accent">
              Squad circle
            </p>
            <h2
              id="public-player-friends"
              className="mt-0.5 font-display text-xl font-black tracking-tight"
            >
              Friends
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Visit a friend&apos;s card or send them a friend request.
            </p>
          </div>
          <span className="inline-flex min-h-8 shrink-0 items-center rounded-full border border-black/70 bg-card px-3 font-display text-xs font-bold tabular-nums text-accent ring-1 ring-inset ring-[#65AFFF]/25">
            {stats.friends.toLocaleString("en-IN")}
          </span>
        </div>

        {friends.length === 0 ? (
          <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed border-muted-foreground/35 bg-muted/30 px-4 py-8 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full border border-black bg-card text-muted-foreground ring-1 ring-inset ring-[#65AFFF]/20">
              <Users className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-3 font-display text-sm font-bold">
              {isSelf ? "No friends yet" : `${profile.username} has no friends yet`}
            </p>
            <p className="mt-1 max-w-xs text-xs leading-5 text-muted-foreground">
              {isSelf
                ? "Find players and send a friend request to start your list."
                : relation === "none"
                  ? "Be the first to send them a friend request."
                  : "Their friends will appear here once they add someone."}
            </p>
            {isSelf ? (
              <Button asChild variant="outline" className="mt-4">
                <Link to="/friends">
                  <UserPlus aria-hidden="true" />
                  Find players
                </Link>
              </Button>
            ) : relation === "none" ? (
              <Button
                className="mt-4"
                disabled={busyPlayerId === profile.id}
                onClick={() => onAddFriend(profile)}
              >
                {busyPlayerId === profile.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <UserPlus aria-hidden="true" />
                )}
                Add friend
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="mt-4 space-y-2">
            {friends.map((friend) => (
              <FriendRow
                key={friend.id}
                friend={friend}
                isSelf={isSelf}
                busy={busyPlayerId === friend.id}
                onAdd={() => onAddFriend(friend)}
                onAccept={() => {
                  if (friend.incomingRequestId) {
                    onAcceptRequest(friend.incomingRequestId, friend);
                  }
                }}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function RelationAction({
  isSelf,
  relation,
  busy,
  onAdd,
  onAccept,
}: {
  isSelf: boolean;
  relation: PlayerRelation;
  busy: boolean;
  onAdd: () => void;
  onAccept: () => void;
}) {
  if (isSelf) {
    return (
      <Button asChild variant="outline" className="w-full">
        <Link to="/profile">
          <Pencil aria-hidden="true" />
          Edit profile
        </Link>
      </Button>
    );
  }

  if (relation === "friend") {
    return (
      <div className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-black bg-success/15 px-4 font-display text-sm font-bold text-success ring-1 ring-inset ring-success/30">
        <Check className="h-4 w-4" aria-hidden="true" />
        Friends
      </div>
    );
  }

  if (relation === "outgoing") {
    return (
      <Button variant="outline" className="w-full" disabled>
        <Clock aria-hidden="true" />
        Request sent
      </Button>
    );
  }

  if (relation === "incoming") {
    return (
      <Button variant="success" className="w-full" disabled={busy} onClick={onAccept}>
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <UserPlus aria-hidden="true" />
        )}
        {busy ? "Accepting..." : "Accept request"}
      </Button>
    );
  }

  return (
    <Button className="w-full" disabled={busy} onClick={onAdd}>
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        <UserPlus aria-hidden="true" />
      )}
      {busy ? "Sending..." : "Add friend"}
    </Button>
  );
}

function FriendRow({
  friend,
  isSelf,
  busy,
  onAdd,
  onAccept,
}: {
  friend: PublicFriend;
  isSelf: boolean;
  busy: boolean;
  onAdd: () => void;
  onAccept: () => void;
}) {
  return (
    <li className="flex items-center gap-2 rounded-xl border border-black/70 bg-card/65 p-2 ring-1 ring-inset ring-[#65AFFF]/20 sm:gap-3 sm:p-2.5">
      <Link
        to="/players/$userId"
        params={{ userId: friend.id }}
        className="-m-1 flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 transition-colors hover:bg-surface/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        aria-label={`View ${friend.username}'s player card`}
      >
        <PlayerAvatar
          avatarUrl={friend.avatarUrl}
          name={friend.username}
          ringColor={friend.ringColor}
          className="h-11 w-11 text-base ring-2"
          fallbackClassName="text-base"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-sm font-bold tracking-wide">{friend.username}</p>
          <p className="truncate text-xs text-muted-foreground">
            {friend.gameName ? friend.gameName : "View player card"}
          </p>
        </div>
      </Link>

      {isSelf ? (
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      ) : busy ? (
        <Button size="sm" className="h-11 min-w-18 px-3" disabled>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span className="sr-only">Updating friend status</span>
        </Button>
      ) : friend.relation === "friend" ? (
        <span className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-black bg-success/15 px-3 font-display text-xs font-bold text-success ring-1 ring-inset ring-success/30">
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          Friends
        </span>
      ) : friend.relation === "outgoing" ? (
        <span
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-black bg-surface px-3 font-display text-xs font-bold text-muted-foreground ring-1 ring-inset ring-[#65AFFF]/20"
          aria-label="Friend request sent"
        >
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          Sent
        </span>
      ) : friend.relation === "incoming" ? (
        <Button
          size="sm"
          variant="success"
          className="h-11 shrink-0 px-3"
          onClick={onAccept}
          aria-label={`Accept ${friend.username}'s friend request`}
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          Accept
        </Button>
      ) : (
        <Button
          size="sm"
          className="h-11 shrink-0 px-3"
          onClick={onAdd}
          aria-label={`Add ${friend.username} as a friend`}
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Add
        </Button>
      )}
    </li>
  );
}

function StatTile({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-black/70 bg-muted/55 px-3 py-3">
      <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </dt>
      <dd className="mt-1 font-display text-2xl font-black tabular-nums leading-none text-foreground">
        {value}
      </dd>
    </div>
  );
}

export function PublicPlayerProfileSkeleton() {
  return (
    <div className="space-y-5 sm:space-y-6" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading player profile…</span>
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-11 w-24 rounded-lg" />
        <Skeleton className="h-4 w-32 rounded" />
      </div>
      <div className="glass-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <Skeleton className="h-24 w-24 shrink-0 rounded-full" />
          <div className="flex-1 space-y-3">
            <Skeleton className="h-3 w-24 rounded" />
            <Skeleton className="h-9 w-48 max-w-full rounded-lg" />
            <Skeleton className="h-7 w-44 max-w-full rounded-full" />
            <Skeleton className="h-4 w-full max-w-md rounded" />
          </div>
          <Skeleton className="h-11 w-full rounded-lg sm:w-48" />
        </div>
      </div>
      <div className="glass-panel rounded-2xl p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-3 w-24 rounded" />
            <Skeleton className="h-6 w-40 rounded" />
          </div>
          <Skeleton className="h-10 w-10 rounded-xl" />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
            <Skeleton key={item} className="h-20 rounded-xl" />
          ))}
        </div>
      </div>
      <div className="glass-panel rounded-2xl p-5">
        <Skeleton className="h-6 w-40 rounded" />
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          <Skeleton className="h-18 rounded-xl" />
          <Skeleton className="h-18 rounded-xl" />
        </div>
      </div>
      <div className="glass-panel rounded-2xl p-5">
        <Skeleton className="h-6 w-28 rounded" />
        <div className="mt-4 space-y-2">
          {[0, 1, 2].map((item) => (
            <Skeleton key={item} className="h-16 rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function PublicPlayerProfileUnavailable({
  notFound = false,
  message,
  onRetry,
}: {
  notFound?: boolean;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="space-y-5">
      <Button asChild variant="outline" className="-ml-2">
        <Link to="/friends">
          <ArrowLeft aria-hidden="true" />
          Friends
        </Link>
      </Button>
      <section
        className="glass-panel flex flex-col items-center rounded-2xl px-5 py-10 text-center sm:py-12"
        role="alert"
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-full border border-black bg-card text-accent shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25">
          {notFound ? (
            <UserX className="h-6 w-6" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-6 w-6" aria-hidden="true" />
          )}
        </span>
        <h1 className="mt-4 font-display text-2xl font-black tracking-tight">
          {notFound ? "Player not found" : "Could not load this player"}
        </h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
          {notFound
            ? "This player may have deactivated their account, or the profile link is incorrect."
            : (message ?? "The player card did not load. Check your connection and try again.")}
        </p>
        <div className="mt-5 flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
          {!notFound && onRetry ? (
            <Button onClick={onRetry}>
              <RefreshCw aria-hidden="true" />
              Try again
            </Button>
          ) : null}
          <Button asChild variant={notFound ? "default" : "outline"}>
            <Link to="/friends">
              <ArrowLeft aria-hidden="true" />
              Back to friends
            </Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
