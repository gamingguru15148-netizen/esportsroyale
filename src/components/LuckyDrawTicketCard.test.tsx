import { test } from "node:test";
import { ok, equal } from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { LuckyDrawTicketCard } from "./LuckyDrawTicketCard";
import { LuckyDrawForm } from "@/components/admin/LuckyDrawForm";
import { Dialog } from "@/components/ui/dialog";
import type { LuckyDrawPlayerView } from "@/lib/lucky-draw";

const base: LuckyDrawPlayerView = {
  id: "00000000-0000-4000-8000-000000000401",
  title: "Friday Coin Drop",
  description: "One winner takes the top prize when entries close.",
  entryFee: 50,
  totalSlots: 10,
  filledSlots: 3,
  status: "open",
  joined: false,
  joinedAt: null,
  resultVideoUrl: null,
  resultsPublishedAt: null,
  createdAt: "2026-12-28T10:00:00.000Z",
  prizes: [
    {
      id: "p1",
      name: "1,000 Royal Coins",
      description: "Credited to wallet",
      quantity: 1,
      position: 1,
    },
    { id: "p2", name: "100 Royal Coins", description: "", quantity: 2, position: 2 },
  ],
  winners: [],
};

function render(
  overrides: Partial<LuckyDrawPlayerView> = {},
  balance: number | null = 200,
  currentUserId = "player-1",
) {
  return renderToStaticMarkup(
    <LuckyDrawTicketCard
      draw={{ ...base, ...overrides }}
      coinBalance={balance}
      currentUserId={currentUserId}
      onJoin={() => {}}
      onAddCoins={() => {}}
    />,
  ).replaceAll("&#x27;", "'");
}

test("open ticket shows prize, fee, slots, progress and join action", () => {
  const html = render();
  for (const text of [
    "Open now",
    "Friday Coin Drop",
    "1,000 Royal Coins",
    "100 Royal Coins",
    "7 spots left at 50 Royal Coins.",
    "Join for 50 Royal Coins",
  ]) {
    ok(html.includes(text), `missing ${text}`);
  }
  ok(html.includes('role="progressbar"'));
  ok(html.includes('aria-valuenow="3"'));
  ok(html.includes('aria-valuemax="10"'));
  ok(!html.includes("You're in"));
});

test("player without enough coins gets an add-coins action and shortfall", () => {
  const html = render({}, 20);
  ok(html.includes("Add 30 Royal Coins"));
  ok(html.includes("You need 30 more to join this draw."));
  ok(!html.includes("Join for 50 Royal Coins"));
});

test("joined player sees confirmation instead of a join button", () => {
  const html = render({ joined: true, filledSlots: 4, joinedAt: "2026-12-28T10:05:00.000Z" });
  ok(html.includes("You're in"));
  ok(html.includes("Entry confirmed"));
  ok(!html.includes("Join for 50 Royal Coins"));
});

test("full draw disables joining and explains all slots are taken", () => {
  const html = render({ filledSlots: 10 });
  ok(html.includes("All slots are filled — no more entries."));
  ok(html.includes("All slots are full."));
  ok(html.includes('disabled=""'));
  ok(!html.includes("Join for 50 Royal Coins"));
});

test("closed draw hides join and tells players results are coming", () => {
  const html = render({ status: "closed", filledSlots: 6 });
  ok(html.includes("Awaiting results"));
  ok(html.includes("Winners and the result video are coming soon."));
  ok(!html.includes("Join for"));
});

test("loading balance shows a checking state instead of a false shortfall", () => {
  const html = render({}, null);
  ok(html.includes("Checking your balance…"));
  ok(!html.includes("Add 30 Royal Coins"));
});

test("completed draw renders the result video, ordered winners and personal win banner", () => {
  const html = render({
    status: "completed",
    filledSlots: 10,
    joined: true,
    resultVideoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    resultsPublishedAt: "2026-12-29T12:00:00.000Z",
    winners: [
      {
        rank: 1,
        userId: "player-1",
        username: "Alpha",
        gameName: "AlphaFF",
        prizeName: "1,000 Royal Coins",
      },
      {
        rank: 2,
        userId: "player-2",
        username: "Bravo",
        gameName: null,
        prizeName: "100 Royal Coins",
      },
    ],
  });
  ok(html.includes("Results announced"));
  ok(html.includes("You won"));
  ok(html.includes("Result video"));
  ok(html.includes("youtube-nocookie.com/embed/dQw4w9WgXcQ"));
  ok(html.includes("Winner list"));
  ok(html.includes("#1") && html.includes("#2"));
  ok(html.includes("Alpha") && html.includes("Bravo"));
  ok(html.includes("Announced"));
  ok(!html.includes("Join for"));
});

test("completed draw with a direct video file uses the native video player", () => {
  const html = render({
    status: "completed",
    resultVideoUrl: "https://cdn.example.com/reveal.mp4",
    winners: [
      {
        rank: 1,
        userId: "player-2",
        username: "Bravo",
        gameName: null,
        prizeName: "1,000 Royal Coins",
      },
    ],
  });
  ok(html.includes("<video"));
  ok(html.includes('src="https://cdn.example.com/reveal.mp4"'));
  ok(!html.includes("You won"));
});

test("admin create form renders draw fields and dynamic prize inputs", () => {
  const html = renderToStaticMarkup(
    <Dialog open>
      <LuckyDrawForm initial={null} onSaved={() => {}} onCancel={() => {}} />
    </Dialog>,
  );
  for (const text of [
    "Create a lucky draw",
    "Draw title",
    "Description",
    "Entry fee (Royal Coins)",
    "Total slots",
    "Prize 1",
    "Prize name",
    "How many",
    "Ticket preview",
    "Create lucky draw",
  ]) {
    ok(html.includes(text), `missing ${text}`);
  }
  equal((html.match(/id="prize-\d+-name"/g) ?? []).length, 1);
  ok(!html.includes('id="close-time"'));
});
