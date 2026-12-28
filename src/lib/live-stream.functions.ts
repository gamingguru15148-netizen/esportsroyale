import { createServerFn } from "@tanstack/react-start";
import { requireAppSession as requireSupabaseAuth } from "./session.functions";
import { assertAdmin } from "@/lib/admin-guard";
import { liveStreamInputSchema } from "@/lib/live-stream";

export const saveLiveStream = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => liveStreamInputSchema.parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("app_settings")
      .update({ live_stream_active: data.isLive, live_stream_url: data.url })
      .eq("id", 1);
    if (error) {
      if (/column .* does not exist/i.test(error.message)) {
        return {
          ok: false as const,
          error:
            "Live stream storage is not set up on this database yet. Apply the latest migration (20261226120000_live_stream.sql) and reload this page.",
        };
      }
      return {
        ok: false as const,
        error: "Could not save the live stream settings. Please try again.",
      };
    }
    return { ok: true as const };
  });
