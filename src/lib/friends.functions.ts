import { createServerFn } from "@tanstack/react-start";
import { requireAppSession as requireSupabaseAuth } from "./session.functions";
import {
  buildFriendsOverview,
  escapeSearchPattern,
  friendIdSchema,
  friendMessageSchema,
  friendRequestResponseSchema,
  friendRequestSchema,
  friendSearchSchema,
  relationForPlayer,
  type FriendRequestRecord,
} from "./friends";

type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

type FriendRpcResult = {
  ok?: boolean;
  status?: string;
  id?: string;
  error?: string;
  already?: boolean;
  message?: {
    id: string;
    sender_id: string;
    recipient_id: string;
    body: string;
    created_at: string;
    read_at: string | null;
  };
};

async function allow(admin: Admin, userId: string, action: string, max: number, minutes: number) {
  const { data, error } = await admin.rpc("hit_rate_limit", {
    _user_id: userId,
    _action: action,
    _max: max,
    _window_minutes: minutes,
  });
  return !error && data === true;
}

export const searchPlayers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => friendSearchSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const pattern = `%${escapeSearchPattern(data.query)}%`;

    const { data: players, error } = await supabaseAdmin
      .from("profiles")
      .select("id,username,avatar_url,profile_ring_color,game_name")
      .ilike("username", pattern)
      .eq("banned", false)
      .neq("id", context.userId)
      .order("username", { ascending: true })
      .limit(10);

    if (error) return { ok: false as const, error: "Could not search players. Try again." };

    const rows = (players ?? []) as {
      id: string;
      username: string | null;
      avatar_url: string | null;
      profile_ring_color: string | null;
      game_name: string | null;
    }[];
    let overview = buildFriendsOverview(context.userId, []);
    if (rows.length > 0) {
      const { data: requests, error: requestError } = await supabaseAdmin
        .from("friend_requests")
        .select("id,sender_id,receiver_id,status,created_at")
        .or(`sender_id.eq.${context.userId},receiver_id.eq.${context.userId}`)
        .in("status", ["pending", "accepted"]);
      if (requestError)
        return { ok: false as const, error: "Could not search players. Try again." };
      overview = buildFriendsOverview(context.userId, (requests ?? []) as FriendRequestRecord[]);
    }

    return {
      ok: true as const,
      players: rows.map((player) => ({
        id: player.id,
        username: player.username ?? "Player",
        avatarUrl: player.avatar_url,
        ringColor: player.profile_ring_color ?? null,
        gameName: player.game_name ?? null,
        relation: relationForPlayer(overview, player.id),
      })),
    };
  });

export const getFriendsOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: requests, error } = await supabaseAdmin
      .from("friend_requests")
      .select("id,sender_id,receiver_id,status,created_at")
      .or(`sender_id.eq.${context.userId},receiver_id.eq.${context.userId}`);
    if (error) return { ok: false as const, error: "Could not load your friends. Try again." };

    const overview = buildFriendsOverview(
      context.userId,
      (requests ?? []) as FriendRequestRecord[],
    );
    const otherIds = [
      ...new Set([
        ...overview.friends.map((row) => row.userId),
        ...overview.incoming.map((row) => row.userId),
        ...overview.outgoing.map((row) => row.userId),
      ]),
    ];

    let profiles: {
      id: string;
      username: string;
      avatarUrl: string | null;
      ringColor: string | null;
    }[] = [];
    if (otherIds.length > 0) {
      const { data, error: profileError } = await supabaseAdmin
        .from("profiles")
        .select("id,username,avatar_url,profile_ring_color")
        .in("id", otherIds);
      if (profileError)
        return { ok: false as const, error: "Could not load your friends. Try again." };
      profiles = (
        (data ?? []) as {
          id: string;
          username: string | null;
          avatar_url: string | null;
          profile_ring_color: string | null;
        }[]
      ).map((profile) => ({
        id: profile.id,
        username: profile.username ?? "Player",
        avatarUrl: profile.avatar_url,
        ringColor: profile.profile_ring_color ?? null,
      }));
    }

    return { ok: true as const, overview, profiles };
  });

export const sendFriendRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => friendRequestSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.userId === context.userId) {
      return { ok: false as const, error: "You cannot add yourself as a friend." };
    }
    if (!(await allow(supabaseAdmin, context.userId, "friend_request", 30, 60))) {
      return { ok: false as const, error: "Too many friend requests. Try again later." };
    }

    const { data: res, error } = await supabaseAdmin.rpc("send_friend_request", {
      _user_id: context.userId,
      _target_id: data.userId,
    });
    if (error) return { ok: false as const, error: "Could not send the request. Try again." };

    const result = (res ?? {}) as FriendRpcResult;
    if (!result.ok)
      return { ok: false as const, error: result.error ?? "Could not send the request." };
    return {
      ok: true as const,
      status: result.status === "accepted" ? ("accepted" as const) : ("pending" as const),
      already: Boolean(result.already),
    };
  });

export const respondFriendRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => friendRequestResponseSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: res, error } = await supabaseAdmin.rpc("respond_friend_request", {
      _user_id: context.userId,
      _request_id: data.requestId,
      _accept: data.accept,
    });
    if (error) return { ok: false as const, error: "Could not update the request. Try again." };

    const result = (res ?? {}) as FriendRpcResult;
    if (!result.ok)
      return { ok: false as const, error: result.error ?? "Could not update the request." };
    return { ok: true as const, status: result.status ?? (data.accept ? "accepted" : "declined") };
  });

export const removeFriend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => friendIdSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: res, error } = await supabaseAdmin.rpc("remove_friend", {
      _user_id: context.userId,
      _other_id: data.friendId,
    });
    if (error) return { ok: false as const, error: "Could not update your friends. Try again." };

    const result = (res ?? {}) as FriendRpcResult;
    if (!result.ok)
      return { ok: false as const, error: result.error ?? "Could not update your friends." };
    return { ok: true as const };
  });

export const sendFriendMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => friendMessageSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!(await allow(supabaseAdmin, context.userId, "friend_message", 60, 1))) {
      return { ok: false as const, error: "Slow down — too many messages. Try again in a minute." };
    }

    const { data: res, error } = await supabaseAdmin.rpc("send_friend_message", {
      _user_id: context.userId,
      _recipient_id: data.friendId,
      _body: data.body,
    });
    if (error) return { ok: false as const, error: "Could not send the message. Try again." };

    const result = (res ?? {}) as FriendRpcResult;
    if (!result.ok)
      return { ok: false as const, error: result.error ?? "Could not send the message." };
    return { ok: true as const, message: result.message };
  });

export const markFriendMessagesRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => friendIdSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("mark_friend_messages_read", {
      _user_id: context.userId,
      _friend_id: data.friendId,
    });
    if (error) return { ok: false as const };
    return { ok: true as const };
  });
