import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertAdmin } from "./admin-guard";
import { requireAppSession as requireSupabaseAuth } from "./session.functions";
import {
  luckyDrawInputSchema,
  luckyDrawResultsSchema,
  type LuckyDrawAdminView,
  type LuckyDrawPrize,
  type LuckyDrawStatus,
} from "./lucky-draw";

type RpcResult = {
  ok?: boolean;
  error?: string;
  id?: string;
  winners?: number;
  status?: string;
};

function failedAction(error: unknown, fallback: string) {
  console.error("[lucky-draw-admin]", error);
  return { ok: false as const, error: fallback };
}

export const getAdminLuckyDraws = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: draws, error } = await supabaseAdmin
      .from("lucky_draws")
      .select(
        "id,title,description,entry_fee,total_slots,status,result_video_url,results_published_at,created_at,updated_at",
      )
      .order("created_at", { ascending: false });
    if (error) throw new Error("Could not load lucky draws. Please try again.");
    if (!draws || draws.length === 0) return [] as LuckyDrawAdminView[];

    const drawIds = draws.map((draw) => draw.id);
    const [prizesResult, entriesResult, winnersResult] = await Promise.all([
      supabaseAdmin
        .from("lucky_draw_prizes")
        .select("id,draw_id,name,description,quantity,position")
        .in("draw_id", drawIds)
        .order("position", { ascending: true }),
      supabaseAdmin
        .from("lucky_draw_entries")
        .select("id,draw_id,user_id,entry_fee,joined_at")
        .in("draw_id", drawIds)
        .order("joined_at", { ascending: true }),
      supabaseAdmin
        .from("lucky_draw_winners")
        .select("draw_id,entry_id,user_id,prize_id,prize_name,rank")
        .in("draw_id", drawIds)
        .order("rank", { ascending: true }),
    ]);
    if (prizesResult.error || entriesResult.error || winnersResult.error) {
      throw new Error("Could not load lucky draws. Please try again.");
    }

    const entryRows = entriesResult.data ?? [];
    const winnerRows = winnersResult.data ?? [];
    const profileIds = [
      ...new Set([
        ...entryRows.map((entry) => entry.user_id),
        ...winnerRows.map((winner) => winner.user_id),
      ]),
    ];
    const profilesResult =
      profileIds.length > 0
        ? await supabaseAdmin
            .from("profiles")
            .select("id,username,game_name,game_uid")
            .in("id", profileIds)
        : { data: [], error: null };
    if (profilesResult.error) throw new Error("Could not load lucky draws. Please try again.");
    const profiles = new Map(
      (profilesResult.data ?? []).map((profile) => [
        profile.id,
        {
          username: profile.username,
          gameName: profile.game_name,
          gameUid: profile.game_uid,
        },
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

    return draws.map((draw) => {
      const entries = entryRows
        .filter((entry) => entry.draw_id === draw.id)
        .map((entry) => {
          const profile = profiles.get(entry.user_id);
          return {
            id: entry.id,
            userId: entry.user_id,
            username: profile?.username ?? "Player",
            gameName: profile?.gameName ?? null,
            gameUid: profile?.gameUid ?? null,
            entryFee: entry.entry_fee,
            joinedAt: entry.joined_at,
          };
        });
      const winners = winnerRows
        .filter((winner) => winner.draw_id === draw.id)
        .map((winner) => {
          const profile = profiles.get(winner.user_id);
          return {
            rank: winner.rank,
            entryId: winner.entry_id,
            userId: winner.user_id,
            username: profile?.username ?? "Player",
            gameName: profile?.gameName ?? null,
            prizeId: winner.prize_id,
            prizeName: winner.prize_name,
          };
        });
      return {
        id: draw.id,
        title: draw.title,
        description: draw.description,
        entryFee: draw.entry_fee,
        totalSlots: draw.total_slots,
        filledSlots: entries.length,
        status: draw.status as LuckyDrawStatus,
        resultVideoUrl: draw.result_video_url,
        resultsPublishedAt: draw.results_published_at,
        createdAt: draw.created_at,
        updatedAt: draw.updated_at,
        prizes: prizesByDraw.get(draw.id) ?? [],
        entries,
        winners,
      } satisfies LuckyDrawAdminView;
    });
  });

export const saveLuckyDraw = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => luckyDrawInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await supabaseAdmin.rpc("save_lucky_draw_atomic", {
      _admin_id: context.userId,
      _draw_id: data.id ?? null,
      _title: data.title,
      _description: data.description,
      _entry_fee: data.entryFee,
      _total_slots: data.totalSlots,
      _prizes: data.prizes,
    });
    if (error) {
      return failedAction(error, "Could not save the lucky draw. Please try again.");
    }
    const result = (raw ?? {}) as RpcResult;
    if (!result.ok) {
      return { ok: false as const, error: result.error ?? "Could not save the lucky draw." };
    }
    return { ok: true as const, id: result.id ?? null };
  });

export const setLuckyDrawStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ drawId: z.string().uuid(), status: z.enum(["open", "closed"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await supabaseAdmin.rpc("set_lucky_draw_status_atomic", {
      _admin_id: context.userId,
      _draw_id: data.drawId,
      _status: data.status,
    });
    if (error) {
      return failedAction(error, "Could not update the lucky draw. Please try again.");
    }
    const result = (raw ?? {}) as RpcResult;
    if (!result.ok) {
      return { ok: false as const, error: result.error ?? "Could not update the lucky draw." };
    }
    return { ok: true as const, status: result.status ?? data.status };
  });

export const deleteLuckyDraw = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ drawId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await supabaseAdmin.rpc("delete_lucky_draw_atomic", {
      _admin_id: context.userId,
      _draw_id: data.drawId,
    });
    if (error) {
      return failedAction(error, "Could not delete the lucky draw. Please try again.");
    }
    const result = (raw ?? {}) as RpcResult;
    if (!result.ok) {
      return { ok: false as const, error: result.error ?? "Could not delete the lucky draw." };
    }
    return { ok: true as const };
  });

export const publishLuckyDrawResults = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => luckyDrawResultsSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await supabaseAdmin.rpc("publish_lucky_draw_results_atomic", {
      _admin_id: context.userId,
      _draw_id: data.drawId,
      _video_url: data.videoUrl,
      _winners: data.winners.map((winner) => ({
        entry_id: winner.entryId,
        prize_id: winner.prizeId,
      })),
    });
    if (error) {
      return failedAction(error, "Could not publish the results. Please try again.");
    }
    const result = (raw ?? {}) as RpcResult;
    if (!result.ok) {
      return { ok: false as const, error: result.error ?? "Could not publish the results." };
    }
    return { ok: true as const, winners: result.winners ?? 0 };
  });
