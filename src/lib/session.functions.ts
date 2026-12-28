import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sessionExpired, SESSION_EXPIRED } from "./session-policy";

export const requireAppSession = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ context, next }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("profiles")
      .select("last_login_at,banned")
      .eq("id", context.userId)
      .maybeSingle();
    if (error) throw new Error("Something went wrong. Please try again.");
    if (!data || sessionExpired(data.last_login_at)) throw new Error(SESSION_EXPIRED);
    if (data.banned) throw new Error("Your account is unavailable. Please contact support.");
    return next();
  });

export const checkLoginSession = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("profiles")
      .select("last_login_at,banned")
      .eq("id", context.userId)
      .maybeSingle();
    if (error) return { expired: false, unavailable: false, checked: false };
    return {
      expired: !data || sessionExpired(data.last_login_at),
      unavailable: Boolean(data?.banned),
      checked: true,
    };
  });
