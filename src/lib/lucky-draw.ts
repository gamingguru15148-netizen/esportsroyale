import { z } from "zod";

export const LUCKY_DRAW_STATUSES = ["open", "closed", "completed"] as const;
export type LuckyDrawStatus = (typeof LUCKY_DRAW_STATUSES)[number];

export const LUCKY_DRAW_MAX_PRIZES = 20;
export const LUCKY_DRAW_MAX_SLOTS = 100000;
export const LUCKY_DRAW_MAX_FEE = 100000;

export type LuckyDrawPrizeInput = {
  name: string;
  description: string;
  quantity: number;
};

export type LuckyDrawPrize = LuckyDrawPrizeInput & { id: string; position: number };

export type LuckyDrawInput = {
  id?: string | null;
  title: string;
  description: string;
  entryFee: number;
  totalSlots: number;
  prizes: LuckyDrawPrizeInput[];
};

export type LuckyDrawWinnerPick = {
  entryId: string;
  prizeId: string;
};

export type LuckyDrawResultWinner = {
  rank: number;
  userId: string;
  username: string;
  gameName: string | null;
  prizeName: string;
};

export type LuckyDrawEntryView = {
  id: string;
  userId: string;
  username: string;
  gameName: string | null;
  gameUid: string | null;
  entryFee: number;
  joinedAt: string;
};

export type LuckyDrawPlayerView = {
  id: string;
  title: string;
  description: string;
  entryFee: number;
  totalSlots: number;
  filledSlots: number;
  status: LuckyDrawStatus;
  joined: boolean;
  joinedAt: string | null;
  resultVideoUrl: string | null;
  resultsPublishedAt: string | null;
  createdAt: string;
  prizes: LuckyDrawPrize[];
  winners: LuckyDrawResultWinner[];
};

export type LuckyDrawAdminView = {
  id: string;
  title: string;
  description: string;
  entryFee: number;
  totalSlots: number;
  filledSlots: number;
  status: LuckyDrawStatus;
  resultVideoUrl: string | null;
  resultsPublishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  prizes: LuckyDrawPrize[];
  entries: LuckyDrawEntryView[];
  winners: {
    rank: number;
    entryId: string;
    userId: string;
    username: string;
    gameName: string | null;
    prizeId: string | null;
    prizeName: string;
  }[];
};

export type LuckyDrawVideoInfo =
  | { kind: "youtube"; embedUrl: string; watchUrl: string }
  | { kind: "video"; src: string; watchUrl: string }
  | { kind: "link"; watchUrl: string };

export const luckyDrawPrizeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Prize name must be at least 2 characters.")
    .max(100, "Prize name must be 100 characters or fewer."),
  description: z
    .string()
    .trim()
    .max(200, "Prize description must be 200 characters or fewer.")
    .default(""),
  quantity: z
    .number({ invalid_type_error: "Enter how many of this prize are available." })
    .int("Quantity must be a whole number.")
    .min(1, "Quantity must be at least 1.")
    .max(1000, "Quantity cannot exceed 1000."),
});

export const luckyDrawInputSchema = z.object({
  id: z.string().uuid().nullable().optional(),
  title: z
    .string()
    .trim()
    .min(3, "Title must be at least 3 characters.")
    .max(100, "Title must be 100 characters or fewer."),
  description: z
    .string()
    .trim()
    .max(500, "Description must be 500 characters or fewer.")
    .default(""),
  entryFee: z
    .number({ invalid_type_error: "Enter an entry fee." })
    .int("Entry fee must be a whole number.")
    .min(0, "Entry fee cannot be negative.")
    .max(LUCKY_DRAW_MAX_FEE, `Entry fee cannot exceed ${LUCKY_DRAW_MAX_FEE} Royal Coins.`),
  totalSlots: z
    .number({ invalid_type_error: "Enter the total slots." })
    .int("Slots must be a whole number.")
    .min(1, "There must be at least 1 slot.")
    .max(LUCKY_DRAW_MAX_SLOTS, `Slots cannot exceed ${LUCKY_DRAW_MAX_SLOTS}.`),
  prizes: z
    .array(luckyDrawPrizeSchema)
    .min(1, "Add at least one prize.")
    .max(LUCKY_DRAW_MAX_PRIZES, `Add no more than ${LUCKY_DRAW_MAX_PRIZES} prizes.`),
});

export const luckyDrawWinnerPickSchema = z.object({
  entryId: z.string().uuid("Choose a player."),
  prizeId: z.string().uuid("Choose a prize."),
});

