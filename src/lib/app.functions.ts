import { createServerFn } from "@tanstack/react-start";
import { requireAppSession as requireSupabaseAuth } from "./session.functions";
import { gameIdentitySchema } from "./account-validation";
import { z } from "zod";
import { passwordSchema } from "@/lib/password";
import { resolveTopupOffer, type TopupOffer } from "./topup-offers";
import { DEPOSIT_SCREENSHOT_BUCKET, isValidDepositScreenshotPath } from "./deposit-screenshots";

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

function rpcResult(data: unknown): { ok: boolean; error?: string; amount?: number } {
  const r = (data ?? {}) as { ok?: boolean; error?: string; amount?: number };
  return {
    ok: Boolean(r.ok),
    ...(r.error ? { error: r.error } : {}),
    ...(typeof r.amount === "number" ? { amount: r.amount } : {}),
  };
}

export const saveGameIdentity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => gameIdentitySchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("game_uid")
      .eq("id", context.userId)
      .maybeSingle();
    if (!profile) return { ok: false as const, error: "Profile not found." };

    const { data: taken } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("game_uid", data.gameUid)
      .maybeSingle();
    if (taken && taken.id !== context.userId)
      return { ok: false as const, error: "This UID is already linked to an account." };

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ game_uid: data.gameUid, game_name: data.gameName })
      .eq("id", context.userId);
    if (error)
      return {
        ok: false as const,
        error:
          error.code === "23505"
            ? "This UID is already linked to an account."
            : "Could not save. Try again.",
      };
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
      if (error.code === "23505")
        return { ok: false as const, error: "You already joined this tournament." };
      return { ok: false as const, error: "Could not join. Try again." };
    }
    const r = rpcResult(res);
    return r.ok
      ? { ok: true as const }
      : { ok: false as const, error: r.error ?? "Could not join." };
  });

const createChallengeSchema = z
  .object({
    mode: z.enum(["cs", "lw"]),
    format: z.enum(["1v1", "2v2"]),
    headshotOnly: z.boolean(),
    entryFee: z.number().int().min(5, "Minimum entry fee is 5 Royal Coins.").max(100000),
    idempotencyKey: z.string().uuid("Missing challenge request id."),
  })
  .strict();

const createdChallengeSchema = z.object({
  id: z.string().uuid(),
  creator_id: z.string().uuid(),
  mode: z.enum(["cs", "lw"]),
  format: z.enum(["1v1", "2v2"]),
  headshot_only: z.boolean(),
  entry_fee: z.number().int(),
  prize: z.number().int(),
  status: z.enum(["open", "accepted", "completed", "cancelled"]),
  created_at: z.string(),
});

export const createChallenge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => createChallengeSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!(await allow(supabaseAdmin, context.userId, "challenge_create", 30, 60)))
      return {
        ok: false as const,
        error: "Too many challenge requests. Please try again in an hour.",
      };

    const { data: res, error } = await supabaseAdmin.rpc("create_challenge_atomic", {
      _user_id: context.userId,
      _mode: data.mode,
      _format: data.format,
      _headshot_only: data.headshotOnly,
      _entry_fee: data.entryFee,
      _idempotency_key: data.idempotencyKey,
    });
    if (error) {
      console.error("create_challenge_atomic failed:", error.message);
      return { ok: false as const, error: "Could not create your challenge. Please try again." };
    }

    const r = (res ?? {}) as {
      ok?: boolean;
      error?: string;
      duplicate?: boolean;
      coin_balance?: number;
      total_entry_fees?: number;
      commission?: number;
      challenge?: unknown;
    };
    if (!r.ok) {
      return {
        ok: false as const,
        error: r.error || "Could not create your challenge. Please try again.",
      };
    }
    const parsed = createdChallengeSchema.safeParse(r.challenge);
    if (!parsed.success) {
      console.error("create_challenge_atomic returned an invalid challenge");
      return { ok: false as const, error: "Could not create your challenge. Please try again." };
    }
    return {
      ok: true as const,
      duplicate: r.duplicate === true,
      coinBalance: typeof r.coin_balance === "number" ? r.coin_balance : null,
      totalEntryFees: typeof r.total_entry_fees === "number" ? r.total_entry_fees : null,
      commission: typeof r.commission === "number" ? r.commission : null,
      challenge: parsed.data,
    };
  });

const joinChallengeSchema = z
  .object({
    challengeId: z.string().uuid(),
    idempotencyKey: z.string().uuid("Missing join request id."),
  })
  .strict();

export const joinChallenge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => joinChallengeSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!(await allow(supabaseAdmin, context.userId, "challenge_join", 60, 60)))
      return { ok: false as const, error: "Too many join requests. Please try again in an hour." };

    const { data: res, error } = await supabaseAdmin.rpc("join_challenge_atomic", {
      _user_id: context.userId,
      _challenge_id: data.challengeId,
      _idempotency_key: data.idempotencyKey,
    });
    if (error) {
      console.error("join_challenge_atomic failed:", error.message);
      return { ok: false as const, error: "Could not join this challenge. Please try again." };
    }

    const r = (res ?? {}) as {
      ok?: boolean;
      error?: string;
      duplicate?: boolean;
      coin_balance?: number;
      participant_count?: number;
      prize?: number;
      status?: string;
    };
    if (!r.ok) {
      return {
        ok: false as const,
        error: r.error || "Could not join this challenge. Please try again.",
      };
    }
    return {
      ok: true as const,
      duplicate: r.duplicate === true,
      coinBalance: typeof r.coin_balance === "number" ? r.coin_balance : null,
      participantCount: typeof r.participant_count === "number" ? r.participant_count : null,
      prize: typeof r.prize === "number" ? r.prize : null,
      status: typeof r.status === "string" ? r.status : null,
    };
  });

