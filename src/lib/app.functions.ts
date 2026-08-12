import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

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
  .inputValidator((d: unknown) =>
    z.object({ tournamentId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = context.userId;

    const { data: tournament } = await supabaseAdmin
      .from("tournaments")
      .select("id, entry_fee, total_slots, status, title")
      .eq("id", data.tournamentId)
      .maybeSingle();
    if (!tournament) return { ok: false as const, error: "Tournament not found." };
    if (tournament.status !== "upcoming" && tournament.status !== "live")
      return { ok: false as const, error: "This tournament is closed." };

    const { data: existing } = await supabaseAdmin
      .from("tournament_entries")
      .select("id")
      .eq("tournament_id", data.tournamentId)
      .eq("user_id", userId)
      .maybeSingle();
    if (existing) return { ok: false as const, error: "You already joined this tournament." };

    const { count } = await supabaseAdmin
      .from("tournament_entries")
      .select("id", { count: "exact", head: true })
      .eq("tournament_id", data.tournamentId);
    if ((count ?? 0) >= tournament.total_slots)
      return { ok: false as const, error: "All slots are full." };

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("coins, banned, game_uid, game_name")
      .eq("id", userId)
      .maybeSingle();
    if (!profile || profile.banned) return { ok: false as const, error: "Account unavailable." };
    if (!profile.game_uid || !profile.game_name)
      return { ok: false as const, error: "Add your Game UID and in-game name first." };
    if (profile.coins < tournament.entry_fee)
      return { ok: false as const, error: "Not enough coins to join." };

    const { error: entryError } = await supabaseAdmin.from("tournament_entries").insert({
      tournament_id: data.tournamentId,
      user_id: userId,
      ingame_name: profile.game_name,
      game_uid: profile.game_uid,
    });
    if (entryError) return { ok: false as const, error: "Could not join. Try again." };


    if (tournament.entry_fee > 0) {
      const { error } = await supabaseAdmin.rpc("add_coins", {
        _user_id: userId,
        _amount: -tournament.entry_fee,
        _type: "entry_fee",
        _description: `Entry fee — ${tournament.title}`,
      });
      if (error) {
        await supabaseAdmin
          .from("tournament_entries")
          .delete()
          .eq("tournament_id", data.tournamentId)
          .eq("user_id", userId);
        return { ok: false as const, error: "Not enough coins to join." };
      }
    }

    return { ok: true as const };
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


    const { data: settings } = await supabaseAdmin
      .from("app_settings")
      .select("min_withdraw")
      .eq("id", 1)
      .maybeSingle();
    const min = settings?.min_withdraw ?? 30;
    if (data.amount < min)
      return { ok: false as const, error: `Minimum withdrawal is ${min} coins.` };

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("coins, banned")
      .eq("id", context.userId)
      .maybeSingle();
    if (!profile || profile.banned) return { ok: false as const, error: "Account unavailable." };
    if (profile.coins < data.amount)
      return { ok: false as const, error: "Not enough coins in your wallet." };

    const { data: withdrawal, error } = await supabaseAdmin
      .from("withdrawals")
      .insert({ user_id: context.userId, amount: data.amount, upi_id: data.upiId })
      .select("id")
      .single();
    if (error || !withdrawal) return { ok: false as const, error: "Could not submit. Try again." };

    const { error: coinError } = await supabaseAdmin.rpc("add_coins", {
      _user_id: context.userId,
      _amount: -data.amount,
      _type: "withdraw_hold",
      _description: `Withdrawal requested to ${data.upiId}`,
    });
    if (coinError) {
      await supabaseAdmin.from("withdrawals").delete().eq("id", withdrawal.id);
      return { ok: false as const, error: "Not enough coins in your wallet." };
    }

    return { ok: true as const };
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

    const { error } = await supabaseAdmin.from("task_submissions").insert({
      task_id: data.taskId,
      user_id: context.userId,
      proof: data.proof || null,
      proof_image_path: data.proofImagePath || null,
    });
    if (error) return { ok: false as const, error: "You already submitted this task." };
    return { ok: true as const };
  });


export const changePassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        currentPassword: z.string().min(1, "Enter your current password").max(72),
        newPassword: z.string().min(6, "New password must be at least 6 characters").max(72),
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

    const check = await createSupabasePublicClient().auth.signInWithPassword({
      email: profile.email,
      password: data.currentPassword,
    });
    if (check.error) return { ok: false as const, error: "Current password is incorrect." };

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

    const code = data.code.toUpperCase();

    const { data: row } = await supabaseAdmin
      .from("redeem_codes")
      .select("*")
      .eq("code", code)
      .maybeSingle();
    if (!row || !row.active) return { ok: false as const, error: "This code is not valid." };

    const { data: mine } = await supabaseAdmin
      .from("redeem_claims")
      .select("id")
      .eq("code_id", row.id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (mine) return { ok: false as const, error: "You already used this code." };

    const { count } = await supabaseAdmin
      .from("redeem_claims")
      .select("id", { count: "exact", head: true })
      .eq("code_id", row.id);
    if ((count ?? 0) >= row.max_claims)
      return { ok: false as const, error: "This code has been fully claimed." };

    if (row.min_deposit > 0) {
      const { data: deposits } = await supabaseAdmin
        .from("deposits")
        .select("amount")
        .eq("user_id", context.userId)
        .eq("status", "approved");
      const total = (deposits ?? []).reduce((sum, d) => sum + (d.amount ?? 0), 0);
      if (total < row.min_deposit)
        return {
          ok: false as const,
          error: `Deposit ₹${row.min_deposit} in total to unlock this code.`,
        };
    }

    const { error: claimError } = await supabaseAdmin
      .from("redeem_claims")
      .insert({ code_id: row.id, user_id: context.userId, amount: row.amount });
    if (claimError) return { ok: false as const, error: "You already used this code." };

    const { error: coinError } = await supabaseAdmin.rpc("add_coins", {
      _user_id: context.userId,
      _amount: row.amount,
      _type: "code",
      _description: `Redeem code ${row.code}`,
    });
    if (coinError) {
      await supabaseAdmin
        .from("redeem_claims")
        .delete()
        .eq("code_id", row.id)
        .eq("user_id", context.userId);
      return { ok: false as const, error: "Could not credit coins. Try again." };
    }

    return { ok: true as const, amount: row.amount };
  });
