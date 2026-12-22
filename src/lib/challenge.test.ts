import { test } from "node:test";
import { equal, ok } from "node:assert/strict";
import {
  EMPTY_CHALLENGE_DRAFT,
  calculateChallengeBreakdown,
  calculateChallengePrize,
  headshotName,
  modeName,
  newIdempotencyKey,
  sanitizeEntryFeeInput,
  validateEntryFee,
} from "./challenge";

test("entry fee input keeps digits only and caps length", () => {
  equal(sanitizeEntryFeeInput("12a3"), "123");
  equal(sanitizeEntryFeeInput(" 50 RC "), "50");
  equal(sanitizeEntryFeeInput("123456789"), "123456");
  equal(sanitizeEntryFeeInput("abc"), "");
});

test("entry fee validation enforces minimum 5 and whole numbers", () => {
  equal(validateEntryFee("").ok, false);
  equal(validateEntryFee("4").ok, false);
  equal(validateEntryFee("0").ok, false);
  equal(validateEntryFee("2.5").ok, false);
  equal(validateEntryFee("-10").ok, false);
  equal(validateEntryFee("abc").ok, false);
  equal(validateEntryFee("100001").ok, false);
  equal(validateEntryFee("5").ok, true);
  equal(validateEntryFee("05").ok, true);
  const valid = validateEntryFee("250");
  ok(valid.ok);
  if (valid.ok) equal(valid.value, 250);
});

test("prize is total entry fees minus 10% commission", () => {
  equal(calculateChallengePrize(10, "1v1"), 18);
  equal(calculateChallengePrize(10, "2v2"), 36);
  equal(calculateChallengePrize(5, "1v1"), 9);
  equal(calculateChallengePrize(5, "2v2"), 18);

  const solo = calculateChallengeBreakdown(10, "1v1");
  equal(solo.playerCount, 2);
  equal(solo.totalEntryFees, 20);
  equal(solo.commission, 2);
  equal(solo.prize, 18);

  const duo = calculateChallengeBreakdown(10, "2v2");
  equal(duo.playerCount, 4);
  equal(duo.totalEntryFees, 40);
  equal(duo.commission, 4);
  equal(duo.prize, 36);
});

test("prize rounding consistently floors fractional coins", () => {
  equal(calculateChallengePrize(6, "1v1"), 10);
  equal(calculateChallengePrize(6, "2v2"), 21);
  equal(calculateChallengePrize(7, "1v1"), 12);
  equal(calculateChallengePrize(100000, "1v1"), 180000);
  equal(calculateChallengePrize(100000, "2v2"), 360000);
});

test("idempotency keys are unique UUIDs", () => {
  const first = newIdempotencyKey();
  const second = newIdempotencyKey();
  ok(first !== second);
  ok(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(first));
});

test("labels map selections for the summary", () => {
  equal(modeName("cs"), "Clash Squad");
  equal(modeName("lw"), "Lone Wolf");
  equal(headshotName(true), "Headshots only");
  equal(headshotName(false), "Any elimination");
  equal(EMPTY_CHALLENGE_DRAFT.entryFee, null);
});
