import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { passwordSchema } from "@/lib/password";

type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

async function allow(admin: Admin, userId: string, action: string, max: number, minutes: number) {
  const { data, error } = await admin.rpc("hit_rate_limit", {
    _user_id: userId, _action: action, _max: max, _window_minutes: minutes,
  });
  return !error && data === true;
}

function rpcResult(data: unknown): { ok: boolean; error?: string; amount?: number } {
  const r = (data ?? {}) as { ok?: boolean; error?: string; amount?: number };
  return { ok: Boolean(r.ok), ...(r.error ? { error: r.error } : {}), ...(typeof r.amount === "number" ? { amount: r.amount } : {}) };
}


export const saveGameIdentity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        gameUid: z
          .string()
          .trim()
          .regex(/^[0-9]{6,15}$/, "Enter a valid Free Fire UID (numbers only)"),
        gameName: z.string().trim().min(2, "Enter your in-game name").max(40),
        levelConfirmed: z.literal(true, {
          message: "Confirm your account is level 40 or above",
        }),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("game_uid")
      .eq("id", context.userId)
      .maybeSingle();
    if (!profile) return { ok: false as const, error: "Profile not found." };
    if (profile.game_uid)
      return { ok: false as const, error: "Your game details are already saved." };

    const { data: taken } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("game_uid", data.gameUid)
      .maybeSingle();
    if (taken) return { ok: false as const, error: "This UID is already linked to an account." };

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ game_uid: data.gameUid, game_name: data.gameName, level_confirmed: true })
      .eq("id", context.userId);
    if (error) return { ok: false as const, error: "Could not save. Try again." };
    return { ok: true as const };
  });

export const joinTournament = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tournamentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: res, error } = await supabaseAdmin.rpc("join_tournament_atomic", {
      _user_id: context.userId,
      _tournament_id: data.tournamentId,
    });
    if (error) {
      if (error.code === "23505") return { ok: false as const, error: "You already joined this tournament." };
      return { ok: false as const, error: "Could not join. Try again." };
    }
    const r = rpcResult(res);
    return r.ok ? { ok: true as const } : { ok: false as const, error: r.error ?? "Could not join." };
  });

export const submitDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        amount: z.number().int().min(10, "Minimum deposit is 10").max(100000),
        utr: z
          .string()
          .trim()
          .min(6, "Enter a valid UTR number")
          .max(30)
          .regex(/^[a-zA-Z0-9]+$/, "UTR must be letters and numbers only"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!(await allow(supabaseAdmin, context.userId, "deposit", 5, 60)))
      return { ok: false as const, error: "Too many add-money requests. Try again in an hour." };

    const { data: dupe } = await supabaseAdmin
      .from("deposits")
      .select("id")
      .eq("utr", data.utr)
      .maybeSingle();
    if (dupe) return { ok: false as const, error: "That UTR number was already submitted." };

    const { error } = await supabaseAdmin.from("deposits").insert({
      user_id: context.userId,
      amount: data.amount,
      utr: data.utr,
    });
    if (error) return { ok: false as const, error: "Could not submit. Try again." };
    return { ok: true as const };
  });

export const requestWithdraw = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        amount: z.number().int().min(30, "Minimum withdrawal is 30 coins").max(100000),
        upiId: z
          .string()
          .trim()
          .min(5, "Enter a valid UPI ID")
          .max(60)
          .regex(/^[\w.\-]{2,}@[a-zA-Z]{2,}$/, "Enter a valid UPI ID like name@bank"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!(await allow(supabaseAdmin, context.userId, "withdraw", 3, 60)))
      return { ok: false as const, error: "Too many withdrawal requests. Try again in an hour." };
    const { data: res, error } = await supabaseAdmin.rpc("request_withdrawal_atomic", {
      _user_id: context.userId,
      _amount: data.amount,
      _upi: data.upiId,
    });
    if (error) return { ok: false as const, error: "Could not submit. Try again." };
    const r = rpcResult(res);
    return r.ok ? { ok: true as const } : { ok: false as const, error: r.error ?? "Could not submit." };
  });

export const submitTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        taskId: z.string().uuid(),
        proof: z.string().trim().max(500).optional().nullable(),
        proofImagePath: z.string().trim().max(300).optional().nullable(),
      })
      .refine((v) => (v.proof && v.proof.length >= 3) || !!v.proofImagePath, {
        message: "Add a screenshot or written proof",
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: task } = await supabaseAdmin
      .from("tasks")
      .select("id, active")
      .eq("id", data.taskId)
      .maybeSingle();
    if (!task || !task.active) return { ok: false as const, error: "This task is no longer active." };

    if (!(await allow(supabaseAdmin, context.userId, "task_submit", 10, 60)))
      return { ok: false as const, error: "Too many submissions. Try again in an hour." };

    const { error } = await supabaseAdmin.from("task_submissions").insert({
      task_id: data.taskId,
      user_id: context.userId,
      proof: data.proof || null,
      proof_image_path: data.proofImagePath || null,
    });
    if (error) {
      if (error.code === "23505") return { ok: false as const, error: "You already submitted this task." };
      return { ok: false as const, error: "Could not submit. Try again." };
    }
    return { ok: true as const };
  });


export const changePassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        currentPassword: z.string().min(1, "Enter your current password").max(72),
        newPassword: passwordSchema,
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createSupabasePublicClient } = await import("@/lib/supabase-public.server");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("email")
      .eq("id", context.userId)
      .maybeSingle();
    if (!profile?.email) return { ok: false as const, error: "Profile not found." };

    const { count: fails } = await supabaseAdmin
      .from("action_attempts")
      .select("id", { count: "exact", head: true })
      .eq("user_id", context.userId)
      .eq("action", "password_fail")
      .gte("created_at", new Date(Date.now() - 15 * 60 * 1000).toISOString());
    if ((fails ?? 0) >= 5)
      return {
        ok: false as const,
        error: "Too many wrong attempts. Please wait 15 minutes and try again.",
      };

    const check = await createSupabasePublicClient().auth.signInWithPassword({
      email: profile.email,
      password: data.currentPassword,
    });
    if (check.error) {
      await supabaseAdmin.from("action_attempts").insert({ user_id: context.userId, action: "password_fail" });
      return { ok: false as const, error: "Current password is incorrect." };
    }

    const { error } = await supabaseAdmin.auth.admin.updateUserById(context.userId, {
      password: data.newPassword,
    });
    if (error) return { ok: false as const, error: "Could not update password." };
    return { ok: true as const };
  });

export const redeemCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ code: z.string().trim().min(3, "Enter a code").max(40) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (!(await allow(supabaseAdmin, context.userId, "redeem", 10, 60)))
      return { ok: false as const, error: "Too many code attempts. Try again in an hour." };
    const { data: res, error } = await supabaseAdmin.rpc("redeem_code_atomic", {
      _user_id: context.userId,
      _code: data.code,
    });
    if (error) {
      if (error.code === "23505") return { ok: false as const, error: "You already used this code." };
      return { ok: false as const, error: "Could not redeem. Try again." };
    }
    const r = rpcResult(res);
    return r.ok
      ? { ok: true as const, amount: r.amount ?? 0 }
      : { ok: false as const, error: r.error ?? "This code is not valid." };
  });
