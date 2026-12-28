import { createServerFn } from "@tanstack/react-start";
import { requireAppSession as requireSupabaseAuth } from "./session.functions";
import { z } from "zod";
import { tournamentInputSchema, tournamentValues } from "@/lib/tournament-input";
import { tournamentResultsSchema } from "@/lib/tournament-results";
import { assertAdmin, auditAdmin as audit } from "@/lib/admin-guard";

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
    const { data: res, error } = await supabaseAdmin.rpc("review_deposit_atomic", {
      _deposit_id: data.id,
      _admin_id: context.userId,
      _approve: data.approve,
    });
    if (error)
      return { ok: false as const, error: "Could not update this deposit. Please try again." };
    return res as unknown as { ok: boolean; error?: string; coins?: number; referral?: string };
  });

export const reviewWithdrawal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), approve: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: res, error } = await supabaseAdmin.rpc("review_withdrawal_atomic", {
      _withdrawal_id: data.id,
      _admin_id: context.userId,
      _approve: data.approve,
    });
    if (error)
      return { ok: false as const, error: "Could not update this withdrawal. Please try again." };
    return res as unknown as { ok: boolean; error?: string };
  });

export const reviewTaskSubmission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), approve: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: res, error } = await supabaseAdmin.rpc("review_task_submission_atomic", {
      _submission_id: data.id,
      _admin_id: context.userId,
      _approve: data.approve,
    });
    if (error)
      return { ok: false as const, error: "Could not update this submission. Please try again." };
    return res as unknown as { ok: boolean; error?: string; reward?: number };
  });

export const saveTournament = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => tournamentInputSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const values = tournamentValues(data);
    const { error } = await supabaseAdmin.rpc("save_tournament_with_room", {
      _admin_id: context.userId,
      _id: values.id as never,
      _tournament: values.tournament,
      _room: values.room,
    });
    if (error) return { ok: false as const, error: "Could not save the tournament. Try again." };
    return { ok: true as const };
  });

export const deleteTournament = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("tournaments").delete().eq("id", data.id);
    if (error) return { ok: false as const, error: "Could not delete this tournament. Try again." };
    await audit(context.userId, "tournament_deleted", "tournament", data.id);
    return { ok: true as const };
  });

export const getTournamentResults = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ tournamentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: tournament, error: tournamentError } = await supabaseAdmin
      .from("tournaments")
      .select(
        "id, title, team_mode, match_type, per_kill, survival_payouts, custom_description, status, start_time, prizes_paid_at, total_slots",
      )
      .eq("id", data.tournamentId)
      .maybeSingle();
    if (tournamentError) return { ok: false as const, error: "Could not load this tournament." };
    if (!tournament) return { ok: false as const, error: "Tournament not found." };

    const { data: entries, error: entriesError } = await supabaseAdmin
      .from("tournament_entries")
      .select(
        "id, user_id, ingame_name, game_uid, kills, booyah, points, coins_won, placement, result_recorded, result_saved_at, result_saved_by, result_version, prize_paid_at, joined_at",
      )
      .eq("tournament_id", data.tournamentId)
      .order("joined_at", { ascending: true });
    if (entriesError) return { ok: false as const, error: "Could not load registered players." };

    const userIds = [...new Set((entries ?? []).map((entry) => entry.user_id))];
    const { data: profiles } = userIds.length
      ? await supabaseAdmin.from("profiles").select("id, username").in("id", userIds)
      : { data: [] };
    const usernameOf = new Map((profiles ?? []).map((profile) => [profile.id, profile.username]));

    return {
      ok: true as const,
      tournament,
      entries: (entries ?? []).map((entry) => ({
        ...entry,
        username: usernameOf.get(entry.user_id) ?? "Player",
      })),
    };
  });

