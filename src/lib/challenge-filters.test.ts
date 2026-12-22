import { test } from "node:test";
import { equal } from "node:assert/strict";
import {
  challengeMatchesFilters,
  toggleChallengeFilter,
  type ChallengeFilterSelection,
} from "./challenge-filters";

const select = (...keys: Array<"cs" | "lw" | "1v1" | "2v2" | "headshot">) =>
  new Set(keys) as ChallengeFilterSelection;

const cards = [
  { name: "cs-1v1-hs", mode: "cs" as const, format: "1v1" as const, headshot_only: true },
  { name: "cs-2v2-no", mode: "cs" as const, format: "2v2" as const, headshot_only: false },
  { name: "lw-1v1-no", mode: "lw" as const, format: "1v1" as const, headshot_only: false },
  { name: "lw-2v2-hs", mode: "lw" as const, format: "2v2" as const, headshot_only: true },
];

const names = (selected: ChallengeFilterSelection) =>
  cards.filter((card) => challengeMatchesFilters(card, selected)).map((card) => card.name);

test("no selection (All) shows every challenge", () => {
  equal(names(select()).length, 4);
});

test("multiple mode filters match any selected mode", () => {
  equal(names(select("cs")).join(","), "cs-1v1-hs,cs-2v2-no");
  equal(names(select("cs", "lw")).length, 4);
});

test("multiple format filters match any selected format", () => {
  equal(names(select("1v1")).join(","), "cs-1v1-hs,lw-1v1-no");
});

test("filters across groups combine with and", () => {
  equal(names(select("cs", "2v2")).join(","), "cs-2v2-no");
  equal(names(select("cs", "lw", "1v1", "headshot")).join(","), "cs-1v1-hs");
  equal(names(select("lw", "headshot")).join(","), "lw-2v2-hs");
});

test("selecting All clears other selections", () => {
  const next = toggleChallengeFilter(select("cs", "headshot"), "all");
  equal(next.size, 0);
});

test("selecting an individual filter keeps All unselected and toggles off on second tap", () => {
  const one = toggleChallengeFilter(select(), "cs");
  equal(one.has("cs"), true);
  equal(one.size, 1);
  const two = toggleChallengeFilter(one, "lw");
  equal(two.has("cs") && two.has("lw"), true);
  const off = toggleChallengeFilter(two, "cs");
  equal(off.has("cs"), false);
  equal(off.has("lw"), true);
});
