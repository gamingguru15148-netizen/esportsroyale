import { test } from "node:test";
import { deepEqual, equal } from "node:assert/strict";
import {
  MATCH_TYPE_FILTERS,
  normalizeMatchType,
  toggleMatchTypeFilter,
  tournamentMatchesFilters,
} from "./tournament-filters";
import type { MatchType } from "./tournament-filters";

const tournaments = [
  { id: "a", match_type: "per_kill" },
  { id: "b", match_type: "survival" },
  { id: "c", match_type: "custom" },
  { id: "d", match_type: "Per Kill" },
];

test("filters offer All and the three match types", () => {
  deepEqual(
    MATCH_TYPE_FILTERS.map((f) => [f.key, f.label]),
    [
      ["per_kill", "Per Kill"],
      ["survival", "Survival"],
      ["custom", "Custom"],
    ],
  );
});

test("normalizes stored match_type values", () => {
  equal(normalizeMatchType("per_kill"), "per_kill");
  equal(normalizeMatchType("Per Kill"), "per_kill");
  equal(normalizeMatchType("PERKILL"), "per_kill");
  equal(normalizeMatchType("per-kill"), "per_kill");
  equal(normalizeMatchType("survival"), "survival");
  equal(normalizeMatchType("Custom"), "custom");
  equal(normalizeMatchType(""), null);
  equal(normalizeMatchType(null), null);
});

test("empty selection shows every tournament", () => {
  const selected = new Set<MatchType>();
  deepEqual(
    tournaments.filter((t) => tournamentMatchesFilters(t.match_type, selected)).map((t) => t.id),
    ["a", "b", "c", "d"],
  );
});

test("multiple match types can be selected together", () => {
  const selected = new Set<MatchType>(["per_kill", "survival"]);
  deepEqual(
    tournaments.filter((t) => tournamentMatchesFilters(t.match_type, selected)).map((t) => t.id),
    ["a", "b", "d"],
  );
});

test("selecting individual filters removes All", () => {
  equal(toggleMatchTypeFilter(new Set(), "per_kill").has("per_kill"), true);
  const both = toggleMatchTypeFilter(toggleMatchTypeFilter(new Set(), "per_kill"), "custom");
  deepEqual([...both].sort(), ["custom", "per_kill"]);
  deepEqual([...toggleMatchTypeFilter(both, "per_kill")], ["custom"]);
});

test("selecting All clears the other selections", () => {
  const selected = new Set<MatchType>(["per_kill", "custom"]);
  deepEqual([...toggleMatchTypeFilter(selected, "all")], []);
});