export const saveTournamentResults = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => tournamentResultsSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: res, error } = await supabaseAdmin.rpc("save_tournament_results_atomic", {
      _tournament_id: data.tournamentId,
      _admin_id: context.userId,
      _results: data.results.map((result) => ({
        entryId: result.entryId,
        kills: result.kills,
        booyah: result.booyah,
      })),
      _idempotency_key: data.idempotencyKey,
    });
    if (error) return { ok: false as const, error: "Could not save results. Please try again." };
    return res as unknown as {
      ok: boolean;
      error?: string;
      saved?: number;
      changed?: number;
      corrected?: boolean;
      prizes_locked?: boolean;
      duplicate?: boolean;
    };
  });

const publishPrizesSchema = z.object({
  tournamentId: z.string().uuid(),
  idempotencyKey: z.string().uuid(),
});

export const publishTournamentPrizes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => publishPrizesSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: res, error } = await supabaseAdmin.rpc("publish_tournament_prizes_atomic", {
      _tournament_id: data.tournamentId,
      _admin_id: context.userId,
      _idempotency_key: data.idempotencyKey,
    });
    if (error) return { ok: false as const, error: "Could not pay prizes. Please try again." };
    return res as unknown as {
      ok: boolean;
      error?: string;
      total?: number;
      winners?: number;
      duplicate?: boolean;
      already_paid?: boolean;
    };
  });

const completeChallengeSchema = z
  .object({
    challengeId: z.string().uuid(),
    winnerIds: z.array(z.string().uuid()).min(1).max(4),
    idempotencyKey: z.string().uuid("Missing result request id."),
  })
  .strict();

export const completeChallenge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => completeChallengeSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: res, error } = await supabaseAdmin.rpc("complete_challenge_atomic", {
      _challenge_id: data.challengeId,
      _admin_id: context.userId,
      _winner_ids: data.winnerIds,
      _idempotency_key: data.idempotencyKey,
    });
    if (error) {
      console.error("complete_challenge_atomic failed:", error.message);
      return { ok: false as const, error: "Could not complete this challenge. Please try again." };
    }

    const r = (res ?? {}) as {
      ok?: boolean;
      error?: string;
      duplicate?: boolean;
      total_paid?: number;
      payouts?: Array<{ user_id: string; amount: number }>;
    };
    if (!r.ok) {
      return {
        ok: false as const,
        error: r.error || "Could not complete this challenge. Please try again.",
      };
    }
    await audit(context.userId, "challenge_result_published", "challenge", data.challengeId, {
      winner_ids: data.winnerIds,
      total_paid: r.total_paid ?? 0,
      duplicate: r.duplicate === true,
    });
    return {
      ok: true as const,
      duplicate: r.duplicate === true,
      totalPaid: typeof r.total_paid === "number" ? r.total_paid : 0,
      payouts: Array.isArray(r.payouts) ? r.payouts : [],
    };
  });

export type ModerationParticipant = {
  userId: string;
  username: string;
  entryFeePaid: number;
  joinedAt: string;
  refundedAt: string | null;
  prizeWon: number;
};

export type ModerationChallenge = {
  id: string;
  creatorId: string;
  creatorUsername: string;
  mode: "cs" | "lw";
  format: "1v1" | "2v2";
  headshotOnly: boolean;
  entryFee: number;
  prize: number;
  status: "open" | "accepted" | "completed" | "cancelled";
  createdAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  roomId: string | null;
  roomPassword: string | null;
  roomUpdatedAt: string | null;
  participants: ModerationParticipant[];
  winnerIds: string[];
};