const cancelChallengeSchema = z
  .object({
    challengeId: z.string().uuid(),
    idempotencyKey: z.string().uuid("Missing cancel request id."),
    reason: z.string().trim().max(200).optional().nullable(),
  })
  .strict();

export const cancelChallenge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => cancelChallengeSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!(await allow(supabaseAdmin, context.userId, "challenge_cancel", 20, 60)))
      return {
        ok: false as const,
        error: "Too many cancel requests. Please try again in an hour.",
      };

    const { data: res, error } = await supabaseAdmin.rpc("cancel_challenge_atomic", {
      _challenge_id: data.challengeId,
      _actor_id: context.userId,
      _idempotency_key: data.idempotencyKey,
      _reason: data.reason ?? null,
    });
    if (error) {
      console.error("cancel_challenge_atomic failed:", error.message);
      return { ok: false as const, error: "Could not cancel this challenge. Please try again." };
    }

    const r = (res ?? {}) as {
      ok?: boolean;
      error?: string;
      duplicate?: boolean;
      refunded_count?: number;
      refunded_total?: number;
    };
    if (!r.ok) {
      return {
        ok: false as const,
        error: r.error || "Could not cancel this challenge. Please try again.",
      };
    }
    return {
      ok: true as const,
      duplicate: r.duplicate === true,
      refundedCount: typeof r.refunded_count === "number" ? r.refunded_count : 0,
      refundedTotal: typeof r.refunded_total === "number" ? r.refunded_total : 0,
    };
  });

export const submitDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        amount: z.number().int().min(10, "Minimum deposit is 10 Royal Coins").max(100000),
        screenshotPath: z
          .string()
          .trim()
          .min(3, "Attach a screenshot of your payment")
          .max(300)
          .regex(
            /^[0-9a-f-]{36}\/[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$/i,
            "Invalid payment screenshot",
          ),
        offerId: z.string().uuid().nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (!(await allow(supabaseAdmin, context.userId, "deposit", 5, 60)))
      return { ok: false as const, error: "Too many add-money requests. Try again in an hour." };

    if (!isValidDepositScreenshotPath(data.screenshotPath, context.userId)) {
      return { ok: false as const, error: "Upload a payment screenshot and try again." };
    }

    const slash = data.screenshotPath.indexOf("/");
    const folder = data.screenshotPath.slice(0, slash);
    const filename = data.screenshotPath.slice(slash + 1);
    const { data: files, error: listError } = await supabaseAdmin.storage
      .from(DEPOSIT_SCREENSHOT_BUCKET)
      .list(folder, { search: filename, limit: 1 });
    if (listError || !files?.some((f) => f.name === filename)) {
      return { ok: false as const, error: "Upload a payment screenshot and try again." };
    }

    const { data: dupe } = await supabaseAdmin
      .from("deposits")
      .select("id")
      .eq("screenshot_path", data.screenshotPath)
      .maybeSingle();
    if (dupe)
      return { ok: false as const, error: "That payment screenshot was already submitted." };

    const offerResult = await resolveTopupOffer(
      async (id) => {
        const { data: offer } = await supabaseAdmin
          .from("topup_offers")
          .select("id, topup_amount, bonus_coins, active")
          .eq("id", id)
          .maybeSingle();
        return (offer as TopupOffer | null) ?? null;
      },
      data.offerId,
      data.amount,
    );
    if (!offerResult.ok) return { ok: false as const, error: offerResult.error };
    const offer = offerResult.offer;

    const { error } = await supabaseAdmin.from("deposits").insert({
      user_id: context.userId,
      amount: data.amount,
      screenshot_path: data.screenshotPath,
      topup_offer_id: offer?.id ?? null,
      bonus_coins: offer?.bonus_coins ?? 0,
    });
    if (error) return { ok: false as const, error: "Could not submit. Try again." };
    return { ok: true as const };
  });

export const requestWithdraw = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        amount: z.number().int().min(30, "Minimum withdrawal is 30 Royal Coins").max(100000),
        upiId: z
          .string()
          .trim()
          .min(5, "Enter a valid UPI ID")
          .max(60)
          .regex(/^[\w.-]{2,}@[a-zA-Z]{2,}$/, "Enter a valid UPI ID like name@bank"),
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
    return r.ok
      ? { ok: true as const }
      : { ok: false as const, error: r.error ?? "Could not submit." };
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
    if (!task || !task.active)
      return { ok: false as const, error: "This task is no longer active." };

    if (!(await allow(supabaseAdmin, context.userId, "task_submit", 10, 60)))
      return { ok: false as const, error: "Too many submissions. Try again in an hour." };

    const { error } = await supabaseAdmin.from("task_submissions").insert({
      task_id: data.taskId,
      user_id: context.userId,
      proof: data.proof || null,
      proof_image_path: data.proofImagePath || null,
    });
    if (error) {
      if (error.code === "23505")
        return { ok: false as const, error: "You already submitted this task." };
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
      await supabaseAdmin
        .from("action_attempts")
        .insert({ user_id: context.userId, action: "password_fail" });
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
      if (error.code === "23505")
        return { ok: false as const, error: "You already used this code." };
      return { ok: false as const, error: "Could not redeem. Try again." };
    }
    const r = rpcResult(res);
    return r.ok
      ? { ok: true as const, amount: r.amount ?? 0 }
      : { ok: false as const, error: r.error ?? "This code is not valid." };
  });
