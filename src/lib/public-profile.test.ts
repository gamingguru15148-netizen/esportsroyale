import { test } from "node:test";
import { deepEqual, equal, ok } from "node:assert/strict";
import {
  buildPublicFriends,
  profileVisitErrorMessage,
  publicProfileIdSchema,
  relationDetails,
  summarizeCareerStats,
  toPublicProfile,
} from "./public-profile";
import type { FriendsOverview } from "./friends";

const emptyOverview: FriendsOverview = { friends: [], incoming: [], outgoing: [] };

test("toPublicProfile keeps only whitelisted public fields", () => {
  const profile = toPublicProfile({
    id: "11111111-1111-4111-8111-111111111111",
    username: "ShadowFury",
    avatar_url: "https://example.com/avatar.png",
    profile_ring_color: "cyan",
    game_uid: "123456789",
    game_name: "ShadowFF",
    created_at: "2026-01-15T10:00:00.000Z",
    email: "private@example.com",
    phone: "+919999999999",
    coins: 5000,
    banned: false,
    is_admin: true,
  });

  ok(profile);
  deepEqual(Object.keys(profile).sort(), [
    "avatarUrl",
    "gameName",
    "gameUid",
    "id",
    "memberSince",
    "ringColor",
    "username",
  ]);
  equal(profile.username, "ShadowFury");
  equal(profile.ringColor, "cyan");
  equal("email" in profile, false);
  equal("phone" in profile, false);
  equal("coins" in profile, false);
});

test("toPublicProfile validates identity and defaults missing customization", () => {
  equal(toPublicProfile({ id: "p1", username: " ", created_at: "2026-01-15" }), null);
  equal(toPublicProfile({ id: "p1", username: "Player" }), null);

  const profile = toPublicProfile({
    id: "p1",
    username: "  Player One  ",
    created_at: "2026-01-15T00:00:00.000Z",
  });
  ok(profile);
  equal(profile.username, "Player One");
  equal(profile.ringColor, "yellow");
  equal(profile.avatarUrl, null);
  equal(profile.gameName, null);
  equal(profile.gameUid, null);
});

test("publicProfileIdSchema rejects non-UUID player ids", () => {
  ok(publicProfileIdSchema.safeParse({ userId: "11111111-1111-4111-8111-111111111111" }).success);
  equal(publicProfileIdSchema.safeParse({ userId: "not-a-player" }).success, false);
});

test("summarizeCareerStats counts recorded wins and clamps money", () => {
  const stats = summarizeCareerStats({
    entries: [{ booyah: true }, { booyah: false }, { booyah: true }, {}],
    friendCount: 4,
    winnings: "1250.9",
  });
  deepEqual(stats, {
    matchesPlayed: 4,
    matchesWon: 2,
    friends: 4,
    winnings: 1250,
  });
  deepEqual(summarizeCareerStats({ entries: [], friendCount: -2, winnings: null }), {
    matchesPlayed: 0,
    matchesWon: 0,
    friends: 0,
    winnings: 0,
  });
});

test("buildPublicFriends preserves order, strips private fields and sets viewer relations", () => {
  const viewerOverview: FriendsOverview = {
    friends: [{ requestId: "req-friend", userId: "b", since: "2026-02-01T00:00:00.000Z" }],
    incoming: [{ requestId: "req-in", userId: "c", createdAt: "2026-02-02T00:00:00.000Z" }],
    outgoing: [{ requestId: "req-out", userId: "d", createdAt: "2026-02-03T00:00:00.000Z" }],
  };

  const friends = buildPublicFriends({
    friendIds: ["a", "b", "c", "d", "missing", "a"],
    profileRows: [
      {
        id: "a",
        username: "Alpha",
        created_at: "2026-01-01T00:00:00.000Z",
        email: "alpha@example.com",
        phone: "123",
      },
      {
        id: "b",
        username: "Bravo",
        created_at: "2026-01-02T00:00:00.000Z",
      },
      {
        id: "c",
        username: "Charlie",
        created_at: "2026-01-03T00:00:00.000Z",
      },
      {
        id: "d",
        username: "Delta",
        created_at: "2026-01-04T00:00:00.000Z",
      },
    ],
    viewerOverview,
    isSelf: false,
  });

  deepEqual(
    friends.map((friend) => ({
      id: friend.id,
      relation: friend.relation,
      incomingRequestId: friend.incomingRequestId,
    })),
    [
      { id: "a", relation: "none", incomingRequestId: null },
      { id: "b", relation: "friend", incomingRequestId: null },
      { id: "c", relation: "incoming", incomingRequestId: "req-in" },
      { id: "d", relation: "outgoing", incomingRequestId: null },
    ],
  );
  equal("email" in friends[0], false);
  equal("phone" in friends[0], false);

  const selfView = buildPublicFriends({
    friendIds: ["c"],
    profileRows: [{ id: "c", username: "Charlie", created_at: "2026-01-03T00:00:00.000Z" }],
    viewerOverview,
    isSelf: true,
  });
  equal(selfView[0].relation, "none");
  equal(selfView[0].incomingRequestId, null);
});

test("buildPublicFriends flags the viewer's own card so it never offers a self request", () => {
  const viewerOverview: FriendsOverview = { friends: [], incoming: [], outgoing: [] };
  const friends = buildPublicFriends({
    friendIds: ["viewer-1", "other-2"],
    profileRows: [
      { id: "viewer-1", username: "Me", created_at: "2026-01-01T00:00:00.000Z" },
      { id: "other-2", username: "Other", created_at: "2026-01-02T00:00:00.000Z" },
    ],
    viewerOverview,
    isSelf: false,
    viewerId: "viewer-1",
  });

  equal(friends[0].isViewer, true);
  equal(friends[0].relation, "none");
  equal(friends[1].isViewer, false);
});

test("relationDetails returns the pending request id only for incoming requests", () => {
  const overview: FriendsOverview = {
    friends: [],
    incoming: [{ requestId: "req-in", userId: "c", createdAt: "2026-02-02T00:00:00.000Z" }],
    outgoing: [{ requestId: "req-out", userId: "d", createdAt: "2026-02-03T00:00:00.000Z" }],
  };
  deepEqual(relationDetails(overview, "c"), {
    relation: "incoming",
    incomingRequestId: "req-in",
  });
  deepEqual(relationDetails(overview, "d"), {
    relation: "outgoing",
    incomingRequestId: null,
  });
  deepEqual(relationDetails(overview, "a"), {
    relation: "none",
    incomingRequestId: null,
  });
});

test("profileVisitErrorMessage gives friendly messages", () => {
  equal(
    profileVisitErrorMessage(new Error("JWT expired")),
    "Your session has expired. Please sign in again.",
  );
  equal(profileVisitErrorMessage(new Error("Too many requests")), "Too many requests");
  equal(
    profileVisitErrorMessage(new Error("network down")),
    "Could not load this player. Check your connection and try again.",
  );
});