export const listChallengesForModeration = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: challengeRows, error } = await supabaseAdmin
      .from("challenges")
      .select(
        "id, creator_id, mode, format, headshot_only, entry_fee, prize, status, created_at, completed_at, cancelled_at",
      )
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) {
      console.error("listChallengesForModeration failed:", error.message);
      return { ok: false as const, error: "Could not load challenges. Please try again." };
    }

    const challenges = (challengeRows ?? []) as Array<{
      id: string;
      creator_id: string;
      mode: string;
      format: string;
      headshot_only: boolean;
      entry_fee: number;
      prize: number;
      status: string;
      created_at: string;
      completed_at: string | null;
      cancelled_at: string | null;
    }>;
    const challengeIds = challenges.map((c) => c.id);
    if (challengeIds.length === 0) {
      return { ok: true as const, challenges: [] as ModerationChallenge[] };
    }

    const [{ data: participantRows }, { data: cancelAuditRows }, { data: roomRows }] =
      await Promise.all([
        supabaseAdmin
          .from("challenge_participants")
          .select("challenge_id, user_id, entry_fee_paid, joined_at, refunded_at, prize_won")
          .in("challenge_id", challengeIds)
          .order("joined_at", { ascending: true }),
        supabaseAdmin
          .from("challenge_audit_log")
          .select("challenge_id, details")
          .in("challenge_id", challengeIds)
          .eq("action", "challenge_cancelled"),
        supabaseAdmin
          .from("challenge_room_details")
          .select("challenge_id, room_id, room_password, updated_at")
          .in("challenge_id", challengeIds),
      ]);

    const roomsById = new Map(
      (
        (roomRows ?? []) as Array<{
          challenge_id: string;
          room_id: string;
          room_password: string;
          updated_at: string;
        }>
      ).map((room) => [room.challenge_id, room]),
    );

    const participants = (participantRows ?? []) as Array<{
      challenge_id: string;
      user_id: string;
      entry_fee_paid: number;
      joined_at: string;
      refunded_at: string | null;
      prize_won: number;
    }>;

    const userIds = new Set<string>(challenges.map((c) => c.creator_id));
    for (const p of participants) userIds.add(p.user_id);

    const { data: profileRows } = await supabaseAdmin
      .from("profiles")
      .select("id, username")
      .in("id", [...userIds]);
    const usernames = new Map<string, string>();
    for (const profile of (profileRows ?? []) as Array<{ id: string; username: string }>) {
      usernames.set(profile.id, profile.username);
    }

    const cancelReasons = new Map<string, string>();
    for (const row of (cancelAuditRows ?? []) as Array<{
      challenge_id: string | null;
      details: { reason?: string } | null;
    }>) {
      if (row.challenge_id && typeof row.details?.reason === "string") {
        cancelReasons.set(row.challenge_id, row.details.reason);
      }
    }

    const normalized: ModerationChallenge[] = challenges.map((c) => {
      const people = participants
        .filter((p) => p.challenge_id === c.id)
        .map((p) => ({
          userId: p.user_id,
          username: usernames.get(p.user_id) ?? "Unknown player",
          entryFeePaid: p.entry_fee_paid,
          joinedAt: p.joined_at,
          refundedAt: p.refunded_at,
          prizeWon: p.prize_won,
        }));
      return {
        id: c.id,
        creatorId: c.creator_id,
        creatorUsername: usernames.get(c.creator_id) ?? "Unknown player",
        mode: c.mode as ModerationChallenge["mode"],
        format: c.format as ModerationChallenge["format"],
        headshotOnly: Boolean(c.headshot_only),
        entryFee: c.entry_fee,
        prize: c.prize,
        status:
          c.status === "completed" || c.status === "cancelled" || c.status === "accepted"
            ? c.status
            : "open",
        createdAt: c.created_at,
        completedAt: c.completed_at,
        cancelledAt: c.cancelled_at,
        cancellationReason: cancelReasons.get(c.id) ?? null,
        roomId: roomsById.get(c.id)?.room_id ?? null,
        roomPassword: roomsById.get(c.id)?.room_password ?? null,
        roomUpdatedAt: roomsById.get(c.id)?.updated_at ?? null,
        participants: people,
        winnerIds: people.filter((p) => p.prizeWon > 0).map((p) => p.userId),
      };
    });

    return { ok: true as const, challenges: normalized };
  });

const adminCancelChallengeSchema = z
  .object({
    challengeId: z.string().uuid(),
    reason: z
      .string()
      .trim()
      .min(3, "Enter a cancellation reason (at least 3 characters).")
      .max(300, "Keep the reason under 300 characters."),
    idempotencyKey: z.string().uuid("Missing cancel request id."),
  })
  .strict();

