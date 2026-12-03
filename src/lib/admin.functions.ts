import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function assertAdmin(context: { supabase: any; userId: string }) {
  const { data } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (!data) throw new Error("Forbidden");
}

async function audit(
  adminId: string,
  action: string,
  targetType: string,
  targetId: string | null,
  details: Record<string, unknown> = {},
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.from("admin_audit_log").insert({
    admin_id: adminId,
    action,
    target_type: targetType,
    target_id: targetId,
    details: details as never,
  });
}

export const checkIsAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    return { isAdmin: Boolean(data) };
  });

export const reviewDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), approve: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: deposit } = await supabaseAdmin
      .from("deposits")
      .select("id, user_id, amount, status")
      .eq("id", data.id)
      .maybeSingle();
    if (!deposit || deposit.status !== "pending")
      return { ok: false as const, error: "Already reviewed." };

    await supabaseAdmin
      .from("deposits")
      .update({ status: data.approve ? "approved" : "rejected", reviewed_at: new Date().toISOString() })
      .eq("id", data.id);

    if (!data.approve) {
      await audit(context.userId, "deposit_rejected", "deposit", deposit.id, {
        user_id: deposit.user_id, amount: deposit.amount,
      });
      return { ok: true as const };
    }

    const { data: settings } = await supabaseAdmin
      .from("app_settings")
      .select("rupees_per_coin")
      .eq("id", 1)
      .maybeSingle();
    const rate = Number(settings?.rupees_per_coin ?? 1) || 1;
    const coins = Math.floor(deposit.amount / rate);
    await supabaseAdmin.rpc("add_coins", {
      _user_id: deposit.user_id,
      _amount: coins,
      _type: "deposit",
      _description: `Added money approved (Rs ${deposit.amount})`,
    });
    await supabaseAdmin.from("profiles").update({ has_deposited: true }).eq("id", deposit.user_id);
    const { data: referral } = await supabaseAdmin.rpc("process_referral_on_deposit", {
      _user_id: deposit.user_id,
      _amount: coins,
    });
    await audit(context.userId, "deposit_approved", "deposit", deposit.id, {
      user_id: deposit.user_id, amount: deposit.amount, referral,
    });
    return { ok: true as const };
  });

export const reviewWithdrawal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), approve: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: w } = await supabaseAdmin
      .from("withdrawals")
      .select("id, user_id, amount, status, upi_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!w || w.status !== "pending") return { ok: false as const, error: "Already reviewed." };

    await supabaseAdmin
      .from("withdrawals")
      .update({ status: data.approve ? "approved" : "rejected", reviewed_at: new Date().toISOString() })
      .eq("id", data.id);

    if (data.approve) {
      await supabaseAdmin.from("wallet_transactions").insert({
        user_id: w.user_id,
        type: "withdraw",
        amount: 0,
        description: `Withdrawal of ${w.amount} coins paid to ${w.upi_id}`,
      });
    } else {
      await supabaseAdmin.rpc("add_coins", {
        _user_id: w.user_id,
        _amount: w.amount,
        _type: "withdraw_refund",
        _description: "Withdrawal rejected — coins refunded",
      });
    }
    await audit(context.userId, data.approve ? "withdrawal_approved" : "withdrawal_rejected", "withdrawal", w.id, {
      user_id: w.user_id, amount: w.amount, upi_id: w.upi_id,
    });
    return { ok: true as const };
  });

export const reviewTaskSubmission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), approve: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: sub } = await supabaseAdmin
      .from("task_submissions")
      .select("id, user_id, status, task_id, tasks(title, reward_coins)")
      .eq("id", data.id)
      .maybeSingle();
    if (!sub || sub.status !== "pending") return { ok: false as const, error: "Already reviewed." };

    await supabaseAdmin
      .from("task_submissions")
      .update({ status: data.approve ? "approved" : "rejected", reviewed_at: new Date().toISOString() })
      .eq("id", data.id);

    if (data.approve) {
      const task = sub.tasks as unknown as { title: string; reward_coins: number } | null;
      await supabaseAdmin.rpc("add_coins", {
        _user_id: sub.user_id,
        _amount: task?.reward_coins ?? 0,
        _type: "task_reward",
        _description: `Task reward — ${task?.title ?? "task"}`,
      });
    }
    await audit(context.userId, data.approve ? "task_approved" : "task_rejected", "task_submission", sub.id, {
      user_id: sub.user_id, task_id: sub.task_id,
    });
    return { ok: true as const };
  });

