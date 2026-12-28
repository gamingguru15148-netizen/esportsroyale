import { test } from "node:test";
import { equal, ok } from "node:assert/strict";
import {
  canJoinLuckyDraw,
  luckyDrawInputSchema,
  luckyDrawResultsSchema,
  luckyDrawStatusLabel,
  parseLuckyDrawVideo,
  resultWinnersError,
  slotsRemaining,
} from "./lucky-draw";

const PRIZE_A = "00000000-0000-4000-8000-000000000101";
const PRIZE_B = "00000000-0000-4000-8000-000000000102";
const ENTRY_1 = "00000000-0000-4000-8000-000000000201";
const ENTRY_2 = "00000000-0000-4000-8000-000000000202";

test("video links accept YouTube, Shorts, youtu.be and direct video files", () => {
  const watch = parseLuckyDrawVideo("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  equal(watch?.kind, "youtube");
  ok(watch && watch.kind === "youtube" && watch.embedUrl.includes("/embed/dQw4w9WgXcQ"));

  const short = parseLuckyDrawVideo("https://youtube.com/shorts/abc123XYZ_-");
  equal(short?.kind, "youtube");
  ok(short && short.kind === "youtube" && short.embedUrl.includes("/embed/abc123XYZ_-"));

  const shortLink = parseLuckyDrawVideo("https://youtu.be/dQw4w9WgXcQ?t=5");
  equal(shortLink?.kind, "youtube");

  const direct = parseLuckyDrawVideo("https://cdn.example.com/reveal.mp4");
  equal(direct?.kind, "video");

  const other = parseLuckyDrawVideo("https://example.com/live/replay");
  equal(other?.kind, "link");
});

test("video links reject unsafe or malformed values", () => {
  equal(parseLuckyDrawVideo(""), null);
  equal(parseLuckyDrawVideo("javascript:alert(1)"), null);
  equal(parseLuckyDrawVideo("data:text/html,hello"), null);
  equal(parseLuckyDrawVideo("ftp://example.com/video.mp4"), null);
  equal(parseLuckyDrawVideo("https://example.com/has space.mp4"), null);
  equal(parseLuckyDrawVideo("not a link"), null);
  equal(parseLuckyDrawVideo(`https://example.com/${"a".repeat(500)}`), null);
});

test("draw schema validates fee, slots and prizes", () => {
  const valid = luckyDrawInputSchema.safeParse({
    title: "Friday Coin Drop",
    description: "One winner takes the pot.",
    entryFee: 50,
    totalSlots: 20,
    prizes: [{ name: "500 Royal Coins", description: "Credited to wallet", quantity: 1 }],
  });
  equal(valid.success, true);

  const noPrizes = luckyDrawInputSchema.safeParse({
    title: "Friday Coin Drop",
    description: "",
    entryFee: 50,
    totalSlots: 20,
    prizes: [],
  });
  equal(noPrizes.success, false);

  const badSlots = luckyDrawInputSchema.safeParse({
    title: "Friday Coin Drop",
    description: "",
    entryFee: 0,
    totalSlots: 0,
    prizes: [{ name: "500 Royal Coins", description: "", quantity: 1 }],
  });
  equal(badSlots.success, false);

  const badQuantity = luckyDrawInputSchema.safeParse({
    title: "Friday Coin Drop",
    description: "",
    entryFee: 10,
    totalSlots: 5,
    prizes: [{ name: "500 Royal Coins", description: "", quantity: 0 }],
  });
  equal(badQuantity.success, false);

  const freeDraw = luckyDrawInputSchema.safeParse({
    title: "Free Community Draw",
    description: "",
    entryFee: 0,
    totalSlots: 5,
    prizes: [{ name: "Sticker Pack", description: "Physical prize", quantity: 3 }],
  });
  equal(freeDraw.success, true);
});

test("winner list rejects duplicates, unknown prizes and over-allocated prizes", () => {
  const prizes = [
    { id: PRIZE_A, name: "500 Royal Coins", quantity: 1 },
    { id: PRIZE_B, name: "100 Royal Coins", quantity: 2 },
  ];
  const video = "https://youtu.be/dQw4w9WgXcQ";

  equal(resultWinnersError(video, [{ entryId: ENTRY_1, prizeId: PRIZE_A }], prizes), null);

  const duplicate = resultWinnersError(
    video,
    [
      { entryId: ENTRY_1, prizeId: PRIZE_B },
      { entryId: ENTRY_1, prizeId: PRIZE_A },
    ],
    prizes,
  );
  ok(duplicate?.includes("cannot win twice"));

  const tooMany = resultWinnersError(
    video,
    [
      { entryId: ENTRY_1, prizeId: PRIZE_A },
      { entryId: ENTRY_2, prizeId: PRIZE_A },
    ],
    prizes,
  );
  ok(tooMany?.includes("only has 1 available"));

  const missingPrize = resultWinnersError(
    video,
    [{ entryId: ENTRY_1, prizeId: "00000000-0000-4000-8000-000000000999" }],
    prizes,
  );
  ok(missingPrize?.includes("valid prize"));

  ok(
    resultWinnersError("not-a-url", [{ entryId: ENTRY_1, prizeId: PRIZE_A }], prizes)?.includes(
      "video link",
    ),
  );
  ok(resultWinnersError(video, [], prizes)?.includes("at least one winner"));
});

test("results schema requires a valid video and unique entries", () => {
  const input = {
    drawId: "00000000-0000-4000-8000-000000000301",
    videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    winners: [
      { entryId: ENTRY_1, prizeId: PRIZE_A },
      { entryId: ENTRY_2, prizeId: PRIZE_B },
    ],
  };
  equal(luckyDrawResultsSchema.safeParse(input).success, true);
  equal(
    luckyDrawResultsSchema.safeParse({ ...input, videoUrl: "javascript:alert(1)" }).success,
    false,
  );
  equal(
    luckyDrawResultsSchema.safeParse({
      ...input,
      winners: [
        { entryId: ENTRY_1, prizeId: PRIZE_A },
        { entryId: ENTRY_1, prizeId: PRIZE_B },
      ],
    }).success,
    false,
  );
});

test("join rules cover open, joined, full, closed, completed and coin balance", () => {
  const base = {
    status: "open" as const,
    filledSlots: 3,
    totalSlots: 10,
    joined: false,
    entryFee: 50,
    coinBalance: 100,
  };
  equal(canJoinLuckyDraw(base).ok, true);
  equal(canJoinLuckyDraw({ ...base, entryFee: 0, coinBalance: 0 }).ok, true);

  equal(canJoinLuckyDraw({ ...base, joined: true }).ok, false);
  equal(canJoinLuckyDraw({ ...base, filledSlots: 10 }).ok, false);
  equal(canJoinLuckyDraw({ ...base, status: "closed" }).ok, false);
  equal(canJoinLuckyDraw({ ...base, status: "completed" }).ok, false);
  const poor = canJoinLuckyDraw({ ...base, coinBalance: 20 });
  ok(!poor.ok && poor.reason.includes("Not enough"));

  equal(slotsRemaining(12, 10), 0);
  equal(slotsRemaining(3, 10), 7);
  equal(luckyDrawStatusLabel("open"), "Open");
  equal(luckyDrawStatusLabel("closed"), "Entries closed");
  equal(luckyDrawStatusLabel("completed"), "Results out");
});
