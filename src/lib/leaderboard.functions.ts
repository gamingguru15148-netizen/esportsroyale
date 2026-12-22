import { createServerFn } from "@tanstack/react-start";
import { requireAppSession as requireSupabaseAuth } from "./session.functions";

export type LeaderRow = {
  userId: string;
  username: string;
  avatarUrl: string | null;
  value: number;
  reward: number;
  totalPoints: number;
  totalWins: number;
  totalKills: number;
  totalBooyahs: number;
};

export const getLeaderboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [{ data: stats }, { data: referrals }, { data: profiles }, { data: rewards }] =
      await Promise.all([
        supabaseAdmin
          .from("player_stats")
          .select("user_id, total_points, total_wins, total_kills, total_booyahs")
          .order("total_points", { ascending: false })
          .order("total_wins", { ascending: false })
          .order("total_kills", { ascending: false })
          .limit(20),
        supabaseAdmin.from("referrals").select("referrer_id, status"),
        supabaseAdmin.from("profiles").select("id, username, avatar_url"),
        supabaseAdmin.from("leaderboard_rewards").select("board, rank, reward_coins"),
      ]);

    const nameOf = new Map(
      (profiles ?? []).map((p) => [
        p.id,
        { username: p.username, avatarUrl: p.avatar_url ?? null },
      ]),
    );
    const rewardOf = (board: string, rank: number) =>
      (rewards ?? []).find((r) => r.board === board && r.rank === rank)?.reward_coins ?? 0;

    const players: LeaderRow[] = (stats ?? [])
      .filter(
        (row) =>
          row.total_points > 0 || row.total_wins > 0 || row.total_kills > 0 || row.total_booyahs > 0,
      )
      .slice(0, 20)
      .map((row, index) => ({
        userId: row.user_id,
        username: nameOf.get(row.user_id)?.username ?? "Player",
        avatarUrl: nameOf.get(row.user_id)?.avatarUrl ?? null,
        value: row.total_points,
        reward: rewardOf("players", index + 1),
        totalPoints: row.total_points,
        totalWins: row.total_wins,
        totalKills: row.total_kills,
        totalBooyahs: row.total_booyahs,
      }));

    const referrerTotals = new Map<string, number>();
    for (const r of referrals ?? []) {
      if (r.status !== "rewarded") continue;
      referrerTotals.set(r.referrer_id, (referrerTotals.get(r.referrer_id) ?? 0) + 1);
    }

    const referrers: LeaderRow[] = [...referrerTotals.entries()]
      .filter(([, value]) => value > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([userId, value], index) => ({
        userId,
        username: nameOf.get(userId)?.username ?? "Player",
        avatarUrl: nameOf.get(userId)?.avatarUrl ?? null,
        value,
        reward: rewardOf("referrers", index + 1),
        totalPoints: 0,
        totalWins: 0,
        totalKills: 0,
        totalBooyahs: 0,
      }));

    return { players, referrers };
  });
