import { Crosshair, Flame, UserPlus, type LucideIcon } from "lucide-react";
import type { LeaderboardSection } from "@/lib/leaderboard-ranking";

export type LeaderboardSectionConfig = {
  id: LeaderboardSection;
  label: string;
  noun: string;
  unit: string;
  unitSingular: string;
  rule: string;
  emptyAllTime: string;
  icon: LucideIcon;
};

export const LEADERBOARD_SECTIONS: LeaderboardSectionConfig[] = [
  {
    id: "kills",
    label: "Top Kills",
    noun: "kills",
    unit: "kills",
    unitSingular: "kill",
    rule: "Ranked by total kills from admin-entered match results.",
    emptyAllTime:
      "No one has claimed the top spot yet. Be the first to go up — standings appear once an admin settles a match.",
    icon: Crosshair,
  },
  {
    id: "booyah",
    label: "Top Booyah",
    noun: "Booyah wins",
    unit: "booyahs",
    unitSingular: "booyah",
    rule: "Ranked by total Booyah wins from admin-entered match results.",
    emptyAllTime:
      "No one has claimed the top spot yet. Be the first to go up — standings appear once an admin settles a match.",
    icon: Flame,
  },
  {
    id: "refers",
    label: "Top Refers",
    noun: "approved referrals",
    unit: "referrals",
    unitSingular: "referral",
    rule: "Ranked by approved referrals only. Pending and flagged referrals never count.",
    emptyAllTime:
      "No one has claimed the top spot yet. Be the first to go up — approved referrals appear here once an admin approves one.",
    icon: UserPlus,
  },
];
