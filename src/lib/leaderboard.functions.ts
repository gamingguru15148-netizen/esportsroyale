import { createServerFn } from "@tanstack/react-start";
import { requireAppSession as requireSupabaseAuth } from "./session.functions";

export type LeaderRow = {
  userId: string;
  username: string;
  avatarUrl: string | null;
  value: number;
  reward: number;
};

export const getLeaderboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [{ data: entries }, { data: referrals }, { data: profiles }, { data: rewards }] =
      await Promise.all([
        supabaseAdmin.from("tournament_entries").select("user_id, coins_won, kills"),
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

    const playerTotals = new Map<string, number>();
    for (const e of entries ?? []) {
      playerTotals.set(e.user_id, (playerTotals.get(e.user_id) ?? 0) + (e.coins_won ?? 0));
    }
    const referrerTotals = new Map<string, number>();
    for (const r of referrals ?? []) {
      if (r.status !== "rewarded") continue;
      referrerTotals.set(r.referrer_id, (referrerTotals.get(r.referrer_id) ?? 0) + 1);
    }

    const build = (map: Map<string, number>, board: string): LeaderRow[] =>
      [...map.entries()]
        .filter(([, value]) => value > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20)
        .map(([userId, value], index) => ({
          userId,
          username: nameOf.get(userId)?.username ?? "Player",
          avatarUrl: nameOf.get(userId)?.avatarUrl ?? null,
          value,
          reward: rewardOf(board, index + 1),
        }));


    return {
      players: build(playerTotals, "players"),
      referrers: build(referrerTotals, "referrers"),
    };
  });
