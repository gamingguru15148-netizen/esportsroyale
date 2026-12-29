import { z } from "zod";
import { relationForPlayer, type FriendsOverview, type PlayerRelation } from "./friends";
import { normalizeProfileRingColor, type ProfileRingColor } from "./profile";

export const publicProfileIdSchema = z.object({
  userId: z.string().uuid("Choose a player first."),
});

export const PUBLIC_PROFILE_SELECT =
  "id,username,avatar_url,profile_ring_color,game_uid,game_name,created_at,banned";

export const PUBLIC_FRIEND_SELECT =
  "id,username,avatar_url,profile_ring_color,game_uid,game_name,created_at";

export interface PublicProfile {
  id: string;
  username: string;
  avatarUrl: string | null;
  ringColor: ProfileRingColor;
  gameName: string | null;
  gameUid: string | null;
  memberSince: string;
}

export interface PublicCareerStats {
  matchesPlayed: number;
  matchesWon: number;
  friends: number;
  winnings: number;
}

export interface PublicFriend extends PublicProfile {
  relation: PlayerRelation;
  incomingRequestId: string | null;
  isViewer: boolean;
}

export interface PublicProfilePayload {
  ok: true;
  isSelf: boolean;
  profile: PublicProfile;
  stats: PublicCareerStats;
  friends: PublicFriend[];
  friendCount: number;
  relation: PlayerRelation;
  incomingRequestId: string | null;
}

export interface PublicProfileFailure {
  ok: false;
  error: string;
  notFound?: boolean;
}

export type PublicProfileResult = PublicProfilePayload | PublicProfileFailure;

function readText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function readCount(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.trunc(numeric));
}

export function toPublicProfile(row: Record<string, unknown>): PublicProfile | null {
  const id = readText(row.id);
  const username = readText(row.username);
  const memberSince = readText(row.created_at);
  if (!id || !username || !memberSince) return null;

  return {
    id,
    username,
    avatarUrl: readText(row.avatar_url),
    ringColor: normalizeProfileRingColor(row.profile_ring_color),
    gameName: readText(row.game_name),
    gameUid: readText(row.game_uid),
    memberSince,
  };
}

export function summarizeCareerStats(input: {
  entries: Array<{ booyah?: unknown }>;
  friendCount: unknown;
  winnings: unknown;
}): PublicCareerStats {
  const matchesPlayed = input.entries.length;
  const matchesWon = input.entries.filter((entry) => entry?.booyah === true).length;
  return {
    matchesPlayed,
    matchesWon,
    friends: readCount(input.friendCount),
    winnings: readCount(input.winnings),
  };
}

export function buildPublicFriends(input: {
  friendIds: string[];
  profileRows: Record<string, unknown>[];
  viewerOverview: FriendsOverview;
  isSelf: boolean;
  viewerId?: string;
}): PublicFriend[] {
  const rowsById = new Map<string, Record<string, unknown>>();
  for (const row of input.profileRows) {
    const id = readText(row.id);
    if (id) rowsById.set(id, row);
  }

  const seen = new Set<string>();
  const friends: PublicFriend[] = [];

  for (const friendId of input.friendIds) {
    if (seen.has(friendId)) continue;
    seen.add(friendId);

    const row = rowsById.get(friendId);
    if (!row) continue;
    const profile = toPublicProfile(row);
    if (!profile) continue;

    const isViewer = Boolean(input.viewerId) && input.viewerId === friendId;
    const relation =
      input.isSelf || isViewer ? "none" : relationForPlayer(input.viewerOverview, friendId);
    const incomingRequestId =
      relation === "incoming"
        ? (input.viewerOverview.incoming.find((request) => request.userId === friendId)
            ?.requestId ?? null)
        : null;

    friends.push({ ...profile, relation, incomingRequestId, isViewer });
  }

  return friends;
}

export function relationDetails(
  overview: FriendsOverview,
  playerId: string,
): { relation: PlayerRelation; incomingRequestId: string | null } {
  const relation = relationForPlayer(overview, playerId);
  return {
    relation,
    incomingRequestId:
      relation === "incoming"
        ? (overview.incoming.find((request) => request.userId === playerId)?.requestId ?? null)
        : null,
  };
}

export function profileVisitErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (/unauthorized|jwt|session/i.test(message)) {
    return "Your session has expired. Please sign in again.";
  }
  if (/too many/i.test(message)) return message;
  return "Could not load this player. Check your connection and try again.";
}
