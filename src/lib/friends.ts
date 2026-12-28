import { z } from "zod";

export const FRIEND_MESSAGE_MAX_LENGTH = 1000;
export const FRIEND_SEARCH_MIN_LENGTH = 2;

export const friendSearchSchema = z.object({
  query: z
    .string()
    .trim()
    .min(FRIEND_SEARCH_MIN_LENGTH, "Enter at least 2 characters to search.")
    .max(40, "Keep the search under 40 characters."),
});

export const friendRequestSchema = z.object({
  userId: z.string().uuid("Choose a player first."),
});

export const friendRequestResponseSchema = z.object({
  requestId: z.string().uuid("This friend request is no longer available."),
  accept: z.boolean(),
});

export const friendMessageSchema = z.object({
  friendId: z.string().uuid("Choose a friend to message."),
  body: z
    .string()
    .trim()
    .min(1, "Write a message first.")
    .max(FRIEND_MESSAGE_MAX_LENGTH, "Keep messages under 1000 characters."),
});

export const friendIdSchema = z.object({
  friendId: z.string().uuid("Choose a friend first."),
});

export type FriendRequestStatus = "pending" | "accepted" | "declined";

export interface FriendRequestRecord {
  id: string;
  sender_id: string;
  receiver_id: string;
  status: FriendRequestStatus;
  created_at: string;
}

export interface FriendSummary {
  requestId: string;
  userId: string;
  since: string;
}

export interface PendingRequestSummary {
  requestId: string;
  userId: string;
  createdAt: string;
}

export interface FriendsOverview {
  friends: FriendSummary[];
  incoming: PendingRequestSummary[];
  outgoing: PendingRequestSummary[];
}

export function buildFriendsOverview(
  userId: string,
  requests: FriendRequestRecord[],
): FriendsOverview {
  const friends = new Map<string, FriendSummary>();
  const incoming = new Map<string, PendingRequestSummary>();
  const outgoing = new Map<string, PendingRequestSummary>();

  for (const request of requests) {
    if (request.sender_id !== userId && request.receiver_id !== userId) continue;
    const otherId = request.sender_id === userId ? request.receiver_id : request.sender_id;

    if (request.status === "accepted") {
      const existing = friends.get(otherId);
      if (!existing || Date.parse(request.created_at) < Date.parse(existing.since)) {
        friends.set(otherId, {
          requestId: request.id,
          userId: otherId,
          since: request.created_at,
        });
      }
      continue;
    }

    if (request.status !== "pending") continue;

    if (request.receiver_id === userId) {
      const existing = incoming.get(otherId);
      if (!existing || Date.parse(request.created_at) < Date.parse(existing.createdAt)) {
        incoming.set(otherId, {
          requestId: request.id,
          userId: otherId,
          createdAt: request.created_at,
        });
      }
    } else {
      const existing = outgoing.get(otherId);
      if (!existing || Date.parse(request.created_at) < Date.parse(existing.createdAt)) {
        outgoing.set(otherId, {
          requestId: request.id,
          userId: otherId,
          createdAt: request.created_at,
        });
      }
    }
  }

  for (const friendId of friends.keys()) {
    incoming.delete(friendId);
    outgoing.delete(friendId);
  }

  const byNewest = (
    a: { since?: string; createdAt?: string },
    b: { since?: string; createdAt?: string },
  ) => Date.parse(b.since ?? b.createdAt ?? "") - Date.parse(a.since ?? a.createdAt ?? "");

  return {
    friends: [...friends.values()].sort(byNewest),
    incoming: [...incoming.values()].sort(byNewest),
    outgoing: [...outgoing.values()].sort(byNewest),
  };
}

export type PlayerRelation = "none" | "friend" | "incoming" | "outgoing";

export function relationForPlayer(overview: FriendsOverview, playerId: string): PlayerRelation {
  if (overview.friends.some((friend) => friend.userId === playerId)) return "friend";
  if (overview.incoming.some((request) => request.userId === playerId)) return "incoming";
  if (overview.outgoing.some((request) => request.userId === playerId)) return "outgoing";
  return "none";
}

export function escapeSearchPattern(query: string): string {
  return query.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export function countUnreadBySender(
  messages: { sender_id: string; read_at: string | null }[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const message of messages) {
    if (message.read_at) continue;
    counts[message.sender_id] = (counts[message.sender_id] ?? 0) + 1;
  }
  return counts;
}

export function friendErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (/unauthorized|jwt|session/i.test(message)) {
    return "Your session has expired. Please sign in again.";
  }
  if (/too many/i.test(message)) {
    return message;
  }
  return "Could not reach the server. Check your connection and try again.";
}
