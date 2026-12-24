import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLeaderboardRankings,
  startOfUtcWeek,
  type ReferralRecord,
  type ResultRecord,
} from "./leaderboard-ranking";

const NOW = new Date("2026-12-24T15:30:00Z"); // Thursday
const THIS_WEEK = "2026-12-21T00:00:00Z"; // Monday 00:00 UTC
const LAST_WEEK = "2026-12-20T23:59:59Z";

function result(overrides: Partial<ResultRecord>): ResultRecord {
  return { userId: "u1", kills: 0, booyah: false, savedAt: THIS_WEEK, ...overrides };
}

function referral(overrides: Partial<ReferralRecord>): ReferralRecord {
  return {
    referrerId: "u1",
    status: "approved",
    rewardedAt: THIS_WEEK,
    createdAt: THIS_WEEK,
    ...overrides,
  };
}

test("week starts Monday 00:00 UTC", () => {
  const monday = new Date(THIS_WEEK).toISOString();
  assert.equal(startOfUtcWeek(NOW).toISOString(), monday);
  assert.equal(startOfUtcWeek(new Date("2026-12-21T00:00:00Z")).toISOString(), monday);
  assert.equal(startOfUtcWeek(new Date("2026-12-27T23:59:59Z")).toISOString(), monday);
  assert.equal(
    startOfUtcWeek(new Date("2026-12-28T00:00:00Z")).toISOString(),
    "2026-12-28T00:00:00.000Z",
  );
});

test("kills and booyah sum only recorded results and split weekly from all-time", () => {
  const results: ResultRecord[] = [
    result({ userId: "a", kills: 4, booyah: true, savedAt: THIS_WEEK }),
    result({ userId: "a", kills: 6, booyah: false, savedAt: LAST_WEEK }),
    result({ userId: "b", kills: 8, booyah: false, savedAt: THIS_WEEK }),
    result({ userId: "c", kills: 2, booyah: true, savedAt: LAST_WEEK }),
  ];

  const boards = buildLeaderboardRankings({ results, referrals: [], now: NOW });

  assert.deepEqual(boards.kills.allTime, [
    { userId: "a", score: 10 },
    { userId: "b", score: 8 },
    { userId: "c", score: 2 },
  ]);
  assert.deepEqual(boards.kills.weekly, [
    { userId: "b", score: 8 },
    { userId: "a", score: 4 },
  ]);
  assert.deepEqual(boards.booyah.allTime, [
    { userId: "a", score: 1 },
    { userId: "c", score: 1 },
  ]);
  assert.deepEqual(boards.booyah.weekly, [{ userId: "a", score: 1 }]);
});

test("results with zero kills and no booyah are not ranked", () => {
  const boards = buildLeaderboardRankings({
    results: [result({ userId: "zero" })],
    referrals: [],
    now: NOW,
  });
  assert.deepEqual(boards.kills.allTime, []);
  assert.deepEqual(boards.booyah.allTime, []);
});

test("refers count only approved referrals and exclude pending, flagged and blocked", () => {
  const referrals: ReferralRecord[] = [
    referral({ referrerId: "a", status: "approved" }),
    referral({ referrerId: "a", status: "approved" }),
    referral({ referrerId: "a", status: "pending", rewardedAt: null }),
    referral({ referrerId: "a", status: "flagged", rewardedAt: null }),
    referral({ referrerId: "a", status: "blocked", rewardedAt: null }),
    referral({ referrerId: "b", status: "rewarded", rewardedAt: LAST_WEEK }),
  ];

  const boards = buildLeaderboardRankings({ results: [], referrals, now: NOW });

  assert.deepEqual(boards.refers.allTime, [
    { userId: "a", score: 2 },
    { userId: "b", score: 1 },
  ]);
  assert.deepEqual(boards.refers.weekly, [{ userId: "a", score: 2 }]);
});

test("ranking is capped at 100 and ties break deterministically by user id", () => {
  const results: ResultRecord[] = Array.from({ length: 130 }, (_, i) =>
    result({ userId: `u${String(i).padStart(3, "0")}`, kills: 1 }),
  );
  const boards = buildLeaderboardRankings({ results, referrals: [], now: NOW });
  assert.equal(boards.kills.allTime.length, 100);
  assert.deepEqual(boards.kills.allTime.slice(0, 2), [
    { userId: "u000", score: 1 },
    { userId: "u001", score: 1 },
  ]);
});
