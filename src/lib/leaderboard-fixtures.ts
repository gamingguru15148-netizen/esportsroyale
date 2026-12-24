// Sample data for the dev-only leaderboard preview route. Never used in production.
import type { LeaderboardData } from "@/lib/leaderboard.functions";

const PREVIEW_NAMES = [
  "ShadowStriker",
  "RiyaOP",
  "KabirClutch",
  "GhostRider07",
  "NovaQueen",
  "ArjunAce",
  "BlazeFury",
  "MeeraSniper",
  "VortexKing",
  "TaraLoot",
  "RoguePanda",
  "ZayaanX",
  "NightHawk",
  "IshaanPro",
  "CrimsonFox",
  "AnayaGG",
];

function makePreviewRows(base: number, step: number, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    userId: `preview-${i}`,
    username: `${PREVIEW_NAMES[i % PREVIEW_NAMES.length]}${i >= PREVIEW_NAMES.length ? i : ""}`,
    avatarUrl: null,
    score: Math.max(1, base - i * step - (i % 4)),
  }));
}

export const LEADERBOARD_PREVIEW_DATA: LeaderboardData = {
  kills: { weekly: makePreviewRows(41, 1, 73), allTime: makePreviewRows(486, 6, 73) },
  booyah: { weekly: makePreviewRows(9, 1, 38), allTime: makePreviewRows(64, 1, 73) },
  refers: { weekly: makePreviewRows(6, 1, 12), allTime: makePreviewRows(27, 1, 45) },
};
