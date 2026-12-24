import { test } from "node:test";
import { deepEqual, equal, ok } from "node:assert/strict";
import { leagueInputSchema, sortLeagues, type League } from "./leagues";

const basePayload = {
  name: "  Esports Royale Championship  ",
  season: " Season 4 ",
  banner_image_url: "",
  description: "  ",
  entry_rule: " Top 16 of each tournament qualify. ",
  prize_pool: 250000,
  start_date: "2027-01-05T10:00:00.000Z",
  end_date: "2027-03-20T18:00:00.000Z",
  tournament_ids: ["11111111-1111-4111-8111-111111111111"],
};

test("normalises a valid league payload", () => {
  const parsed = leagueInputSchema.safeParse(basePayload);
  ok(parsed.success);
  if (!parsed.success) return;
  equal(parsed.data.name, "Esports Royale Championship");
  equal(parsed.data.season, "Season 4");
  equal(parsed.data.banner_image_url, null);
  equal(parsed.data.description, null);
  equal(parsed.data.entry_rule, "Top 16 of each tournament qualify.");
  equal(parsed.data.prize_pool, 250000);
  deepEqual(parsed.data.tournament_ids, basePayload.tournament_ids);
});

test("accepts a league with no tournaments and no banner", () => {
  const parsed = leagueInputSchema.safeParse({
    ...basePayload,
    id: null,
    banner_image_url: null,
    tournament_ids: [],
  });
  ok(parsed.success);
  if (!parsed.success) return;
  deepEqual(parsed.data.tournament_ids, []);
  equal(parsed.data.id, null);
});

test("allows a zero prize pool", () => {
  const parsed = leagueInputSchema.safeParse({ ...basePayload, prize_pool: 0 });
  ok(parsed.success);
});

test("rejects a banner that is not an http(s) link", () => {
  for (const url of ["javascript:alert(1)", "data:image/png;base64,abc", "not a url"]) {
    const parsed = leagueInputSchema.safeParse({ ...basePayload, banner_image_url: url });
    equal(parsed.success, false, url);
    if (!parsed.success) equal(parsed.error.issues[0].path[0], "banner_image_url");
  }
});

test("rejects an end date on or before the start date", () => {
  for (const end of [basePayload.start_date, "2027-01-01T00:00:00.000Z"]) {
    const parsed = leagueInputSchema.safeParse({ ...basePayload, end_date: end });
    equal(parsed.success, false);
    if (!parsed.success) {
      ok(
        parsed.error.issues.some(
          (i) => i.path[0] === "end_date" && /after the start/i.test(i.message),
        ),
      );
    }
  }
});

test("rejects duplicate tournament ids", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const parsed = leagueInputSchema.safeParse({ ...basePayload, tournament_ids: [id, id] });
  equal(parsed.success, false);
  if (!parsed.success) {
    ok(parsed.error.issues.some((i) => i.path[0] === "tournament_ids"));
  }
});

test("rejects non-uuid tournament ids", () => {
  const parsed = leagueInputSchema.safeParse({ ...basePayload, tournament_ids: ["abc"] });
  equal(parsed.success, false);
});

test("rejects invalid prize pools and missing required fields", () => {
  for (const prize_pool of [-1, 1.5, 100000001, Number.NaN]) {
    equal(
      leagueInputSchema.safeParse({ ...basePayload, prize_pool }).success,
      false,
      String(prize_pool),
    );
  }
  equal(leagueInputSchema.safeParse({ ...basePayload, name: " A " }).success, false);
  equal(leagueInputSchema.safeParse({ ...basePayload, season: " " }).success, false);
  equal(leagueInputSchema.safeParse({ ...basePayload, entry_rule: " No " }).success, false);
  equal(leagueInputSchema.safeParse({ ...basePayload, start_date: "" }).success, false);
});

test("rejects more than 100 tournaments", () => {
  const ids = Array.from(
    { length: 101 },
    (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
  );
  equal(leagueInputSchema.safeParse({ ...basePayload, tournament_ids: ids }).success, false);
});

test("sorts leagues by newest start date first", () => {
  const make = (id: string, start_date: string, name: string) =>
    ({ id, name, start_date }) as League;
  const sorted = sortLeagues([
    make("a", "2026-01-01T00:00:00.000Z", "Alpha"),
    make("b", "2027-01-01T00:00:00.000Z", "Beta"),
    make("c", "2027-01-01T00:00:00.000Z", "Gamma"),
  ]);
  deepEqual(
    sorted.map((l) => l.id),
    ["b", "c", "a"],
  );
});
