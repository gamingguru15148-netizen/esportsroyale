import { test } from "node:test";
import { deepEqual, equal } from "node:assert/strict";
import { tournamentInputSchema, tournamentValues } from "./tournament-input";

const input = tournamentInputSchema.parse({
  title: "Test match",
  game: "Free Fire",
  mode: "BR",
  entry_fee: 10,
  prize_pool: 100,
  per_kill: 2,
  total_slots: 10,
  start_time: "2026-12-10T12:00:00.000Z",
  status: "upcoming",
  room_id: "private-room",
  room_password: "private-password",
});

test("room credentials never enter tournament writes", () => {
  const values = tournamentValues(input);
  equal(Object.hasOwn(values.tournament, "room_id"), false);
  equal(Object.hasOwn(values.tournament, "room_password"), false);
  equal(values.room.room_id, "private-room");
});
test("room release defaults to exactly 15 minutes before start", () => {
  equal(tournamentValues(input).room.release_at, "2026-12-10T11:45:00.000Z");
});
test("an explicit release time is preserved", () => {
  equal(
    tournamentValues({ ...input, release_at: "2026-12-10T11:30:00Z" }).room.release_at,
    "2026-12-10T11:30:00Z",
  );
});
test("registration defaults to the start time", () => {
  equal(tournamentValues(input).tournament.registration_closes_at, input.start_time);
});
test("invalid tournament timestamps are rejected", () => {
  deepEqual(tournamentInputSchema.safeParse({ ...input, start_time: "invalid" }).success, false);
});
test("card fields default for older tournament forms", () => {
  const values = tournamentValues(input).tournament;
  equal(values.team_mode, "squad");
  equal(values.match_type, "per_kill");
  deepEqual(values.survival_payouts, []);
});
test("survival payouts and custom description are kept on tournament writes", () => {
  const values = tournamentValues({
    ...input,
    team_mode: "duo",
    match_type: "survival",
    survival_payouts: [
      { rank: 1, prize: 300 },
      { rank: 2, prize: 150 },
      { rank: 3, prize: 50 },
    ],
    custom_description: "No revive",
  }).tournament;
  equal(values.team_mode, "duo");
  equal(values.match_type, "survival");
  deepEqual(values.survival_payouts, [
    { rank: 1, prize: 300 },
    { rank: 2, prize: 150 },
    { rank: 3, prize: 50 },
  ]);
  equal(values.custom_description, "No revive");
});

test("empty tournament name is generated from mode and match type", () => {
  const base = {
    ...input,
    title: "",
    entry_fee: 50,
    total_slots: 20,
    per_kill: 10,
  };
  equal(
    tournamentValues({
      ...input,
      ...base,
      team_mode: "solo",
      match_type: "survival",
      survival_payouts: [{ rank: 1, prize: 100 }],
    }).tournament.title,
    "Solo Survival",
  );
  equal(
    tournamentValues({ ...input, ...base, team_mode: "duo", match_type: "per_kill", per_kill: 10 })
      .tournament.title,
    "Duo Per Kill",
  );
  equal(
    tournamentValues({
      ...input,
      ...base,
      team_mode: "squad",
      match_type: "survival",
      survival_payouts: [{ rank: 1, prize: 100 }],
    }).tournament.title,
    "Squad Survival",
  );
  equal(
    tournamentValues({
      ...input,
      ...base,
      team_mode: "solo",
      match_type: "custom",
      custom_description: "Pistol only",
    }).tournament.title,
    "Solo Pistol only",
  );
});

test("explicit tournament name is preserved", () => {
  equal(
    tournamentValues({ ...input, title: "Friday Night Clash" }).tournament.title,
    "Friday Night Clash",
  );
});

test("survival requires valid ranks and prizes", () => {
  const survival = { ...input, match_type: "survival" as const };
  equal(tournamentInputSchema.safeParse({ ...survival, survival_payouts: [] }).success, false);
  equal(
    tournamentInputSchema.safeParse({ ...survival, survival_payouts: [{ rank: 2, prize: 100 }] })
      .success,
    false,
  );
  equal(
    tournamentInputSchema.safeParse({ ...survival, survival_payouts: [{ rank: 1, prize: 0 }] })
      .success,
    false,
  );
  equal(
    tournamentInputSchema.safeParse({
      ...survival,
      survival_payouts: [
        { rank: 1, prize: 500 },
        { rank: 2, prize: 250 },
        { rank: 3, prize: 100 },
      ],
    }).success,
    true,
  );
});

test("per kill rejects zero price and custom rejects empty description", () => {
  equal(
    tournamentInputSchema.safeParse({ ...input, match_type: "per_kill", per_kill: 0 }).success,
    false,
  );
  equal(
    tournamentInputSchema.safeParse({ ...input, match_type: "custom", custom_description: "   " })
      .success,
    false,
  );
  equal(
    tournamentInputSchema.safeParse({
      ...input,
      match_type: "custom",
      custom_description: "No revive",
    }).success,
    true,
  );
});

test("registration close must be before tournament start", () => {
  equal(
    tournamentInputSchema.safeParse({ ...input, registration_closes_at: input.start_time }).success,
    false,
  );
  equal(
    tournamentInputSchema.safeParse({
      ...input,
      registration_closes_at: "2026-12-10T12:30:00.000Z",
    }).success,
    false,
  );
  equal(
    tournamentInputSchema.safeParse({
      ...input,
      registration_closes_at: "2026-12-10T11:30:00.000Z",
    }).success,
    true,
  );
});

test("entry fee and slots must be valid, rules are saved, prize pool is derived", () => {
  equal(tournamentInputSchema.safeParse({ ...input, entry_fee: 0 }).success, false);
  equal(tournamentInputSchema.safeParse({ ...input, total_slots: 1 }).success, false);
  const values = tournamentValues({
    ...input,
    match_type: "survival",
    survival_payouts: [
      { rank: 1, prize: 500 },
      { rank: 2, prize: 250 },
      { rank: 3, prize: 100 },
    ],
    rules: "  No emulators  ",
  }).tournament;
  equal(values.rules, "No emulators");
  equal(values.prize_pool, 850);
  const perKill = tournamentValues({
    ...input,
    match_type: "per_kill",
    per_kill: 15,
    total_slots: 20,
  }).tournament;
  equal(perKill.prize_pool, 300);
});