export const luckyDrawResultsSchema = z
  .object({
    drawId: z.string().uuid(),
    videoUrl: z
      .string()
      .trim()
      .min(1, "Paste the result video link.")
      .max(500, "Video link must be 500 characters or fewer.")
      .refine((value) => parseLuckyDrawVideo(value) !== null, {
        message: "Enter a valid video link starting with https://.",
      }),
    winners: z
      .array(luckyDrawWinnerPickSchema)
      .min(1, "Add at least one winner.")
      .max(500, "A lucky draw can have at most 500 winners."),
  })
  .superRefine((value, ctx) => {
    const seenEntries = new Set<string>();
    value.winners.forEach((winner, index) => {
      if (seenEntries.has(winner.entryId)) {
        ctx.addIssue({
          code: "custom",
          path: ["winners", index, "entryId"],
          message: "This player is already in the winner list.",
        });
      }
      seenEntries.add(winner.entryId);
    });
  });

export function parseLuckyDrawVideo(raw: string | null | undefined): LuckyDrawVideoInfo | null {
  const value = (raw ?? "").trim();
  if (!value || value.length > 500 || /\s/.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!url.hostname || !url.hostname.includes(".")) return null;

  const watchUrl = url.toString();
  const host = url.hostname.replace(/^www\./i, "").toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);
  let youtubeId: string | null = null;

  if (host === "youtu.be") {
    youtubeId = segments[0] ?? null;
  } else if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
    if (segments[0] === "watch") youtubeId = url.searchParams.get("v");
    else if (segments[0] === "shorts" || segments[0] === "embed" || segments[0] === "live") {
      youtubeId = segments[1] ?? null;
    }
  }
  if (youtubeId && /^[A-Za-z0-9_-]{6,20}$/.test(youtubeId)) {
    return {
      kind: "youtube",
      embedUrl: `https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0`,
      watchUrl,
    };
  }

  if (/\.(mp4|webm|ogv|mov|m4v)$/i.test(url.pathname)) {
    return { kind: "video", src: watchUrl, watchUrl };
  }
  return { kind: "link", watchUrl };
}

export function resultWinnersError(
  videoUrl: string,
  winners: LuckyDrawWinnerPick[],
  prizes: Pick<LuckyDrawPrize, "id" | "name" | "quantity">[],
): string | null {
  if (!parseLuckyDrawVideo(videoUrl)) return "Enter a valid video link starting with https://.";
  if (winners.length === 0) return "Add at least one winner.";
  const seenEntries = new Set<string>();
  const prizeCounts = new Map<string, number>();
  for (const winner of winners) {
    if (seenEntries.has(winner.entryId)) return "The same player cannot win twice.";
    seenEntries.add(winner.entryId);
    const prize = prizes.find((item) => item.id === winner.prizeId);
    if (!prize) return "Choose a valid prize for every winner.";
    const used = (prizeCounts.get(prize.id) ?? 0) + 1;
    if (used > prize.quantity) {
      return `Prize "${prize.name}" only has ${prize.quantity} available.`;
    }
    prizeCounts.set(prize.id, used);
  }
  return null;
}

export function luckyDrawStatusLabel(status: LuckyDrawStatus): string {
  if (status === "open") return "Open";
  if (status === "closed") return "Entries closed";
  return "Results out";
}

export function luckyDrawStatusDescription(status: LuckyDrawStatus): string {
  if (status === "open") return "Players can join with Royal Coins.";
  if (status === "closed") return "Entries are locked. Publish the video and winner list next.";
  return "Winners and the result video are visible to players.";
}

export function slotsRemaining(filled: number, total: number): number {
  return Math.max(0, total - Math.max(0, filled));
}

export function canJoinLuckyDraw(input: {
  status: LuckyDrawStatus;
  filledSlots: number;
  totalSlots: number;
  joined: boolean;
  entryFee: number;
  coinBalance: number | null | undefined;
}): { ok: true } | { ok: false; reason: string } {
  if (input.status === "completed") return { ok: false, reason: "Results already announced." };
  if (input.status === "closed") return { ok: false, reason: "Entries are closed." };
  if (input.joined) return { ok: false, reason: "You're already in." };
  if (slotsRemaining(input.filledSlots, input.totalSlots) <= 0) {
    return { ok: false, reason: "All slots are full." };
  }
  if (input.entryFee > 0 && (input.coinBalance ?? 0) < input.entryFee) {
    return { ok: false, reason: "Not enough Royal Coins." };
  }
  return { ok: true };
}

export function luckyDrawIssueMap(error: z.ZodError): Record<string, string> {
  const issues: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (key && !issues[key]) issues[key] = issue.message;
  }
  return issues;
}
