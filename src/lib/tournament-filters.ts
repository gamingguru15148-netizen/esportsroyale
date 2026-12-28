export const MATCH_TYPE_FILTERS = [
  { key: "per_kill", label: "Per Kill" },
  { key: "survival", label: "Survival" },
  { key: "custom", label: "Custom" },
] as const;

export type MatchType = (typeof MATCH_TYPE_FILTERS)[number]["key"];
export type MatchTypeSelection = ReadonlySet<MatchType>;

export function normalizeMatchType(value: string | null | undefined): MatchType | null {
  const normalized = value
    ?.trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (!normalized) return null;
  if (normalized === "per_kill" || normalized === "perkill") return "per_kill";
  if (normalized === "survival") return "survival";
  if (normalized === "custom") return "custom";
  return null;
}

export function tournamentMatchesFilters(
  matchType: string | null | undefined,
  selected: MatchTypeSelection,
): boolean {
  if (selected.size === 0) return true;
  const normalized = normalizeMatchType(matchType);
  return normalized !== null && selected.has(normalized);
}

export function toggleMatchTypeFilter(
  selected: MatchTypeSelection,
  key: "all" | MatchType,
): Set<MatchType> {
  if (key === "all") return new Set();
  const next = new Set(selected);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}