export const adminCancelChallenge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => adminCancelChallengeSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: existing } = await supabaseAdmin
      .from("challenges")
      .select("status")
      .eq("id", data.challengeId)
      .maybeSingle();
    if (!existing) return { ok: false as const, error: "Challenge not found." };
    if (existing.status === "completed") {
      return { ok: false as const, error: "Completed challenges cannot be cancelled." };
    }

    const { data: res, error } = await supabaseAdmin.rpc("cancel_challenge_atomic", {
      _challenge_id: data.challengeId,
      _actor_id: context.userId,
      _idempotency_key: data.idempotencyKey,
      _reason: data.reason,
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

    await audit(context.userId, "challenge_cancelled_by_admin", "challenge", data.challengeId, {
      reason: data.reason,
      refunded_count: r.refunded_count ?? 0,
      refunded_total: r.refunded_total ?? 0,
      duplicate: r.duplicate === true,
    });

    return {
      ok: true as const,
      duplicate: r.duplicate === true,
      refundedCount: typeof r.refunded_count === "number" ? r.refunded_count : 0,
      refundedTotal: typeof r.refunded_total === "number" ? r.refunded_total : 0,
    };
  });

const saveChallengeRoomSchema = z
  .object({
    challengeId: z.string().uuid(),
    roomId: z
      .string()
      .trim()
      .min(1, "Enter the room ID.")
      .max(120, "Keep the room ID under 120 characters."),
    roomPassword: z
      .string()
      .trim()
      .min(1, "Enter the room password.")
      .max(120, "Keep the room password under 120 characters."),
  })
  .strict();

