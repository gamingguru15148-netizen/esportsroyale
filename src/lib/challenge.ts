export const MIN_ENTRY_FEE = 5;
export const MAX_ENTRY_FEE = 100_000;

export type ChallengeMode = "cs" | "lw";
export type ChallengeFormat = "1v1" | "2v2";

export type FormatRules = {
  playersPerSide: number;
  requiredPlayers: number;
  requiredWinners: number;
};

export function formatRules(format: ChallengeFormat): FormatRules {
  const playersPerSide = Number.parseInt(format.split("v")[0] ?? "", 10);
  const side = Number.isFinite(playersPerSide) && playersPerSide > 0 ? playersPerSide : 1;
  return { playersPerSide: side, requiredPlayers: side * 2, requiredWinners: side };
}

export type ChallengeDraft = {
  mode: ChallengeMode | null;
  format: ChallengeFormat | null;
  headshotOnly: boolean | null;
  entryFee: number | null;
};

export const EMPTY_CHALLENGE_DRAFT: ChallengeDraft = {
  mode: null,
  format: null,
  headshotOnly: null,
  entryFee: null,
};

export const MODE_OPTIONS: ReadonlyArray<{
  value: ChallengeMode;
  label: string;
  name: string;
  hint: string;
}> = [
  { value: "cs", label: "CS", name: "Clash Squad", hint: "4v4 economy rounds on Bermuda" },
  { value: "lw", label: "LW", name: "Lone Wolf", hint: "Duel in a 1v1 or 2v2 arena" },
];

export const FORMAT_OPTIONS: ReadonlyArray<{
  value: ChallengeFormat;
  label: string;
  hint: string;
}> = [
  { value: "1v1", label: "1v1", hint: "One player per side" },
  { value: "2v2", label: "2v2", hint: "Two players per side" },
];

export const HEADSHOT_OPTIONS: ReadonlyArray<{
  value: boolean;
  label: string;
  hint: string;
}> = [
  { value: true, label: "Yes", hint: "Headshots only count as eliminations" },
  { value: false, label: "No", hint: "Any elimination counts" },
];

export function modeName(mode: ChallengeMode): string {
  return MODE_OPTIONS.find((option) => option.value === mode)?.name ?? mode;
}

export function formatName(format: ChallengeFormat): string {
  return format;
}

export function headshotName(headshotOnly: boolean): string {
  return headshotOnly ? "Headshots only" : "Any elimination";
}

export function sanitizeEntryFeeInput(value: string): string {
  return value.replace(/\D+/g, "").slice(0, 6);
}

export type EntryFeeValidation = { ok: true; value: number } | { ok: false; error: string };

export function validateEntryFee(raw: string): EntryFeeValidation {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: "Enter an entry fee in Royal Coins." };
  if (!/^\d+$/.test(trimmed)) return { ok: false, error: "Use whole numbers only." };
  const value = Number(trimmed);
  if (value < MIN_ENTRY_FEE) {
    return { ok: false, error: `Minimum entry fee is ${MIN_ENTRY_FEE} Royal Coins.` };
  }
  if (value > MAX_ENTRY_FEE) {
    return {
      ok: false,
      error: `Maximum entry fee is ${MAX_ENTRY_FEE.toLocaleString("en-IN")} Royal Coins.`,
    };
  }
  return { ok: true, value };
}

export const CHALLENGE_COMMISSION_PERCENT = 10;

const PLAYERS_PER_FORMAT: Record<ChallengeFormat, number> = {
  "1v1": 2,
  "2v2": 4,
};

export function challengePlayerCount(format: ChallengeFormat): number {
  return PLAYERS_PER_FORMAT[format];
}

export type ChallengeBreakdown = {
  playerCount: number;
  totalEntryFees: number;
  commission: number;
  prize: number;
};

export function calculateChallengeBreakdown(
  entryFee: number,
  format: ChallengeFormat,
): ChallengeBreakdown {
  const playerCount = challengePlayerCount(format);
  const totalEntryFees = entryFee * playerCount;
  const prize = Math.floor((totalEntryFees * (100 - CHALLENGE_COMMISSION_PERCENT)) / 100);
  return {
    playerCount,
    totalEntryFees,
    commission: totalEntryFees - prize,
    prize,
  };
}

export function calculateChallengePrize(entryFee: number, format: ChallengeFormat): number {
  return calculateChallengeBreakdown(entryFee, format).prize;
}

export function newIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function formatCoins(value: number): string {
  return value.toLocaleString("en-IN");
}

export type ChallengeRow = {
  id: string;
  creator_id: string;
  mode: ChallengeMode;
  format: ChallengeFormat;
  headshot_only: boolean;
  entry_fee: number;
  prize: number;
  status: "open" | "accepted" | "completed" | "cancelled";
  created_at: string;
};
