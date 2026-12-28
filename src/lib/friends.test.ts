import { test } from "node:test";
import { deepEqual, equal } from "node:assert/strict";
import {
  buildFriendsOverview,
  countUnreadBySender,
  escapeSearchPattern,
  friendErrorMessage,
  friendMessageSchema,
  friendSearchSchema,
  relationForPlayer,
  type FriendRequestRecord,
} from "./friends";

const ME = "00000000-0000-4000-8000-000000000001";
const A = "00000000-0000-4000-8000-000000000002";
const B = "00000000-0000-4000-8000-000000000003";
const C = "00000000-0000-4000-8000-000000000004";

const t = (minute: number) => `2026-12-27T10:${String(minute).padStart(2, "0")}:00.000Z`;

function request(
  partial: Partial<FriendRequestRecord> &
    Pick<FriendRequestRecord, "id" | "sender_id" | "receiver_id" | "status">,
): FriendRequestRecord {
  return { created_at: t(0), ...partial };
}

const sample: FriendRequestRecord[] = [
  request({ id: "r1", sender_id: ME, receiver_id: A, status: "pending", created_at: t(1) }),
  request({ id: "r2", sender_id: B, receiver_id: ME, status: "pending", created_at: t(2) }),
  request({ id: "r3", sender_id: ME, receiver_id: C, status: "accepted", created_at: t(3) }),
  request({ id: "r4", sender_id: C, receiver_id: ME, status: "accepted", created_at: t(4) }),
  request({ id: "r5", sender_id: ME, receiver_id: B, status: "declined", created_at: t(5) }),
  request({ id: "r6", sender_id: A, receiver_id: C, status: "pending", created_at: t(6) }),
];

test("friends overview splits accepted, incoming and outgoing and ignores other players", () => {
  const overview = buildFriendsOverview(ME, sample);
  deepEqual(overview.friends, [{ requestId: "r3", userId: C, since: t(3) }]);
  deepEqual(overview.incoming, [{ requestId: "r2", userId: B, createdAt: t(2) }]);
  deepEqual(overview.outgoing, [{ requestId: "r1", userId: A, createdAt: t(1) }]);
});

test("friends overview drops pending entries once accepted and sorts newest first", () => {
  const requests: FriendRequestRecord[] = [
    request({ id: "p1", sender_id: A, receiver_id: ME, status: "pending", created_at: t(1) }),
    request({ id: "p2", sender_id: A, receiver_id: ME, status: "accepted", created_at: t(2) }),
    request({ id: "p3", sender_id: B, receiver_id: ME, status: "pending", created_at: t(3) }),
    request({ id: "p4", sender_id: C, receiver_id: ME, status: "pending", created_at: t(4) }),
  ];
  const overview = buildFriendsOverview(ME, requests);
  equal(overview.incoming.length, 2);
  deepEqual(
    overview.incoming.map((row) => row.userId),
    [C, B],
  );
  equal(overview.friends.length, 1);
  equal(overview.friends[0].userId, A);
});

test("player relation reflects friendship, pending direction or none", () => {
  const overview = buildFriendsOverview(ME, sample);
  equal(relationForPlayer(overview, C), "friend");
  equal(relationForPlayer(overview, B), "incoming");
  equal(relationForPlayer(overview, A), "outgoing");
  equal(relationForPlayer(overview, "00000000-0000-4000-8000-000000000099"), "none");
});

test("search pattern escapes wildcards", () => {
  equal(escapeSearchPattern("100%_a\\b"), "100\\%\\_a\\\\b");
  equal(escapeSearchPattern("alpha"), "alpha");
});

test("unread counts group by sender and skip read messages", () => {
  const counts = countUnreadBySender([
    { sender_id: A, read_at: null },
    { sender_id: A, read_at: null },
    { sender_id: B, read_at: t(1) },
    { sender_id: C, read_at: null },
  ]);
  deepEqual(counts, { [A]: 2, [C]: 1 });
});

test("search schema needs at least two characters and trims input", () => {
  const tooShort = friendSearchSchema.safeParse({ query: " a " });
  equal(tooShort.success, false);
  if (!tooShort.success)
    equal(tooShort.error.issues[0]?.message, "Enter at least 2 characters to search.");

  const valid = friendSearchSchema.parse({ query: "  alpha  " });
  equal(valid.query, "alpha");

  const tooLong = friendSearchSchema.safeParse({ query: "a".repeat(41) });
  equal(tooLong.success, false);
});

test("message schema enforces length boundaries and trims", () => {
  const empty = friendMessageSchema.safeParse({ friendId: A, body: "  " });
  equal(empty.success, false);
  if (!empty.success) equal(empty.error.issues[0]?.message, "Write a message first.");

  const max = friendMessageSchema.parse({ friendId: A, body: ` ${"x".repeat(1000)} ` });
  equal(max.body.length, 1000);

  const tooLong = friendMessageSchema.safeParse({ friendId: A, body: "x".repeat(1001) });
  equal(tooLong.success, false);
  if (!tooLong.success)
    equal(tooLong.error.issues[0]?.message, "Keep messages under 1000 characters.");

  const badId = friendMessageSchema.safeParse({ friendId: "A", body: "hi" });
  equal(badId.success, false);
});

test("friend errors map session expiry and rate limits to readable text", () => {
  equal(
    friendErrorMessage(new Error("JWT expired")),
    "Your session has expired. Please sign in again.",
  );
  equal(friendErrorMessage(new Error("Too many requests")), "Too many requests");
  equal(
    friendErrorMessage(new Error("fetch failed")),
    "Could not reach the server. Check your connection and try again.",
  );
});
