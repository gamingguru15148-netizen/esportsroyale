import type { ChallengeFormat, ChallengeMode } from "@/lib/challenge";

export const CHALLENGE_FILTERS = [
  { key: "all", label: "All" },
  { key: "cs", label: "CS" },
  { key: "lw", label: "LW" },
  { key: "1v1", label: "1v1" },
  { key: "2v2", label: "2v2" },
  { key: "headshot", label: "Only Headshot" },
] as const;

export type ChallengeFilterKey = Exclude<(typeof CHALLENGE_FILTERS)[number]["key"], "all">;
export type ChallengeFilterSelection = ReadonlySet<ChallengeFilterKey>;

export function toggleChallengeFilter(
  selected: ChallengeFilterSelection,
  key: "all" | ChallengeFilterKey,
): Set<ChallengeFilterKey> {
  if (key === "all") return new Set();
  const next = new Set(selected);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

export function challengeMatchesFilters(
  challenge: {
    mode: ChallengeMode;
    format: ChallengeFormat;
    headshot_only: boolean;
  },
  selected: ChallengeFilterSelection,
): boolean {
  if (selected.size === 0) return true;

  const modes = (["cs", "lw"] as const).filter((mode) => selected.has(mode));
  if (modes.length > 0 && !modes.includes(challenge.mode)) return false;

  const formats = (["1v1", "2v2"] as const).filter((format) => selected.has(format));
  if (formats.length > 0 && !formats.includes(challenge.format)) return false;

  if (selected.has("headshot") && !challenge.headshot_only) return false;

  return true;
}
