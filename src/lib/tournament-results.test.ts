import { test } from "node:test";
import { deepEqual, equal, ok } from "node:assert/strict";
import {
  MAX_KILLS_PER_PLAYER,
  calculateResultPoints,
  parseKillsDraft,
  summarizeResults,
  validateResultsDraft,
} from "./tournament-results";

test("booyah adds a win and bonus points to kills", () => {
  equal(calculateResultPoints(0, false), 0);
  equal(calculateResultPoints(4, false), 4);
  equal(calculateResultPoints(4, true), 14);
});

test("summarizes leaderboard totals with booyah counted as a win", () => {
  deepEqual(
    summarizeResults([
      { kills: 3, booyah: true },
      { kills: 2, booyah: false },
      { kills: 0, booyah: true },
    ]),
    { totalPoints: 25, totalWins: 2, totalKills: 5, totalBooyahs: 2 },
  );
});

test("kills input rejects negatives, decimals and out-of-range values", () => {
  deepEqual(parseKillsDraft("12"), { value: 12, error: null });
  deepEqual(parseKillsDraft("0"), { value: 0, error: null });
  ok(parseKillsDraft("-1").error);
  ok(parseKillsDraft("2.5").error);
  ok(parseKillsDraft("").error);
  ok(parseKillsDraft(String(MAX_KILLS_PER_PLAYER + 1)).error);
});

test("every registered participant needs valid kills and a booyah choice", () => {
  const participants = [{ entryId: "a" }, { entryId: "b" }];
  const draft = {
    a: { kills: "5", booyah: true },
    b: { kills: "0", booyah: false },
  };
  deepEqual(validateResultsDraft(participants, draft), { ok: true, errors: {} });

  const invalid = validateResultsDraft(participants, {
    a: { kills: "-2", booyah: null },
    b: { kills: "1", booyah: false },
  });
  equal(invalid.ok, false);
  ok(invalid.errors.a.kills);
  ok(invalid.errors.a.booyah);
  equal(invalid.errors.b, undefined);
});
