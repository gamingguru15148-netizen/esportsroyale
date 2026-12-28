import { test } from "node:test";
import { deepEqual, equal } from "node:assert/strict";
import {
  availableSlots,
  formatCountdown,
  getTournamentState,
  isJoinAllowed,
  matchTypeLabel,
  msUntilStart,
  normalizeSurvivalPayouts,
  teamModeLabel,
} from "./tournament-state";

const START = "2026-12-22T12:00:00.000Z";

test("open tournament is joinable before registration closes", () => {
  const state = getTournamentState(
    { status: "upcoming", start_time: START, registration_closes_at: "2026-12-22T11:30:00.000Z" },
    { joined: false, now: Date.parse("2026-12-22T10:00:00.000Z") },
  );
  equal(state, "join");
  equal(isJoinAllowed(state), true);
});

test("joined, closed, live and finished states follow registration and match timing", () => {
  const t = {
    status: "upcoming",
    start_time: START,
    registration_closes_at: "2026-12-22T11:30:00.000Z",
  };
  equal(
    getTournamentState(t, { joined: true, now: Date.parse("2026-12-22T10:00:00.000Z") }),
    "joined",
  );
  equal(
    getTournamentState(t, { joined: false, now: Date.parse("2026-12-22T11:45:00.000Z") }),
    "registration_closed",
  );
  equal(getTournamentState(t, { joined: false, now: Date.parse(START) }), "live");
  equal(
    getTournamentState(
      { ...t, status: "live" },
      { joined: false, now: Date.parse("2026-12-22T10:00:00.000Z") },
    ),
    "live",
  );
  equal(
    getTournamentState(
      { ...t, status: "completed" },
      { joined: true, now: Date.parse("2026-12-22T10:00:00.000Z") },
    ),
    "finished",
  );
  equal(
    getTournamentState(
      { ...t, status: "cancelled" },
      { joined: false, now: Date.parse("2026-12-22T10:00:00.000Z") },
    ),
    "finished",
  );
  equal(isJoinAllowed("joined"), false);
  equal(isJoinAllowed("registration_closed"), false);
  equal(isJoinAllowed("live"), false);
  equal(isJoinAllowed("finished"), false);
});

test("full slots close registration", () => {
  equal(
    getTournamentState(
      { status: "upcoming", start_time: START },
      { joined: false, slotsFull: true, now: Date.parse("2026-12-22T10:00:00.000Z") },
    ),
    "registration_closed",
  );
});

test("countdown formats days, hours, minutes and seconds", () => {
  const ms = ((2 * 24 + 4) * 3600 + 12 * 60 + 8) * 1000;
  equal(formatCountdown(ms), "2d 04h 12m 08s");
  equal(formatCountdown(3723000), "01h 02m 03s");
  equal(formatCountdown(123000), "02m 03s");
  equal(formatCountdown(8000), "08s");
  equal(formatCountdown(-5000), "00s");
  equal(msUntilStart(START, Date.parse(START) - 9000), 9000);
  equal(msUntilStart(START, Date.parse(START) + 9000), 0);
});

test("available slots clamp at zero", () => {
  equal(availableSlots(100, 40), 60);
  equal(availableSlots(10, 12), 0);
  equal(availableSlots(0, 0), 0);
});

test("survival payouts normalize, sort and drop invalid rows", () => {
  deepEqual(
    normalizeSurvivalPayouts([
      { rank: 3, prize: 100 },
      { rank: 1, prize: 500.4 },
      { rank: 2, prize: -1 },
      { rank: "x", prize: 10 },
    ]),
    [
      { rank: 1, prize: 500 },
      { rank: 3, prize: 100 },
    ],
  );
  deepEqual(normalizeSurvivalPayouts('[{"rank":1,"prize":250},{"rank":2,"prize":150}]'), [
    { rank: 1, prize: 250 },
    { rank: 2, prize: 150 },
  ]);
  deepEqual(normalizeSurvivalPayouts(null), []);
});

test("team mode and match type labels", () => {
  equal(teamModeLabel("solo", "BR"), "Solo");
  equal(teamModeLabel("duo", null), "Duo");
  equal(teamModeLabel("squad", null), "Squad");
  equal(teamModeLabel(null, "LW"), "Solo");
  equal(teamModeLabel(null, "BR"), "Squad");
  equal(matchTypeLabel("per_kill"), "Per Kill");
  equal(matchTypeLabel("Survival"), "Survival");
  equal(matchTypeLabel("custom"), "Custom");
});
