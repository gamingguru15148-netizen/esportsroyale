import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAppSession as requireSupabaseAuth } from "./session.functions";
import { assertAdmin } from "@/lib/admin-guard";
import { socialLinkInputSchema } from "@/lib/social-links";

type RpcResult = { ok?: boolean; id?: string; error?: string };

export const saveSocialLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => socialLinkInputSchema.parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await supabaseAdmin.rpc("save_social_link_admin", {
      _admin_id: context.userId,
      _link_id: data.id ?? null,
      _platform: data.platform,
      _label: data.label,
      _subtitle: data.subtitle,
      _url: data.url,
      _display_order: data.display_order,
      _is_active: data.is_active,
    });
    const result = raw as RpcResult | null;
    if (error || !result?.ok || !result.id) {
      return {
        ok: false as const,
        error: result?.error ?? "Could not save this social link. Please try again.",
      };
    }
    return { ok: true as const, id: result.id };
  });

export const deleteSocialLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await supabaseAdmin.rpc("delete_social_link_admin", {
      _admin_id: context.userId,
      _link_id: data.id,
    });
    const result = raw as RpcResult | null;
    if (error || !result?.ok) {
      return {
        ok: false as const,
        error: result?.error ?? "Could not delete this social link. Please try again.",
      };
    }
    return { ok: true as const };
  });

export const setSocialLinkOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        ids: z
          .array(z.string().uuid())
          .max(100, "Too many social links.")
          .refine((ids) => new Set(ids).size === ids.length, "Each link can only be placed once."),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await supabaseAdmin.rpc("set_social_link_order_admin", {
      _admin_id: context.userId,
      _link_ids: data.ids,
    });
    const result = raw as RpcResult | null;
    if (error || !result?.ok) {
      return {
        ok: false as const,
        error: result?.error ?? "Could not update the order. Please try again.",
      };
    }
    return { ok: true as const };
  });
