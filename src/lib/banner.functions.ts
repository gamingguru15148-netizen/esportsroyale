import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAppSession as requireSupabaseAuth } from "./session.functions";
import { assertAdmin, auditAdmin } from "@/lib/admin-guard";
import { BANNER_BUCKET, bannerInputSchema, bannerStoragePathFromUrl } from "@/lib/banners";

export const saveBanner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => bannerInputSchema.parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const payload = {
      image_url: data.image_url,
      title: data.title,
      cta_text: data.cta_text,
      cta_link: data.cta_link,
      display_order: data.display_order,
      is_active: data.is_active,
      start_date: data.start_date ?? null,
      end_date: data.end_date ?? null,
    };
    const result = data.id
      ? await supabaseAdmin.from("banners").update(payload).eq("id", data.id).select("id").single()
      : await supabaseAdmin.from("banners").insert(payload).select("id").single();
    if (result.error || !result.data) {
      return {
        ok: false as const,
        error: "Could not save this banner. Check the dates and try again.",
      };
    }
    await auditAdmin(
      context.userId,
      data.id ? "banner_updated" : "banner_created",
      "banner",
      result.data.id,
      { title: data.title, is_active: data.is_active, display_order: data.display_order },
    );
    return { ok: true as const, id: result.data.id };
  });

export const deleteBanner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing } = await supabaseAdmin
      .from("banners")
      .select("image_url,title")
      .eq("id", data.id)
      .maybeSingle();
    const { error } = await supabaseAdmin.from("banners").delete().eq("id", data.id);
    if (error)
      return { ok: false as const, error: "Could not delete this banner. Please try again." };

    const storagePath = existing?.image_url ? bannerStoragePathFromUrl(existing.image_url) : null;
    if (storagePath) {
      await supabaseAdmin.storage.from(BANNER_BUCKET).remove([storagePath]);
    }
    await auditAdmin(context.userId, "banner_deleted", "banner", data.id, {
      title: existing?.title ?? null,
    });
    return { ok: true as const };
  });

export const reorderBanners = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ ids: z.array(z.string().uuid()).min(1).max(200) }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const results = await Promise.all(
      data.ids.map((id, index) =>
        supabaseAdmin.from("banners").update({ display_order: index }).eq("id", id),
      ),
    );
    if (results.some((result) => result.error)) {
      return { ok: false as const, error: "Could not reorder banners. Please try again." };
    }
    await auditAdmin(context.userId, "banners_reordered", "banner", null, { ids: data.ids });
    return { ok: true as const };
  });
