export type TournamentCardState = "join" | "joined" | "registration_closed" | "live" | "finished";

export type SurvivalPayout = { rank: number; prize: number };

export type TeamMode = "solo" | "duo" | "squad";

export interface TournamentTimingInput {
  status: string | null | undefined;
  start_time: string;
  registration_closes_at?: string | null;
}

const FINISHED_STATUSES = new Set(["completed", "cancelled", "finished"]);

function parseTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

export function getTournamentState(
  tournament: TournamentTimingInput,
  options: { joined: boolean; slotsFull?: boolean; now?: number },
): TournamentCardState {
  const now = options.now ?? Date.now();
  const status = (tournament.status ?? "").toLowerCase();
  if (FINISHED_STATUSES.has(status)) return "finished";
  if (status === "live") return "live";
  const startAt = parseTime(tournament.start_time);
  if (startAt !== null && now >= startAt) return "live";
  if (options.joined) return "joined";
  const closesAt = parseTime(tournament.registration_closes_at) ?? startAt;
  if (closesAt !== null && now >= closesAt) return "registration_closed";
  if (options.slotsFull) return "registration_closed";
  return "join";
}

export function isJoinAllowed(state: TournamentCardState): boolean {
  return state === "join";
}

export function msUntilStart(startTime: string, now = Date.now()): number {
  const startAt = parseTime(startTime);
  if (startAt === null) return 0;
  return Math.max(0, startAt - now);
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
  if (hours > 0) return `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
  if (minutes > 0) return `${pad(minutes)}m ${pad(seconds)}s`;
  return `${pad(seconds)}s`;
}

export function availableSlots(totalSlots: number | null | undefined, takenSlots: number): number {
  const total = Number.isFinite(totalSlots) ? Math.max(0, Number(totalSlots)) : 0;
  return Math.max(0, total - Math.max(0, takenSlots));
}

export function normalizeSurvivalPayouts(value: unknown): SurvivalPayout[] {
  const raw = typeof value === "string" ? safeParse(value) : value;
  if (!Array.isArray(raw)) return [];
  const byRank = new Map<number, number>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rank = Number((item as { rank?: unknown }).rank);
    const prize = Number((item as { prize?: unknown }).prize);
    if (!Number.isInteger(rank) || rank < 1) continue;
    if (!Number.isFinite(prize) || prize < 0) continue;
    byRank.set(rank, Math.round(prize));
  }
  return [...byRank.entries()]
    .sort(([a], [b]) => a - b)
    .map(([rank, prize]) => ({ rank, prize }));
}

function safeParse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function teamModeLabel(teamMode: string | null | undefined, legacyMode?: string | null): string {
  const normalized = (teamMode ?? "").toLowerCase();
  if (normalized === "solo" || normalized === "duo" || normalized === "squad") {
    return normalized.charAt(0).toUpperCase() + normalized.slice(1);
  }
  switch ((legacyMode ?? "").toUpperCase()) {
    case "LW":
      return "Solo";
    case "CS":
      return "Squad";
    default:
      return "Squad";
  }
}

const MATCH_TYPE_LABELS: Record<string, string> = {
  per_kill: "Per Kill",
  survival: "Survival",
  custom: "Custom",
};

export function matchTypeLabel(matchType: string | null | undefined): string {
  const normalized = (matchType ?? "").toLowerCase().replace(/[\s-]+/g, "_");
  return MATCH_TYPE_LABELS[normalized] ?? "Per Kill";
}
