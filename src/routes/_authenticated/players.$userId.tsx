import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  PublicPlayerProfileSkeleton,
  PublicPlayerProfileUnavailable,
  PublicPlayerProfileView,
  type ProfilePlayerRef,
} from "@/components/PublicPlayerProfile";
import { useSession } from "@/hooks/useAuth";
import { friendErrorMessage, type PlayerRelation } from "@/lib/friends";
import { respondFriendRequest, sendFriendRequest } from "@/lib/friends.functions";
import {
  profileVisitErrorMessage,
  publicProfileIdSchema,
  type PublicProfilePayload,
} from "@/lib/public-profile";
import { getPublicProfile } from "@/lib/public-profile.functions";

export const Route = createFileRoute("/_authenticated/players/$userId")({
  head: () => ({
    meta: [
      { title: "Player profile — Esports Royale" },
      {
        name: "description",
        content:
          "See a player's public Free Fire details, career stats and friends on Esports Royale.",
      },
      { property: "og:title", content: "Player profile — Esports Royale" },
      {
        property: "og:description",
        content: "See public Free Fire details, career stats and friends on Esports Royale.",
      },
    ],
  }),
  component: PublicPlayerProfilePage,
});

type ProfileQueryError = Error & { notFound?: boolean };

function PublicPlayerProfilePage() {
  const { userId: viewerId } = useSession();
  const { userId: playerId } = Route.useParams();
  const queryClient = useQueryClient();
  const [busyPlayerId, setBusyPlayerId] = useState<string | null>(null);

  const isValidPlayerId = publicProfileIdSchema.safeParse({ userId: playerId }).success;
  const queryKey = ["public-profile", viewerId, playerId] as const;

  const profileQuery = useQuery({
    queryKey,
    enabled: Boolean(viewerId && isValidPlayerId),
    queryFn: async () => {
      const res = await getPublicProfile({ data: { userId: playerId } });
      if (!res.ok) {
        const error = new Error(res.error) as ProfileQueryError;
        error.notFound = res.notFound;
        throw error;
      }
      return res;
    },
    retry: (failureCount, error) => {
      if ((error as ProfileQueryError).notFound) return false;
      return failureCount < 1;
    },
  });

  function updateCachedRelation(
    targetPlayerId: string,
    relation: PlayerRelation,
    incomingRequestId: string | null,
  ) {
    queryClient.setQueryData<PublicProfilePayload>(queryKey, (current) => {
      if (!current) return current;
      if (targetPlayerId === current.profile.id) {
        const becameFriend = relation === "friend" && current.relation !== "friend";
        const friends = becameFriend ? current.stats.friends + 1 : current.stats.friends;
        return {
          ...current,
          relation,
          incomingRequestId,
          stats: { ...current.stats, friends },
          friendCount: friends,
        };
      }
      return {
        ...current,
        friends: current.friends.map((friend) =>
          friend.id === targetPlayerId ? { ...friend, relation, incomingRequestId } : friend,
        ),
      };
    });
    void queryClient.invalidateQueries({ queryKey: ["friends", viewerId] });
    void queryClient.invalidateQueries({ queryKey: ["public-profile"] });
  }

  async function handleAddFriend(player: ProfilePlayerRef) {
    if (busyPlayerId) return;
    setBusyPlayerId(player.id);
    try {
      const res = await sendFriendRequest({ data: { userId: player.id } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const accepted = res.status === "accepted";
      updateCachedRelation(player.id, accepted ? "friend" : "outgoing", null);
      toast.success(
        accepted
          ? `You and ${player.username} are now friends.`
          : `Friend request sent to ${player.username}.`,
      );
    } catch (error) {
      toast.error(friendErrorMessage(error));
    } finally {
      setBusyPlayerId(null);
    }
  }

  async function handleAcceptRequest(requestId: string, player: ProfilePlayerRef) {
    if (busyPlayerId) return;
    setBusyPlayerId(player.id);
    try {
      const res = await respondFriendRequest({
        data: { requestId, accept: true },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      updateCachedRelation(player.id, "friend", null);
      toast.success(`You and ${player.username} are now friends.`);
    } catch (error) {
      toast.error(friendErrorMessage(error));
    } finally {
      setBusyPlayerId(null);
    }
  }

  if (!isValidPlayerId) {
    return <PublicPlayerProfileUnavailable notFound />;
  }

  if (profileQuery.isPending || !viewerId) {
    return <PublicPlayerProfileSkeleton />;
  }

  if (profileQuery.isError || !profileQuery.data) {
    const error = profileQuery.error as ProfileQueryError | null;
    return (
      <PublicPlayerProfileUnavailable
        notFound={Boolean(error?.notFound)}
        message={error ? profileVisitErrorMessage(error) : undefined}
        onRetry={() => void profileQuery.refetch()}
      />
    );
  }

  return (
    <PublicPlayerProfileView
      data={profileQuery.data}
      busyPlayerId={busyPlayerId}
      onAddFriend={(player) => void handleAddFriend(player)}
      onAcceptRequest={(requestId, player) => void handleAcceptRequest(requestId, player)}
    />
  );
}
