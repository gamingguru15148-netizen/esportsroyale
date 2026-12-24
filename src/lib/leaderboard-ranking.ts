export const MAX_RANKED_PLAYERS = 100;
export const PODIUM_SIZE = 3;
export const LEADERBOARD_PAGE_SIZE = 25;

// Admin approval writes "rewarded"; newer rows may use "approved". Pending, flagged and blocked never count.
export const APPROVED_REFERRAL_STATUSES = ["approved", "rewarded"] as const;

export type LeaderboardSection = "kills" | "booyah" | "refers";
export type LeaderboardPeriod = "weekly" | "allTime";

export type RankedScore = {
  userId: string;
  score: number;
};

export type LeaderboardRankings = Record<
  LeaderboardSection,
  Record<LeaderboardPeriod, RankedScore[]>
>;

export type ResultRecord = {
  userId: string;
  kills: number;
  booyah: boolean;
  savedAt: string | null;
};

export type ReferralRecord = {
  referrerId: string;
  status: string;
  rewardedAt: string | null;
  createdAt: string;
};

export function startOfUtcWeek(now: Date): Date {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const daysSinceMonday = (start.getUTCDay() + 6) % 7;
  start.setUTCDate(start.getUTCDate() - daysSinceMonday);
  return start;
}

function isAtOrAfter(value: string | null | undefined, boundary: number): boolean {
  if (!value) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && time >= boundary;
}

function add(map: Map<string, number>, userId: string, amount: number) {
  if (amount <= 0) return;
  map.set(userId, (map.get(userId) ?? 0) + amount);
}

function rank(map: Map<string, number>): RankedScore[] {
  return [...map.entries()]
    .filter(([, score]) => score > 0)
    .map(([userId, score]) => ({ userId, score }))
    .sort((a, b) => b.score - a.score || a.userId.localeCompare(b.userId))
    .slice(0, MAX_RANKED_PLAYERS);
}

export function buildLeaderboardRankings(input: {
  results: ResultRecord[];
  referrals: ReferralRecord[];
  now?: Date;
}): LeaderboardRankings {
  const boundary = startOfUtcWeek(input.now ?? new Date()).getTime();
  const approvedStatuses = new Set<string>(APPROVED_REFERRAL_STATUSES);

  const killsAll = new Map<string, number>();
  const killsWeek = new Map<string, number>();
  const booyahAll = new Map<string, number>();
  const booyahWeek = new Map<string, number>();
  const refersAll = new Map<string, number>();
  const refersWeek = new Map<string, number>();

  for (const result of input.results) {
    add(killsAll, result.userId, result.kills);
    add(booyahAll, result.userId, result.booyah ? 1 : 0);
    if (isAtOrAfter(result.savedAt, boundary)) {
      add(killsWeek, result.userId, result.kills);
      add(booyahWeek, result.userId, result.booyah ? 1 : 0);
    }
  }

  for (const referral of input.referrals) {
    if (!approvedStatuses.has(referral.status)) continue;
    add(refersAll, referral.referrerId, 1);
    if (isAtOrAfter(referral.rewardedAt ?? referral.createdAt, boundary)) {
      add(refersWeek, referral.referrerId, 1);
    }
  }

  return {
    kills: { weekly: rank(killsWeek), allTime: rank(killsAll) },
    booyah: { weekly: rank(booyahWeek), allTime: rank(booyahAll) },
    refers: { weekly: rank(refersWeek), allTime: rank(refersAll) },
  };
}
