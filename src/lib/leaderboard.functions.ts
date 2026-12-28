import { createServerFn } from "@tanstack/react-start";
import { requireAppSession as requireSupabaseAuth } from "./session.functions";
import {
  APPROVED_REFERRAL_STATUSES,
  buildLeaderboardRankings,
  type LeaderboardPeriod,
  type LeaderboardSection,
  type ReferralRecord,
  type ResultRecord,
} from "./leaderboard-ranking";

export type LeaderboardPlayer = {
  userId: string;
  username: string;
  avatarUrl: string | null;
  ringColor: string | null;
  score: number;
};

export type LeaderboardData = Record<
  LeaderboardSection,
  Record<LeaderboardPeriod, LeaderboardPlayer[]>
>;

const FETCH_PAGE_SIZE = 1000;
const PROFILE_CHUNK_SIZE = 200;

export const getLeaderboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const results: ResultRecord[] = [];
    for (let from = 0; ; from += FETCH_PAGE_SIZE) {
      const { data, error } = await supabaseAdmin
        .from("tournament_entries")
        .select("user_id, kills, booyah, result_saved_at")
        .eq("result_recorded", true)
        .order("id", { ascending: true })
        .range(from, from + FETCH_PAGE_SIZE - 1);
      if (error) throw new Error(`Could not load match results: ${error.message}`);
      for (const row of data ?? []) {
        results.push({
          userId: row.user_id,
          kills: row.kills ?? 0,
          booyah: Boolean(row.booyah),
          savedAt: row.result_saved_at,
        });
      }
      if (!data || data.length < FETCH_PAGE_SIZE) break;
    }

    const referrals: ReferralRecord[] = [];
    for (let from = 0; ; from += FETCH_PAGE_SIZE) {
      const { data, error } = await supabaseAdmin
        .from("referrals")
        .select("referrer_id, status, rewarded_at, created_at")
        .in("status", [...APPROVED_REFERRAL_STATUSES])
        .order("id", { ascending: true })
        .range(from, from + FETCH_PAGE_SIZE - 1);
      if (error) throw new Error(`Could not load referrals: ${error.message}`);
      for (const row of data ?? []) {
        referrals.push({
          referrerId: row.referrer_id,
          status: row.status,
          rewardedAt: row.rewarded_at,
          createdAt: row.created_at,
        });
      }
      if (!data || data.length < FETCH_PAGE_SIZE) break;
    }

    const rankings = buildLeaderboardRankings({ results, referrals });

    const userIds = [
      ...new Set(
        Object.values(rankings).flatMap((periods) =>
          Object.values(periods).flatMap((rows) => rows.map((row) => row.userId)),
        ),
      ),
    ];
    const profiles = new Map<
      string,
      { username: string; avatarUrl: string | null; ringColor: string | null }
    >();
    for (let i = 0; i < userIds.length; i += PROFILE_CHUNK_SIZE) {
      const { data, error } = await supabaseAdmin
        .from("profiles")
        .select("id, username, avatar_url, profile_ring_color")
        .in("id", userIds.slice(i, i + PROFILE_CHUNK_SIZE));
      if (error) throw new Error(`Could not load player profiles: ${error.message}`);
      for (const profile of data ?? []) {
        profiles.set(profile.id, {
          username: profile.username ?? "Player",
          avatarUrl: profile.avatar_url ?? null,
          ringColor: profile.profile_ring_color ?? null,
        });
      }
    }

    const sections: LeaderboardSection[] = ["kills", "booyah", "refers"];
    const periods: LeaderboardPeriod[] = ["weekly", "allTime"];
    const data = {} as LeaderboardData;
    for (const section of sections) {
      data[section] = {} as Record<LeaderboardPeriod, LeaderboardPlayer[]>;
      for (const period of periods) {
        data[section][period] = rankings[section][period].map((row) => ({
          userId: row.userId,
          username: profiles.get(row.userId)?.username ?? "Player",
          avatarUrl: profiles.get(row.userId)?.avatarUrl ?? null,
          ringColor: profiles.get(row.userId)?.ringColor ?? null,
          score: row.score,
        }));
      }
    }
    return data;
  });
