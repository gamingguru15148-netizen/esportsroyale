import { useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, MessageCircle, Search, UserMinus, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { FriendsChatDialog } from "@/components/FriendsChatDialog";
import { useSession } from "@/hooks/useAuth";
import { useFriendsData, useUnreadMessages, type FriendProfile } from "@/hooks/useFriends";
import { friendErrorMessage, friendSearchSchema, type PlayerRelation } from "@/lib/friends";
import {
  removeFriend,
  respondFriendRequest,
  searchPlayers,
  sendFriendRequest,
} from "@/lib/friends.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/friends")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Friends — Esports Royale" },
      {
        name: "description",
        content: "Add friends on Esports Royale and team up for tournaments and challenges.",
      },
      { property: "og:title", content: "Friends — Esports Royale" },
      { property: "og:description", content: "Add friends and team up for matches." },
    ],
  }),
  component: FriendsPage,
});

type SearchResult = {
  id: string;
  username: string;
  avatarUrl: string | null;
  ringColor: string | null;
  gameName: string | null;
  relation: PlayerRelation;
};

function FriendsPage() {
  const { userId } = useSession();
  const queryClient = useQueryClient();
  const friendsQuery = useFriendsData(userId);
  const unreadQuery = useUnreadMessages(userId);

  const overview = friendsQuery.data?.overview;
  const profiles = friendsQuery.data?.profiles ?? new Map<string, FriendProfile>();
  const unreadBySender = unreadQuery.data ?? {};

  const [chatFriend, setChatFriend] = useState<FriendProfile | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<{
    userId: string;
    username: string;
    kind: "friend" | "outgoing";
  } | null>(null);

  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const incomingCount = overview?.incoming.length ?? 0;
  const friendCount = overview?.friends.length ?? 0;

  function refreshFriends() {
    void queryClient.invalidateQueries({ queryKey: ["friends", userId] });
    void queryClient.invalidateQueries({ queryKey: ["friend_messages_unread", userId] });
    void queryClient.invalidateQueries({ queryKey: ["friend_messages", userId] });
  }

  async function handleSearch(event?: React.FormEvent) {
    event?.preventDefault();
    const parsed = friendSearchSchema.safeParse({ query });
    if (!parsed.success) {
      setSearchError(parsed.error.issues[0]?.message ?? "Enter a username to search.");
      setResults(null);
      return;
    }
    setSearching(true);
    setSearchError("");
    try {
      const res = await searchPlayers({ data: parsed.data });
      if (!res.ok) {
        setSearchError(res.error);
        setResults(null);
        return;
      }
      setResults(res.players);
    } catch (err) {
      setSearchError(friendErrorMessage(err));
      setResults(null);
    } finally {
      setSearching(false);
    }
  }

  async function handleSendRequest(player: SearchResult) {
    setBusyKey(`search:${player.id}`);
    try {
      const res = await sendFriendRequest({ data: { userId: player.id } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.status === "accepted") {
        toast.success(res.already ? "You are already friends." : "You are now friends!");
      } else {
        toast.success(res.already ? "Friend request already sent." : "Friend request sent.");
      }
      setResults((current) =>
        current
          ? current.map((row) =>
              row.id === player.id
                ? {
                    ...row,
                    relation: res.status === "accepted" ? "friend" : "outgoing",
                  }
                : row,
            )
          : current,
      );
      refreshFriends();
    } catch (err) {
      toast.error(friendErrorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRespond(requestId: string, accept: boolean, username: string) {
    setBusyKey(`request:${requestId}`);
    try {
      const res = await respondFriendRequest({ data: { requestId, accept } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(accept ? `You are now friends with ${username}.` : "Friend request declined.");
      refreshFriends();
    } catch (err) {
      toast.error(friendErrorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRemove(playerId: string, label: string) {
    setBusyKey(`remove:${playerId}`);
    try {
      const res = await removeFriend({ data: { friendId: playerId } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(label);
      if (chatFriend?.id === playerId) setChatFriend(null);
      setResults((current) =>
        current
          ? current.map((row) =>
              row.id === playerId ? { ...row, relation: "none" as PlayerRelation } : row,
            )
          : current,
      );
      refreshFriends();
    } catch (err) {
      toast.error(friendErrorMessage(err));
    } finally {
      setBusyKey(null);
      setConfirmRemove(null);
    }
  }

  if (!userId) {
    return (
      <div className="space-y-5">
        <p className="text-sm text-muted-foreground">Sign in to see your friends.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
          Squad Up
        </p>
        <h1 className="mt-1 font-display text-2xl font-black tracking-wide">Friends</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Send friend requests, accept invites and chat with your friends.
        </p>
      </div>

      <Tabs defaultValue="friends" className="space-y-4">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="friends">
            Friends{friendCount > 0 ? ` (${friendCount})` : ""}
          </TabsTrigger>
          <TabsTrigger value="requests">
            Requests{incomingCount > 0 ? ` (${incomingCount})` : ""}
          </TabsTrigger>
          <TabsTrigger value="find">Find Players</TabsTrigger>
        </TabsList>

        <TabsContent value="friends" className="space-y-3">
          {friendsQuery.isLoading ? (
            <p className="glass-panel rounded-xl px-4 py-8 text-center text-sm text-muted-foreground">
              Loading friends…
            </p>
          ) : friendsQuery.isError ? (
            <p className="glass-panel rounded-xl px-4 py-8 text-center text-sm text-destructive">
              Could not load your friends. Pull down to retry.
            </p>
          ) : (overview?.friends.length ?? 0) === 0 ? (
            <section className="glass-panel flex flex-col items-center gap-3 rounded-xl px-6 py-10 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full border border-black bg-card text-accent shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25">
                <UserPlus className="h-6 w-6" aria-hidden="true" />
              </span>
              <h2 className="font-display text-base font-bold uppercase tracking-wider">
                No friends yet
              </h2>
              <p className="max-w-xs text-sm text-muted-foreground">
                Open Find Players to search by username and send a friend request.
              </p>
            </section>
          ) : (
            <ul className="space-y-2">
              {(overview?.friends ?? []).map((friend) => {
                const profile = profiles.get(friend.userId);
                const username = profile?.username ?? "Player";
                const unread = unreadBySender[friend.userId] ?? 0;
                return (
                  <li
                    key={friend.requestId}
                    className="glass-panel flex items-center gap-3 rounded-xl px-3 py-3"
                  >
                    <Link
                      to="/players/$userId"
                      params={{ userId: friend.userId }}
                      className="-m-1 flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 transition-colors hover:bg-surface/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                      aria-label={`View ${username}'s player card`}
                    >
                      <PlayerAvatar
                        avatarUrl={profile?.avatarUrl}
                        name={username}
                        ringColor={profile?.ringColor}
                        className="ring-2"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-sm font-bold tracking-wide">
                          {username}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Friends since{" "}
                          {new Date(friend.since).toLocaleDateString([], {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </p>
                      </div>
                    </Link>
                    <Button
                      size="sm"
                      onClick={() => {
                        setChatFriend(
                          profile ?? {
                            id: friend.userId,
                            username,
                            avatarUrl: null,
                            ringColor: null,
                          },
                        );
                      }}
                      className="relative"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Chat
                      {unread > 0 ? (
                        <Badge
                          variant="destructive"
                          className="absolute -right-2 -top-2 h-5 min-w-5 justify-center rounded-full px-1 text-[10px]"
                        >
                          {unread > 9 ? "9+" : unread}
                        </Badge>
                      ) : null}
                    </Button>
                    <Button
                      size="icon"
                      variant="cancel"
                      aria-label={`Remove ${username}`}
                      disabled={busyKey === `remove:${friend.userId}`}
                      onClick={() =>
                        setConfirmRemove({
                          userId: friend.userId,
                          username,
                          kind: "friend",
                        })
                      }
                    >
                      {busyKey === `remove:${friend.userId}` ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <UserMinus className="h-4 w-4" />
                      )}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="requests" className="space-y-4">
          <section className="space-y-2">
            <h2 className="font-display text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Incoming requests
            </h2>
            {(overview?.incoming.length ?? 0) === 0 ? (
              <p className="glass-panel rounded-xl px-4 py-4 text-sm text-muted-foreground">
                No incoming friend requests.
              </p>
            ) : (
              <ul className="space-y-2">
                {(overview?.incoming ?? []).map((request) => {
                  const username = profiles.get(request.userId)?.username ?? "Player";
                  return (
                    <li
                      key={request.requestId}
                      className="glass-panel flex items-center gap-3 rounded-xl px-3 py-3"
                    >
                      <PlayerAvatar
                        avatarUrl={profiles.get(request.userId)?.avatarUrl}
                        name={username}
                        ringColor={profiles.get(request.userId)?.ringColor}
                        className="ring-2"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-sm font-bold tracking-wide">
                          {username}
                        </p>
                        <p className="text-xs text-muted-foreground">Wants to be friends</p>
                      </div>
                      <Button
                        size="sm"
                        variant="success"
                        disabled={busyKey === `request:${request.requestId}`}
                        onClick={() => void handleRespond(request.requestId, true, username)}
                      >
                        <Check className="h-4 w-4" />
                        Accept
                      </Button>
                      <Button
                        size="sm"
                        variant="cancel"
                        disabled={busyKey === `request:${request.requestId}`}
                        onClick={() => void handleRespond(request.requestId, false, username)}
                      >
                        <X className="h-4 w-4" />
                        Decline
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Sent requests
            </h2>
            {(overview?.outgoing.length ?? 0) === 0 ? (
              <p className="glass-panel rounded-xl px-4 py-4 text-sm text-muted-foreground">
                You have no pending friend requests.
              </p>
            ) : (
              <ul className="space-y-2">
                {(overview?.outgoing ?? []).map((request) => {
                  const username = profiles.get(request.userId)?.username ?? "Player";
                  return (
                    <li
                      key={request.requestId}
                      className="glass-panel flex items-center gap-3 rounded-xl px-3 py-3"
                    >
                      <PlayerAvatar
                        avatarUrl={profiles.get(request.userId)?.avatarUrl}
                        name={username}
                        ringColor={profiles.get(request.userId)?.ringColor}
                        className="ring-2"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-sm font-bold tracking-wide">
                          {username}
                        </p>
                        <p className="text-xs text-muted-foreground">Waiting for a reply</p>
                      </div>
                      <Button
                        size="sm"
                        variant="cancel"
                        disabled={busyKey === `remove:${request.userId}`}
                        onClick={() =>
                          setConfirmRemove({
                            userId: request.userId,
                            username,
                            kind: "outgoing",
                          })
                        }
                      >
                        Cancel
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </TabsContent>

        <TabsContent value="find" className="space-y-4">
          <form onSubmit={handleSearch} className="flex items-center gap-2">
            <Input
              ref={searchInputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by username"
              aria-label="Search players by username"
              autoComplete="off"
              maxLength={40}
            />
            <Button type="submit" disabled={searching}>
              {searching ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              Search
            </Button>
          </form>
          {searchError ? <p className="text-xs text-destructive">{searchError}</p> : null}

          {results === null ? (
            <p className="glass-panel rounded-xl px-4 py-6 text-center text-sm text-muted-foreground">
              Type a username (at least 2 characters) to find players.
            </p>
          ) : results.length === 0 ? (
            <p className="glass-panel rounded-xl px-4 py-6 text-center text-sm text-muted-foreground">
              No players found with that username.
            </p>
          ) : (
            <ul className="space-y-2">
              {results.map((player) => {
                const busy = busyKey === `search:${player.id}`;
                return (
                  <li
                    key={player.id}
                    className="glass-panel flex items-center gap-3 rounded-xl px-3 py-3"
                  >
                    <Link
                      to="/players/$userId"
                      params={{ userId: player.id }}
                      className="-m-1 flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 transition-colors hover:bg-surface/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                      aria-label={`View ${player.username}'s player card`}
                    >
                      <PlayerAvatar
                        avatarUrl={player.avatarUrl}
                        name={player.username}
                        ringColor={player.ringColor}
                        className="ring-2"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-sm font-bold tracking-wide">
                          {player.username}
                        </p>
                        {player.gameName ? (
                          <p className="truncate text-xs text-muted-foreground">
                            {player.gameName}
                          </p>
                        ) : null}
                      </div>
                    </Link>
                    {player.relation === "friend" ? (
                      <Badge variant="success">Friends</Badge>
                    ) : player.relation === "outgoing" ? (
                      <Badge variant="outline" className="text-purple-400">
                        Request sent
                      </Badge>
                    ) : player.relation === "incoming" ? (
                      <Badge variant="outline" className="text-purple-400">
                        Sent you a request
                      </Badge>
                    ) : (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleSendRequest(player)}
                      >
                        {busy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <UserPlus className="h-4 w-4" />
                        )}
                        Add Friend
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </TabsContent>
      </Tabs>

      {chatFriend ? (
        <FriendsChatDialog
          userId={userId}
          friend={chatFriend}
          onClose={() => setChatFriend(null)}
        />
      ) : null}

      <AlertDialog
        open={Boolean(confirmRemove)}
        onOpenChange={(open) => (!open ? setConfirmRemove(null) : null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmRemove?.kind === "outgoing" ? "Cancel friend request?" : "Remove friend?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmRemove?.kind === "outgoing"
                ? `Cancel the friend request you sent to ${confirmRemove.username}?`
                : `Are you sure you want to remove ${confirmRemove?.username ?? "this player"} from your friends? You will no longer be able to message each other.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyKey?.startsWith("remove:")}>Keep</AlertDialogCancel>
            <AlertDialogAction
              disabled={busyKey?.startsWith("remove:")}
              onClick={(event) => {
                event.preventDefault();
                if (!confirmRemove) return;
                void handleRemove(
                  confirmRemove.userId,
                  confirmRemove.kind === "outgoing"
                    ? "Friend request cancelled."
                    : `Removed ${confirmRemove.username}.`,
                );
              }}
            >
              {busyKey?.startsWith("remove:") ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : confirmRemove?.kind === "outgoing" ? (
                "Cancel request"
              ) : (
                "Remove"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