export const saveTournament = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid().optional().nullable(),
        title: z.string().trim().min(2).max(80),
        game: z.string().trim().min(2).max(40),
        map: z.string().trim().max(40).optional().nullable(),
        mode: z.enum(["BR", "CS", "LW"]),
        entry_fee: z.number().int().min(0).max(100000),
        prize_pool: z.number().int().min(0).max(1000000),
        per_kill: z.number().int().min(0).max(10000),
        total_slots: z.number().int().min(2).max(1000),
        start_time: z.string(),
        room_id: z.string().trim().max(40).optional().nullable(),
        room_password: z.string().trim().max(40).optional().nullable(),
        status: z.enum(["upcoming", "live", "completed", "cancelled"]),
        registration_closes_at: z.string().optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { id, ...rest } = data;
    const values = { ...rest, registration_closes_at: rest.registration_closes_at || rest.start_time };
    if (id) {
      const { error } = await supabaseAdmin.from("tournaments").update(values).eq("id", id);
      if (error) return { ok: false as const, error: error.message };
      await audit(context.userId, "tournament_edited", "tournament", id, { title: values.title });
    } else {
      const { data: created, error } = await supabaseAdmin.from("tournaments").insert(values).select("id").single();
      if (error) return { ok: false as const, error: error.message };
      await audit(context.userId, "tournament_created", "tournament", created?.id ?? null, { title: values.title });
    }
    return { ok: true as const };
  });

export const deleteTournament = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("tournaments").delete().eq("id", data.id);
    await audit(context.userId, "tournament_deleted", "tournament", data.id);
    return { ok: true as const };
  });

export const awardEntryCoins = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        entryId: z.string().uuid(),
        coins: z.number().int().min(1).max(1000000),
        note: z.string().trim().max(120).optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: entry } = await supabaseAdmin
      .from("tournament_entries")
      .select("id, user_id, coins_won, tournaments(title)")
      .eq("id", data.entryId)
      .maybeSingle();
    if (!entry) return { ok: false as const, error: "Slot not found." };

    const t = entry.tournaments as unknown as { title: string } | null;
    const { error } = await supabaseAdmin.rpc("add_coins", {
      _user_id: entry.user_id,
      _amount: data.coins,
      _type: "prize",
      _description: data.note || `Reward — ${t?.title ?? "tournament"}`,
    });
    if (error) return { ok: false as const, error: "Could not credit coins." };

    await supabaseAdmin
      .from("tournament_entries")
      .update({ coins_won: (entry.coins_won ?? 0) + data.coins, result_recorded: true })
      .eq("id", data.entryId);

    return { ok: true as const };
  });


export const saveTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid().optional().nullable(),
        title: z.string().trim().min(2).max(80),
        description: z.string().trim().max(500).optional().nullable(),
        steps: z.string().trim().max(2000).optional().nullable(),
        example_image_path: z.string().trim().max(300).optional().nullable(),
        reward_coins: z.number().int().min(0).max(100000),
        link: z.string().trim().max(300).optional().nullable(),
        active: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { id, ...values } = data;
    const { error } = id
      ? await supabaseAdmin.from("tasks").update(values).eq("id", id)
      : await supabaseAdmin.from("tasks").insert(values);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

export const deleteTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("tasks").delete().eq("id", data.id);
    return { ok: true as const };
  });

export const adjustUserCoins = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        amount: z.number().int().min(-100000).max(100000),
        note: z.string().trim().max(160).optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("add_coins", {
      _user_id: data.userId,
      _amount: data.amount,
      _type: "admin_adjustment",
      _description: data.note || "Adjusted by admin",
    });
    if (error) return { ok: false as const, error: "Adjustment failed (balance cannot go below 0)." };
    return { ok: true as const };
  });

export const setUserBanned = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ userId: z.string().uuid(), banned: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("profiles").update({ banned: data.banned }).eq("id", data.userId);
    await audit(context.userId, data.banned ? "user_banned" : "user_unbanned", "user", data.userId);
    return { ok: true as const };
  });

export const saveSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        upi_id: z.string().trim().max(80).optional().nullable(),
        upi_qr_url: z.string().trim().max(300).optional().nullable(),
        support_email: z.string().trim().max(120).optional().nullable(),
        support_whatsapp: z.string().trim().max(40).optional().nullable(),
        terms: z.string().trim().max(20000).optional().nullable(),
        min_withdraw: z.number().int().min(1).max(100000),
        min_deposit: z.number().int().min(1).max(100000),
        referral_bonus: z.number().int().min(0).max(10000),
        rupees_per_coin: z.number().positive().max(1000).optional(),

      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("app_settings")
      .update({ ...data, updated_at: new Date().toISOString() })
      .eq("id", 1);
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

export const saveLeaderboardReward = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        board: z.enum(["players", "referrers"]),
        rank: z.number().int().min(1).max(50),
        reward_coins: z.number().int().min(0).max(1000000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("leaderboard_rewards")
      .upsert(data, { onConflict: "board,rank" });
    if (error) return { ok: false as const, error: error.message };
    return { ok: true as const };
  });

