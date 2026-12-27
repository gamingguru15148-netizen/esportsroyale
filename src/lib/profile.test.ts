import { test } from "node:test";
import { deepEqual, equal } from "node:assert/strict";
import {
  DEFAULT_PROFILE_RING_COLOR,
  GENDER_OPTIONS,
  PROFILE_RING_COLORS,
  formatStatNumber,
  formatWinRate,
  genderLabel,
  normalizeProfileGender,
  normalizeProfileRingColor,
  profileEditSchema,
  profileRingColorVariable,
  winRatePercent,
} from "./profile";

test("ring colors are eight distinct options with yellow as default", () => {
  equal(PROFILE_RING_COLORS.length, 8);
  equal(new Set(PROFILE_RING_COLORS.map((color) => color.id)).size, 8);
  deepEqual(
    PROFILE_RING_COLORS.map((color) => color.id),
    ["red", "cyan", "green", "yellow", "purple", "orange", "black", "white"],
  );
  equal(DEFAULT_PROFILE_RING_COLOR, "yellow");
});

test("unknown or missing ring colors fall back to yellow and legacy blue maps to cyan", () => {
  equal(normalizeProfileRingColor("purple"), "purple");
  equal(normalizeProfileRingColor("blue"), "cyan");
  equal(normalizeProfileRingColor("pink"), "yellow");
  equal(normalizeProfileRingColor(null), "yellow");
  equal(normalizeProfileRingColor(undefined), "yellow");
  equal(profileRingColorVariable("red"), "var(--profile-ring-red)");
  equal(profileRingColorVariable("cyan"), "var(--profile-ring-cyan)");
  equal(profileRingColorVariable("black"), "var(--profile-ring-black)");
  equal(profileRingColorVariable("white"), "var(--profile-ring-white)");
  equal(profileRingColorVariable("nope"), "var(--profile-ring-yellow)");
});

test("gender options map ids to readable labels and reject unknown values", () => {
  equal(GENDER_OPTIONS.length, 4);
  equal(genderLabel("male"), "Male");
  equal(genderLabel("female"), "Female");
  equal(genderLabel("other"), "Other");
  equal(genderLabel("prefer_not_to_say"), "Prefer not to say");
  equal(genderLabel("unknown"), null);
  equal(normalizeProfileGender(""), null);
  equal(normalizeProfileGender("female"), "female");
});

test("win rate handles zero matches, rounding and clamping", () => {
  equal(winRatePercent(0, 0), 0);
  equal(winRatePercent(4, 3), 75);
  equal(winRatePercent(3, 1), 33);
  equal(winRatePercent(3, 2), 67);
  equal(winRatePercent(5, 9), 100);
  equal(formatWinRate(0, 0), "0%");
  equal(formatWinRate(8, 6), "75%");
});

test("profile edit schema accepts valid gender and ring color", () => {
  const parsed = profileEditSchema.safeParse({ gender: "female", ringColor: "orange" });
  equal(parsed.success, true);
  equal(profileEditSchema.safeParse({ gender: null, ringColor: "yellow" }).success, true);
  equal(profileEditSchema.safeParse({ gender: "male", ringColor: "pink" }).success, false);
  equal(profileEditSchema.safeParse({ gender: "robot", ringColor: "blue" }).success, false);
  equal(profileEditSchema.safeParse({ ringColor: "cyan" }).success, true);
  equal(profileEditSchema.safeParse({ ringColor: "black" }).success, true);
  equal(profileEditSchema.safeParse({ ringColor: "white" }).success, true);
  equal(profileEditSchema.safeParse({ ringColor: "blue" }).success, false);
});

test("stat numbers use Indian grouping and never go negative", () => {
  equal(formatStatNumber(1234567), "12,34,567");
  equal(formatStatNumber(-5), "0");
  equal(formatStatNumber(null), "0");
});
