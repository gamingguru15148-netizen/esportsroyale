import { test } from "node:test";
import { ok, equal } from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { TournamentCard, type TournamentCardData } from "./TournamentCard";
import { TournamentManager } from "@/components/admin/TournamentManager";
import { TournamentForm } from "@/components/admin/TournamentForm";

const now = Date.parse("2026-12-22T10:00:00.000Z");
const start = "2026-12-22T11:02:03.000Z";

const base: TournamentCardData = {
  id: "t-1",
  title: "Friday Clash",
  game: "Free Fire",
  map: "Bermuda",
  mode: "BR",
  team_mode: "solo",
  match_type: "per_kill",
  entry_fee: 20,
  prize_pool: 1000,
  per_kill: 15,
  total_slots: 10,
  start_time: start,
  status: "upcoming",
  registration_closes_at: "2026-12-22T10:30:00.000Z",
  custom_description: null,
  survival_payouts: [],
};

function render(
  overrides: Partial<TournamentCardData> = {},
  opts: { joined?: boolean; taken?: number } = {},
) {
  return renderToStaticMarkup(
    <TournamentCard
      tournament={{ ...base, ...overrides }}
      joined={opts.joined ?? false}
      takenSlots={opts.taken ?? 3}
      now={now}
      joining={false}
      onJoin={() => {}}
    />,
  );
}

test("per-kill card shows name, mode, match type, coins, slots, countdown and join", () => {
  const html = render();
  for (const text of [
    "Friday Clash",
    "Solo",
    "Per Kill",
    "Prize Pool",
    "1,000",
    "Entry Fee",
    "20",
    "Per Kill",
    "15",
    "per elimination",
    "7",
    "/ 10",
    "Starts in",
    "01h 02m 03s",
    "Join Match",
  ]) {
    ok(html.includes(text), `missing ${text}`);
  }
  ok(
    (html.match(/aria-label="Royal Coins"/g) ?? []).length >= 4,
    "every amount has the coin symbol",
  );
  ok(html.includes(">Join Match"), "join button is enabled");
  ok(!html.includes('disabled=""'), "join state is not disabled");
});

test("survival card lists top ranks and prizes", () => {
  const html = render({
    match_type: "survival",
    survival_payouts: [
      { rank: 1, prize: 300 },
      { rank: 2, prize: 150 },
      { rank: 3, prize: 50 },
    ],
  });
  ok(html.includes("Survival"));
  ok(html.includes("Top 3 Payouts"));
  ok(html.includes("#1") && html.includes("#2") && html.includes("#3"));
  ok(html.includes("300") && html.includes("150") && html.includes("50"));
  ok(!html.includes("per elimination"));
});

test("custom card shows admin description", () => {
  const html = render({ match_type: "custom", custom_description: "No revive, no gloo walls." });
  ok(html.includes("Custom"));
  ok(html.includes("No revive, no gloo walls."));
});

test("non-join states disable the action and hide Join", () => {
  const joined = render({}, { joined: true });
  ok(joined.includes("Joined") && !joined.includes("Join Match"));
  ok(joined.includes('disabled=""'));

  const closed = render({}, { taken: 10 });
  ok(closed.includes("Registration Closed") && closed.includes('disabled=""'));

  const live = render({ status: "live" });
  ok(live.includes("Live Now") && live.includes('disabled=""'));

  const finished = render({ status: "completed" });
  ok(
    finished.includes("Finished") &&
      !finished.includes("Starts in") &&
      finished.includes('disabled=""'),
  );

  const started = render({ start_time: "2026-12-22T09:00:00.000Z" });
  ok(started.includes("Live Now"));
  equal(started.includes("Join Match"), false);
});

const adminBase = {
  ...base,
  id: "11111111-1111-4111-8111-111111111111",
  team_mode: "solo",
  rules: null,
  room_id: null,
  room_password: null,
  release_at: null,
};

test("admin tournaments manager lists tournaments as cards with edit and delete actions", () => {
  const html = renderToStaticMarkup(
    <TournamentManager
      tournaments={[
        adminBase,
        {
          ...adminBase,
          id: "22222222-2222-4222-8222-222222222222",
          title: "Sunday Squad Cup",
          team_mode: "squad",
          match_type: "survival",
          entry_fee: 50,
          prize_pool: 2500,
          total_slots: 40,
          status: "live",
          survival_payouts: [{ rank: 1, prize: 2500 }],
        },
      ]}
      onDone={() => {}}
    />,
  );
  for (const text of [
    "New tournament",
    "2 tournaments · 1 upcoming.",
    "Friday Clash",
    "Sunday Squad Cup",
    "Solo · Per Kill",
    "Squad · Survival",
    "Prize pool",
    "2,500",
    "upcoming",
    "live",
    'aria-label="Edit Friday Clash"',
    'aria-label="Delete Sunday Squad Cup"',
  ]) {
    ok(html.includes(text), `missing ${text}`);
  }
});

test("admin tournaments manager shows an empty state with a create action", () => {
  const html = renderToStaticMarkup(<TournamentManager tournaments={[]} onDone={() => {}} />);
  ok(html.includes("Set up the first match"));
  ok(html.includes("Create tournament"));
  ok(html.includes("No tournaments created yet."));
});

test("admin tournament form edits an existing tournament inside the admin tokens", () => {
  const html = renderToStaticMarkup(
    <TournamentForm initial={adminBase} onSaved={() => {}} onCancel={() => {}} />,
  );
  for (const text of [
    "Edit Friday Clash",
    "Update tournament",
    "LIVE CARD PREVIEW",
    "Cancel",
    'aria-pressed="true"',
  ]) {
    ok(html.includes(text), `missing ${text}`);
  }
  ok(!html.includes("midnight-lobby"), "form no longer uses the isolated dark palette");
  ok(!html.includes("Registration closes"), "registration close time field is removed");
  ok(!html.includes('id="close-time"'), "registration close time input is removed");
});
