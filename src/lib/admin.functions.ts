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

    if (!data.approve) return { ok: true as const };

    await supabaseAdmin.rpc("add_coins", {
      _user_id: deposit.user_id,
      _amount: deposit.amount,
      _type: "deposit",
      _description: `Deposit approved`,
    });

    // Referral bonus: only on a qualifying deposit of 10 or more
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id, has_deposited, referred_by, username, phone_verified")
      .eq("id", deposit.user_id)
      .maybeSingle();

    if (profile) {
      if (!profile.has_deposited) {
        await supabaseAdmin.from("profiles").update({ has_deposited: true }).eq("id", profile.id);
      }

      let referrerVerified = false;
      if (profile.referred_by) {
        const { data: referrerProfile } = await supabaseAdmin
          .from("profiles")
          .select("phone_verified")
          .eq("id", profile.referred_by)
          .maybeSingle();
        referrerVerified = Boolean(referrerProfile?.phone_verified);
      }

      // Referral rewards require both accounts to have a verified phone
      if (profile.referred_by && deposit.amount >= 10 && profile.phone_verified && referrerVerified) {
        const { data: settings } = await supabaseAdmin
          .from("app_settings")
          .select("referral_bonus")
          .eq("id", 1)
          .maybeSingle();
        const bonus = settings?.referral_bonus ?? 5;

        const { data: referral } = await supabaseAdmin
          .from("referrals")
          .select("id, status")
          .eq("referred_id", profile.id)
          .maybeSingle();

        if (!referral || referral.status !== "rewarded") {
          await supabaseAdmin.rpc("add_coins", {
            _user_id: profile.referred_by,
            _amount: bonus,
            _type: "referral_bonus",
            _description: `Referral bonus — ${profile.username} deposited 10 or more`,
          });
          await supabaseAdmin.rpc("add_coins", {
            _user_id: profile.id,
            _amount: bonus,
            _type: "referral_bonus",
            _description: "Referral bonus — deposit of 10 or more",
          });
          if (referral) {
            await supabaseAdmin
              .from("referrals")
              .update({ status: "rewarded", rewarded_at: new Date().toISOString() })
              .eq("id", referral.id);
          }
        }
      }
    }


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
        mode: z.string().trim().max(40).optional().nullable(),
        entry_fee: z.number().int().min(0).max(100000),
        prize_pool: z.number().int().min(0).max(1000000),
        per_kill: z.number().int().min(0).max(10000),
        total_slots: z.number().int().min(2).max(1000),
        start_time: z.string(),
        room_id: z.string().trim().max(40).optional().nullable(),
        room_password: z.string().trim().max(40).optional().nullable(),
        status: z.enum(["upcoming", "live", "completed", "cancelled"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { id, ...values } = data;
    if (id) {
      const { error } = await supabaseAdmin.from("tournaments").update(values).eq("id", id);
      if (error) return { ok: false as const, error: error.message };
    } else {
      const { error } = await supabaseAdmin.from("tournaments").insert(values);
      if (error) return { ok: false as const, error: error.message };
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
    return { ok: true as const };
  });

export const recordEntryResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        entryId: z.string().uuid(),
        placement: z.number().int().min(1).max(1000),
        kills: z.number().int().min(0).max(1000),
        coins: z.number().int().min(0).max(1000000),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: entry } = await supabaseAdmin
      .from("tournament_entries")
      .select("id, user_id, result_recorded, tournaments(title)")
      .eq("id", data.entryId)
      .maybeSingle();
    if (!entry) return { ok: false as const, error: "Entry not found." };
    if (entry.result_recorded) return { ok: false as const, error: "Result already recorded." };

    await supabaseAdmin
      .from("tournament_entries")
      .update({
        placement: data.placement,
        kills: data.kills,
        coins_won: data.coins,
        result_recorded: true,
      })
      .eq("id", data.entryId);

    if (data.coins > 0) {
      const t = entry.tournaments as unknown as { title: string } | null;
      await supabaseAdmin.rpc("add_coins", {
        _user_id: entry.user_id,
        _amount: data.coins,
        _type: "prize",
        _description: `Prize — ${t?.title ?? "tournament"} (#${data.placement})`,
      });
    }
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
    const { error } = data.id
      ? await supabaseAdmin.from("redeem_codes").update(payload).eq("id", data.id)
      : await supabaseAdmin.from("redeem_codes").insert(payload);
    if (error) return { ok: false as const, error: "That code already exists." };
    return { ok: true as const };
  });

export const deleteRedeemCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("redeem_codes").delete().eq("id", data.id);
    return { ok: true as const };
  });
