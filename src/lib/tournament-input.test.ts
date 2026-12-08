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