export const getAdminOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [
      profiles,
      deposits,
      withdrawals,
      tournaments,
      entries,
      tasks,
      submissions,
      settings,
      rewards,
      codes,
      claims,
      flagged,
    ] = await Promise.all([
      supabaseAdmin.from("profiles").select("*").order("created_at", { ascending: false }).limit(200),
      supabaseAdmin.from("deposits").select("*").order("created_at", { ascending: false }).limit(200),
      supabaseAdmin.from("withdrawals").select("*").order("created_at", { ascending: false }).limit(200),
      supabaseAdmin.from("tournaments").select("*").order("start_time", { ascending: false }).limit(100),
      supabaseAdmin
        .from("tournament_entries")
        .select("*")
        .order("joined_at", { ascending: false })
        .limit(500),
      supabaseAdmin.from("tasks").select("*").order("created_at", { ascending: false }).limit(100),
      supabaseAdmin
        .from("task_submissions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200),
      supabaseAdmin.from("app_settings").select("*").eq("id", 1).maybeSingle(),
      supabaseAdmin.from("leaderboard_rewards").select("*").order("rank", { ascending: true }),
      supabaseAdmin.from("redeem_codes").select("*").order("created_at", { ascending: false }).limit(200),
      supabaseAdmin.from("redeem_claims").select("code_id, user_id").limit(2000),
      supabaseAdmin
        .from("referrals")
        .select("*")
        .eq("status", "flagged")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

    return {
      profiles: profiles.data ?? [],
      deposits: deposits.data ?? [],
      withdrawals: withdrawals.data ?? [],
      tournaments: tournaments.data ?? [],
      entries: entries.data ?? [],
      tasks: tasks.data ?? [],
      submissions: submissions.data ?? [],
      settings: settings.data ?? null,
      rewards: rewards.data ?? [],
      codes: codes.data ?? [],
      claims: claims.data ?? [],
      flagged: flagged.data ?? [],
    };

  });

export const uploadQrPath = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ path: z.string().min(1).max(300) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("app_settings").update({ upi_qr_url: data.path }).eq("id", 1);
    return { ok: true as const };
  });

export const saveRedeemCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid().optional().nullable(),
        code: z.string().trim().min(3).max(40),
        amount: z.number().int().min(1).max(1000000),
        max_claims: z.number().int().min(1).max(1000000),
        min_deposit: z.number().int().min(0).max(1000000),
        active: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const payload = {
      code: data.code.toUpperCase(),
      amount: data.amount,
      max_claims: data.max_claims,
      min_deposit: data.min_deposit,
      active: data.active,
    };
    const { data: saved, error } = data.id
      ? await supabaseAdmin.from("redeem_codes").update(payload).eq("id", data.id).select("id").single()
      : await supabaseAdmin.from("redeem_codes").insert(payload).select("id").single();
    if (error) return { ok: false as const, error: "That code already exists." };
    const action = !data.id ? "code_created" : data.active ? "code_edited" : "code_disabled";
    await audit(context.userId, action, "redeem_code", saved?.id ?? data.id ?? null, payload);
    return { ok: true as const };
  });

export const deleteRedeemCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("redeem_codes").delete().eq("id", data.id);
    await audit(context.userId, "code_deleted", "redeem_code", data.id);
    return { ok: true as const };
  });

export const reviewFlaggedReferral = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), approve: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: r } = await supabaseAdmin.from("referrals").select("id, status").eq("id", data.id).maybeSingle();
    if (!r || r.status !== "flagged") return { ok: false as const, error: "Already reviewed." };
    if (data.approve) {
      const { error } = await supabaseAdmin.rpc("pay_referral", { _referral_id: data.id });
      if (error) return { ok: false as const, error: "Could not pay bonus." };
    } else {
      await supabaseAdmin.from("referrals").update({ status: "blocked" }).eq("id", data.id);
    }
    await audit(context.userId, data.approve ? "referral_approved" : "referral_rejected", "referral", data.id);
    return { ok: true as const };
  });

export const listAuditLog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ action: z.string().max(60).optional().nullable() }).parse(d ?? {}))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let q = supabaseAdmin
      .from("admin_audit_log")
      .select("id, admin_id, action, target_type, target_id, details, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (data.action) q = q.eq("action", data.action);
    const { data: rows } = await q;
    const ids = Array.from(new Set((rows ?? []).map((r) => r.admin_id)));
    const { data: admins } = ids.length
      ? await supabaseAdmin.from("profiles").select("id, username").in("id", ids)
      : { data: [] as { id: string; username: string }[] };
    const names = new Map((admins ?? []).map((a) => [a.id, a.username]));
    return (rows ?? []).map((r) => ({
      ...r,
      details: JSON.stringify(r.details ?? {}),
      admin_name: names.get(r.admin_id) ?? "admin",
    }));
  });
