import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAppSession as requireSupabaseAuth } from "./session.functions";
import { assertAdmin } from "@/lib/admin-guard";
import { leagueInputSchema } from "@/lib/leagues";
import { BANNER_BUCKET, bannerStoragePathFromUrl } from "@/lib/banners";

const tournamentIdsSchema = z
  .array(z.string().uuid("Tournament id is invalid."))
  .max(100, "A league can include up to 100 tournaments.")
  .refine((ids) => new Set(ids).size === ids.length, "A tournament can only be added once.");

type RpcResult = { ok?: boolean; id?: string; error?: string; banner_image_url?: string | null };

export const saveLeague = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => leagueInputSchema.parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await supabaseAdmin.rpc("save_league_admin", {
      _admin_id: context.userId,
      _league_id: data.id ?? null,
      _name: data.name,
      _season: data.season,
      _banner_image_url: data.banner_image_url,
      _description: data.description,
      _entry_rule: data.entry_rule,
      _prize_pool: data.prize_pool,
      _start_date: data.start_date,
      _end_date: data.end_date,
      _tournament_ids: data.tournament_ids,
    });
    const result = raw as RpcResult | null;
    if (error || !result?.ok || !result.id) {
      return {
        ok: false as const,
        error: result?.error ?? "Could not save this league. Please try again.",
      };
    }
    return { ok: true as const, id: result.id };
  });

export const setLeagueTournaments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ league_id: z.string().uuid(), tournament_ids: tournamentIdsSchema }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await supabaseAdmin.rpc("set_league_tournaments_admin", {
      _admin_id: context.userId,
      _league_id: data.league_id,
      _tournament_ids: data.tournament_ids,
    });
    const result = raw as RpcResult | null;
    if (error || !result?.ok) {
      return {
        ok: false as const,
        error: result?.error ?? "Could not update the league tournaments. Please try again.",
      };
    }
    return { ok: true as const };
  });

export const deleteLeague = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await supabaseAdmin.rpc("delete_league_admin", {
      _admin_id: context.userId,
      _league_id: data.id,
    });
    const result = raw as RpcResult | null;
    if (error || !result?.ok) {
      return {
        ok: false as const,
        error: result?.error ?? "Could not delete this league. Please try again.",
      };
    }
    const storagePath = result.banner_image_url
      ? bannerStoragePathFromUrl(result.banner_image_url)
      : null;
    if (storagePath) {
      await supabaseAdmin.storage.from(BANNER_BUCKET).remove([storagePath]);
    }
    return { ok: true as const };
  });
