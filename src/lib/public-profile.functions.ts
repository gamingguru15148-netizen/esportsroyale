import { createServerFn } from "@tanstack/react-start";
import { requireAppSession as requireSupabaseAuth } from "./session.functions";
import { buildFriendsOverview, type FriendRequestRecord } from "./friends";
import {
  buildPublicFriends,
  publicProfileIdSchema,
  relationDetails,
  summarizeCareerStats,
  toPublicProfile,
  type PublicProfileResult,
} from "./public-profile";

export const getPublicProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => publicProfileIdSchema.parse(d))
  .handler(async ({ data, context }): Promise<PublicProfileResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: targetRow, error: targetError } = await supabaseAdmin
      .from("profiles")
      .select("id,username,avatar_url,profile_ring_color,game_uid,game_name,created_at,banned")
      .eq("id", data.userId)
      .maybeSingle();

    if (targetError) {
      return { ok: false, error: "Could not load this player. Try again." };
    }
    if (!targetRow || (targetRow as { banned?: boolean | null }).banned) {
      return { ok: false, error: "This player could not be found.", notFound: true };
    }

    const profile = toPublicProfile(targetRow as unknown as Record<string, unknown>);
    if (!profile) {
      return { ok: false, error: "This player could not be found.", notFound: true };
    }

    const viewerId = context.userId;
    const targetId = profile.id;
    const isSelf = viewerId === targetId;

    const [viewerRequestsResult, targetRequestsResult, entriesResult, winningsResult] =
      await Promise.all([
        supabaseAdmin
          .from("friend_requests")
          .select("id,sender_id,receiver_id,status,created_at")
          .or(`sender_id.eq.${viewerId},receiver_id.eq.${viewerId}`)
          .in("status", ["pending", "accepted"]),
        supabaseAdmin
          .from("friend_requests")
          .select("id,sender_id,receiver_id,status,created_at")
          .or(`sender_id.eq.${targetId},receiver_id.eq.${targetId}`)
          .eq("status", "accepted"),
        supabaseAdmin
          .from("tournament_entries")
          .select("booyah")
          .eq("user_id", targetId)
          .eq("result_recorded", true),
        supabaseAdmin
          .from("wallet_transactions")
          .select("amount")
          .eq("user_id", targetId)
          .in("type", ["prize", "challenge_prize"])
          .gt("amount", 0),
      ]);

    if (
      viewerRequestsResult.error ||
      targetRequestsResult.error ||
      entriesResult.error ||
      winningsResult.error
    ) {
      return { ok: false, error: "Could not load this player. Try again." };
    }

    const viewerOverview = buildFriendsOverview(
      viewerId,
      (viewerRequestsResult.data ?? []) as FriendRequestRecord[],
    );
    const targetOverview = buildFriendsOverview(
      targetId,
      (targetRequestsResult.data ?? []) as FriendRequestRecord[],
    );
    const friendIds = targetOverview.friends.map((friend) => friend.userId);

    let friendRows: Record<string, unknown>[] = [];
    if (friendIds.length > 0) {
      const { data: rows, error: friendsError } = await supabaseAdmin
        .from("profiles")
        .select("id,username,avatar_url,profile_ring_color,game_uid,game_name,created_at")
        .in("id", friendIds)
        .eq("banned", false);
      if (friendsError) {
        return { ok: false, error: "Could not load this player's friends. Try again." };
      }
      friendRows = (rows ?? []) as unknown as Record<string, unknown>[];
    }

    const friends = buildPublicFriends({
      friendIds,
      profileRows: friendRows,
      viewerOverview,
      isSelf,
      viewerId,
    });

    const entries = (entriesResult.data ?? []) as Array<{ booyah?: boolean | null }>;
    const winnings = (winningsResult.data ?? []).reduce((sum, row) => {
      const amount = typeof row.amount === "number" ? row.amount : Number(row.amount);
      return sum + (Number.isFinite(amount) ? amount : 0);
    }, 0);

    const stats = summarizeCareerStats({
      entries,
      friendCount: friends.length,
      winnings,
    });
    const details = isSelf
      ? { relation: "none" as const, incomingRequestId: null }
      : relationDetails(viewerOverview, targetId);

    return {
      ok: true,
      isSelf,
      profile,
      stats,
      friends,
      friendCount: friends.length,
      relation: details.relation,
      incomingRequestId: details.incomingRequestId,
    };
  });