export const saveChallengeRoom = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => saveChallengeRoomSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: res, error } = await supabaseAdmin.rpc("save_challenge_room", {
      _challenge_id: data.challengeId,
      _admin_id: context.userId,
      _room_id: data.roomId,
      _room_password: data.roomPassword,
    });
    if (error) {
      console.error("save_challenge_room failed:", error.message);
      return { ok: false as const, error: "Could not save room details. Please try again." };
    }
    const r = (res ?? {}) as { ok?: boolean; error?: string };
    if (!r.ok) {
      return {
        ok: false as const,
        error: r.error || "Could not save room details. Please try again.",
      };
    }
    await audit(context.userId, "challenge_room_saved", "challenge", data.challengeId);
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
    if (error) return { ok: false as const, error: "Something went wrong. Please try again." };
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
    if (error)
      return { ok: false as const, error: "Adjustment failed (balance cannot go below 0)." };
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
    if (error) return { ok: false as const, error: "Something went wrong. Please try again." };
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
    if (error) return { ok: false as const, error: "Something went wrong. Please try again." };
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
      rooms,
      banners,
      leagues,
      leagueTournaments,
      socialLinks,
      topupOffers,
    ] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200),
      supabaseAdmin
        .from("deposits")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200),
      supabaseAdmin
        .from("withdrawals")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200),
      supabaseAdmin
        .from("tournaments")
        .select("*")
        .order("start_time", { ascending: false })
        .limit(100),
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
      supabaseAdmin
        .from("redeem_codes")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200),
      supabaseAdmin.from("redeem_claims").select("code_id, user_id").limit(2000),
      supabaseAdmin
        .from("referrals")
        .select("*")
        .eq("status", "flagged")
        .order("created_at", { ascending: false })
        .limit(200),
      supabaseAdmin
        .from("room_details")
        .select("tournament_id, room_id, room_password, release_at"),
      supabaseAdmin
        .from("banners")
        .select("*")
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabaseAdmin
        .from("leagues")
        .select("*")
        .order("start_date", { ascending: false })
        .limit(100),
      supabaseAdmin
        .from("league_tournaments")
        .select("league_id, tournament_id, position, created_at")
        .order("position", { ascending: true })
        .limit(2000),
      supabaseAdmin
        .from("social_links")
        .select("*")
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true })
        .limit(100),
      supabaseAdmin
        .from("topup_offers")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

    const failed = [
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
      rooms,
    ].some((result) => result.error);
    if (failed) throw new Error("The admin panel could not load its data. Please try again.");
    const roomsById = new Map((rooms.data ?? []).map((room) => [room.tournament_id, room]));

    return {
      profiles: profiles.data ?? [],
      deposits: deposits.data ?? [],
      withdrawals: withdrawals.data ?? [],
      tournaments: (tournaments.data ?? []).map((tournament) => ({
        ...tournament,
        room_id: roomsById.get(tournament.id)?.room_id ?? null,
        room_password: roomsById.get(tournament.id)?.room_password ?? null,
        release_at: roomsById.get(tournament.id)?.release_at ?? null,
      })),
      entries: entries.data ?? [],
      tasks: tasks.data ?? [],
      submissions: submissions.data ?? [],
      settings: settings.data ?? null,
      rewards: rewards.data ?? [],
      codes: codes.data ?? [],
      claims: claims.data ?? [],
      flagged: flagged.data ?? [],
      banners: banners.error ? [] : (banners.data ?? []),
      leagues: leagues.error ? [] : (leagues.data ?? []),
      league_tournaments: leagueTournaments.error ? [] : (leagueTournaments.data ?? []),
      leaguesReady: !leagues.error && !leagueTournaments.error,
      social_links: socialLinks.error ? [] : (socialLinks.data ?? []),
      socialLinksReady: !socialLinks.error,
      topup_offers: topupOffers.error ? [] : (topupOffers.data ?? []),
      topupOffersReady: !topupOffers.error,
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
      ? await supabaseAdmin
          .from("redeem_codes")
          .update(payload)
          .eq("id", data.id)
          .select("id")
          .single()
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

export const saveTopupOffer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid().optional().nullable(),
        topup_amount: z.number().int().min(1).max(1000000),
        bonus_coins: z.number().int().min(1).max(1000000),
        active: z.boolean(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const payload = {
      topup_amount: data.topup_amount,
      bonus_coins: data.bonus_coins,
      active: data.active,
    };
    const { data: saved, error } = data.id
      ? await supabaseAdmin
          .from("topup_offers")
          .update(payload)
          .eq("id", data.id)
          .select("id")
          .single()
      : await supabaseAdmin.from("topup_offers").insert(payload).select("id").single();
    if (error) return { ok: false as const, error: "Could not save the offer. Try again." };
    await audit(
      context.userId,
      !data.id ? "topup_offer_created" : "topup_offer_edited",
      "topup_offer",
      saved?.id ?? data.id ?? null,
      payload,
    );
    return { ok: true as const };
  });

export const deleteTopupOffer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("topup_offers").delete().eq("id", data.id);
    if (error) return { ok: false as const, error: "Could not delete this offer. Try again." };
    await audit(context.userId, "topup_offer_deleted", "topup_offer", data.id);
    return { ok: true as const };
  });

export const reviewFlaggedReferral = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), approve: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: r } = await supabaseAdmin
      .from("referrals")
      .select("id, status")
      .eq("id", data.id)
      .maybeSingle();
    if (!r || r.status !== "flagged") return { ok: false as const, error: "Already reviewed." };
    if (data.approve) {
      const { data: res, error } = await supabaseAdmin.rpc("pay_referral", {
        _referral_id: data.id,
      });
      if (error || !(res as { ok?: boolean } | null)?.ok) {
        return { ok: false as const, error: "Could not pay bonus." };
      }
    } else {
      const { data: updated, error } = await supabaseAdmin
        .from("referrals")
        .update({ status: "blocked" })
        .eq("id", data.id)
        .eq("status", "flagged")
        .select("id")
        .maybeSingle();
      if (error || !updated) return { ok: false as const, error: "Already reviewed." };
    }
    await audit(
      context.userId,
      data.approve ? "referral_approved" : "referral_rejected",
      "referral",
      data.id,
    );
    return { ok: true as const };
  });

export const listAuditLog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ action: z.string().max(60).optional().nullable() }).parse(d ?? {}),
  )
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
