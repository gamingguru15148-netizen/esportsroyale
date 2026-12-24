import { test } from "node:test";
import { ok } from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { LeagueManager } from "./LeagueManager";
import type { League, LeagueTournament } from "@/lib/leagues";

const now = Date.now();
const league: League = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Esports Royale Championship",
  season: "Season 4",
  banner_image_url: null,
  description: "The road to the grand final.",
  entry_rule: "Top 16 of each tournament qualify.",
  prize_pool: 250000,
  start_date: new Date(now - 86_400_000).toISOString(),
  end_date: new Date(now + 86_400_000).toISOString(),
  created_at: new Date(now).toISOString(),
  updated_at: new Date(now).toISOString(),
};

const tournaments = [
  {
    id: "t-1",
    title: "Opening Clash",
    status: "completed",
    start_time: "2026-12-01T10:00:00.000Z",
  },
  {
    id: "t-2",
    title: "Mid-Season Showdown",
    status: "upcoming",
    start_time: "2026-12-15T10:00:00.000Z",
  },
  { id: "t-3", title: "Grand Finale", status: "upcoming", start_time: "2027-01-10T10:00:00.000Z" },
];

const links: LeagueTournament[] = [
  { league_id: league.id, tournament_id: "t-2", position: 0, created_at: "" },
  { league_id: league.id, tournament_id: "t-1", position: 1, created_at: "" },
];

test("renders a league with its ordered tournaments and remaining picker options", () => {
  const html = renderToStaticMarkup(
    <LeagueManager
      leagues={[league]}
      leagueTournaments={links}
      tournaments={tournaments}
      leaguesReady
      onDone={() => {}}
    />,
  );
  ok(html.includes("Esports Royale Championship"));
  ok(html.includes("Season 4"));
  ok(html.includes("2,50,000"));
  ok(html.includes("Royal Coins"));
  ok(html.includes("Top 16 of each tournament qualify."));
  ok(html.indexOf("Mid-Season Showdown") < html.indexOf("Opening Clash"));
  ok(html.includes("Move Mid-Season Showdown up"));
  ok(html.includes("Grand Finale"), "unattached tournament should be offered in the picker");
  ok(!html.includes("Opening Clash ·"), "attached tournament should not be offered again");
});

test("renders the empty state when there are no leagues", () => {
  const html = renderToStaticMarkup(
    <LeagueManager
      leagues={[]}
      leagueTournaments={[]}
      tournaments={tournaments}
      leaguesReady
      onDone={() => {}}
    />,
  );
  ok(html.includes("Start the first season"));
  ok(html.includes("Create league"));
});

test("explains when league storage is unavailable", () => {
  const html = renderToStaticMarkup(
    <LeagueManager
      leagues={[]}
      leagueTournaments={[]}
      tournaments={tournaments}
      leaguesReady={false}
      onDone={() => {}}
    />,
  );
  ok(html.includes("League storage is not set up"));
  ok(!html.includes("Start the first season"));
});
