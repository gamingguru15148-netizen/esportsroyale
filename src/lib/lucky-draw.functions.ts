import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAppSession as requireSupabaseAuth } from "./session.functions";
import type {
  LuckyDrawPlayerView,
  LuckyDrawPrize,
  LuckyDrawResultWinner,
  LuckyDrawStatus,
} from "./lucky-draw";

type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

async function allow(admin: Admin, userId: string, action: string, max: number, minutes: number) {
  const { data, error } = await admin.rpc("hit_rate_limit", {
    _user_id: userId,
    _action: action,
    _max: max,
    _window_minutes: minutes,
  });
  return !error && data === true;
}

type JoinResult = {
  ok?: boolean;
  error?: string;
  coins?: number;
  fee?: number;
};

export const getLuckyDraws = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: draws, error } = await supabaseAdmin
      .from("lucky_draws")
      .select(
        "id,title,description,entry_fee,total_slots,status,result_video_url,results_published_at,created_at",
      )
      .order("created_at", { ascending: false });
    if (error) throw new Error("Could not load lucky draws. Please try again.");
    if (!draws || draws.length === 0) return [] as LuckyDrawPlayerView[];

    const drawIds = draws.map((draw) => draw.id);
    const [prizesResult, entriesResult, winnersResult] = await Promise.all([
      supabaseAdmin
        .from("lucky_draw_prizes")
        .select("id,draw_id,name,description,quantity,position")
        .in("draw_id", drawIds)
        .order("position", { ascending: true }),
      supabaseAdmin
        .from("lucky_draw_entries")
        .select("draw_id,user_id,joined_at")
        .in("draw_id", drawIds),
      supabaseAdmin
        .from("lucky_draw_winners")
        .select("draw_id,user_id,prize_name,rank")
        .in("draw_id", drawIds)
        .order("rank", { ascending: true }),
    ]);
    if (prizesResult.error || entriesResult.error || winnersResult.error) {
      throw new Error("Could not load lucky draws. Please try again.");
    }

    const winnerRows = winnersResult.data ?? [];
    const winnerUserIds = [...new Set(winnerRows.map((winner) => winner.user_id))];
    const profilesResult =
      winnerUserIds.length > 0
        ? await supabaseAdmin
            .from("profiles")
            .select("id,username,game_name")
            .in("id", winnerUserIds)
        : { data: [], error: null };
    if (profilesResult.error) throw new Error("Could not load lucky draws. Please try again.");
    const profiles = new Map(
      (profilesResult.data ?? []).map((profile) => [
        profile.id,
        { username: profile.username, gameName: profile.game_name },
      ]),
    );

    const prizesByDraw = new Map<string, LuckyDrawPrize[]>();
    for (const prize of prizesResult.data ?? []) {
      const list = prizesByDraw.get(prize.draw_id) ?? [];
      list.push({
        id: prize.id,
        name: prize.name,
        description: prize.description,
        quantity: prize.quantity,
        position: prize.position,
      });
      prizesByDraw.set(prize.draw_id, list);
    }

    const entriesByDraw = new Map<string, { filled: number; myJoinedAt: string | null }>();
    for (const entry of entriesResult.data ?? []) {
      const current = entriesByDraw.get(entry.draw_id) ?? { filled: 0, myJoinedAt: null };
      current.filled += 1;
      if (entry.user_id === context.userId) current.myJoinedAt = entry.joined_at;
      entriesByDraw.set(entry.draw_id, current);
    }

    const winnersByDraw = new Map<string, LuckyDrawResultWinner[]>();
    for (const winner of winnerRows) {
      const profile = profiles.get(winner.user_id);
      const list = winnersByDraw.get(winner.draw_id) ?? [];
      list.push({
        rank: winner.rank,
        userId: winner.user_id,
        username: profile?.username ?? "Player",
        gameName: profile?.gameName ?? null,
        prizeName: winner.prize_name,
      });
      winnersByDraw.set(winner.draw_id, list);
    }

    return draws.map((draw) => {
      const entryInfo = entriesByDraw.get(draw.id);
      return {
        id: draw.id,
        title: draw.title,
        description: draw.description,
        entryFee: draw.entry_fee,
        totalSlots: draw.total_slots,
        filledSlots: entryInfo?.filled ?? 0,
        status: draw.status as LuckyDrawStatus,
        joined: entryInfo?.myJoinedAt != null,
        joinedAt: entryInfo?.myJoinedAt ?? null,
        resultVideoUrl: draw.result_video_url,
        resultsPublishedAt: draw.results_published_at,
        createdAt: draw.created_at,
        prizes: prizesByDraw.get(draw.id) ?? [],
        winners: winnersByDraw.get(draw.id) ?? [],
      } satisfies LuckyDrawPlayerView;
    });
  });

export const joinLuckyDraw = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ drawId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!(await allow(supabaseAdmin, context.userId, "lucky_draw_join", 30, 10))) {
      return { ok: false as const, error: "Too many attempts. Wait a few minutes and try again." };
    }
    const { data: result, error } = await supabaseAdmin.rpc("join_lucky_draw_atomic", {
      _user_id: context.userId,
      _draw_id: data.drawId,
    });
    if (error) {
      return { ok: false as const, error: "Could not join this lucky draw. Please try again." };
    }
    const parsed = (result ?? {}) as JoinResult;
    if (!parsed.ok) {
      return {
        ok: false as const,
        error: parsed.error ?? "Could not join this lucky draw. Please try again.",
      };
    }
    return {
      ok: true as const,
      coins: typeof parsed.coins === "number" ? parsed.coins : null,
      fee: typeof parsed.fee === "number" ? parsed.fee : null,
    };
  });
