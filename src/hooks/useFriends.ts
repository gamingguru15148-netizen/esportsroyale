import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  buildFriendsOverview,
  countUnreadBySender,
  type FriendRequestRecord,
  type FriendsOverview,
} from "@/lib/friends";

export type FriendProfile = {
  id: string;
  username: string;
  avatarUrl: string | null;
  ringColor: string | null;
};

export type FriendMessage = {
  id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

export function useFriendsData(userId: string | null) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["friends", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data: requests, error } = await supabase
        .from("friend_requests")
        .select("id,sender_id,receiver_id,status,created_at")
        .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`);
      if (error) throw error;

      const overview = buildFriendsOverview(userId!, (requests ?? []) as FriendRequestRecord[]);
      const otherIds = [
        ...new Set([
          ...overview.friends.map((row) => row.userId),
          ...overview.incoming.map((row) => row.userId),
          ...overview.outgoing.map((row) => row.userId),
        ]),
      ];
      const profiles = new Map<string, FriendProfile>();
      if (otherIds.length > 0) {
        const { data, error: profileError } = await supabase
          .from("profiles")
          .select("id,username,avatar_url,profile_ring_color")
          .in("id", otherIds);
        if (profileError) throw profileError;
        for (const profile of data ?? []) {
          profiles.set(profile.id, {
            id: profile.id,
            username: profile.username ?? "Player",
            avatarUrl: profile.avatar_url,
            ringColor: profile.profile_ring_color ?? null,
          });
        }
      }

      return { overview, profiles } as { overview: FriendsOverview; profiles: Map<string, FriendProfile> };
    },
    refetchInterval: 15_000,
  });

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`friends-requests-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "friend_requests" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["friends", userId] });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, queryClient]);

  return query;
}

export function useUnreadMessages(userId: string | null) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["friend_messages_unread", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("friend_messages")
        .select("sender_id,read_at")
        .eq("recipient_id", userId!)
        .is("read_at", null);
      if (error) throw error;
      return countUnreadBySender(data ?? []);
    },
    refetchInterval: 15_000,
  });

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`friends-unread-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "friend_messages" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["friend_messages_unread", userId] });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, queryClient]);

  return query;
}

export function useFriendMessages(userId: string | null, friendId: string | null) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ["friend_messages", userId, friendId],
    enabled: Boolean(userId && friendId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("friend_messages")
        .select("id,sender_id,recipient_id,body,created_at,read_at")
        .or(
          `and(sender_id.eq.${userId},recipient_id.eq.${friendId}),and(sender_id.eq.${friendId},recipient_id.eq.${userId})`,
        )
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return [...(data ?? [])].reverse() as FriendMessage[];
    },
    refetchInterval: 5_000,
  });

  useEffect(() => {
    if (!userId || !friendId) return;
    const channel = supabase
      .channel(`friends-chat-${userId}-${friendId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "friend_messages" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["friend_messages", userId, friendId] });
        void queryClient.invalidateQueries({ queryKey: ["friend_messages_unread", userId] });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, friendId, queryClient]);

  return query;
}
