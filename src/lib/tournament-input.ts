import { z } from "zod";

const TEAM_MODE_LABELS = { solo: "Solo", duo: "Duo", squad: "Squad" } as const;
const MATCH_TYPE_LABELS = { survival: "Survival", per_kill: "Per Kill", custom: "Custom" } as const;

export type TeamModeKey = keyof typeof TEAM_MODE_LABELS;
export type MatchTypeKey = keyof typeof MATCH_TYPE_LABELS;

export function generateTournamentTitle(input: {
  team_mode: TeamModeKey;
  match_type: MatchTypeKey;
  custom_description?: string | null;
}): string {
  const mode = TEAM_MODE_LABELS[input.team_mode];
  if (input.match_type === "custom") {
    const custom = (input.custom_description ?? "").trim();
    if (!custom) return `${mode} Custom`;
    return `${mode} ${custom}`.slice(0, 80).trimEnd();
  }
  return `${mode} ${MATCH_TYPE_LABELS[input.match_type]}`;
}

export function calculateTournamentPrizePool(input: {
  match_type: MatchTypeKey;
  survival_payouts: Array<{ rank: number; prize: number }>;
  per_kill: number;
  total_slots: number;
}): number {
  if (input.match_type === "survival") {
    return input.survival_payouts.reduce((sum, payout) => sum + payout.prize, 0);
  }
  if (input.match_type === "per_kill") {
    return input.per_kill * input.total_slots;
  }
  return 0;
}

const baseTournamentInputSchema = z.object({
  id: z.string().uuid().optional().nullable(),
  title: z.string().trim().max(80).optional().nullable(),
  game: z.string().trim().min(2).max(40),
  map: z.string().trim().max(40).optional().nullable(),
  mode: z.enum(["BR", "CS", "LW"]).optional().default("BR"),
  team_mode: z.enum(["solo", "duo", "squad"]).default("squad"),
  match_type: z.enum(["per_kill", "survival", "custom"]).default("per_kill"),
  survival_payouts: z
    .array(
      z.object({
        rank: z.number().int().min(1).max(100),
        prize: z.number().int().min(0).max(1000000),
      }),
    )
    .max(10)
    .default([]),
  custom_description: z.string().trim().max(500).optional().nullable(),
  entry_fee: z.number().int().min(1).max(100000),
  prize_pool: z.number().int().min(0).max(1000000).optional(),
  per_kill: z.number().int().min(0).max(10000).default(0),
  total_slots: z.number().int().min(2).max(1000),
  start_time: z.string().datetime({ offset: true }),
  room_id: z.string().trim().max(40).optional().nullable(),
  room_password: z.string().trim().max(40).optional().nullable(),
  release_at: z.string().datetime({ offset: true }).optional().nullable(),
  status: z.enum(["upcoming", "live", "completed", "cancelled"]),
  registration_closes_at: z.string().datetime({ offset: true }).optional().nullable(),
  rules: z.string().trim().max(2000).optional().nullable(),
});

export const tournamentInputSchema = baseTournamentInputSchema.superRefine((value, ctx) => {
  if (value.registration_closes_at) {
    if (Date.parse(value.registration_closes_at) >= Date.parse(value.start_time)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["registration_closes_at"],
        message: "Registration must close before the tournament starts.",
      });
    }
  }

  if (value.match_type === "survival") {
    if (value.survival_payouts.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["survival_payouts"],
        message: "Add at least one prize rank for a Survival match.",
      });
      return;
    }
    const ranks = value.survival_payouts.map((payout) => payout.rank);
    const validRanks = ranks.every((rank, index) => rank === index + 1);
    if (!validRanks) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["survival_payouts"],
        message: "Ranks must be numbered 1 through the top rank count.",
      });
    }
    if (value.survival_payouts.some((payout) => payout.prize <= 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["survival_payouts"],
        message: "Every Survival rank needs a prize above zero.",
      });
    }
  }

  if (value.match_type === "per_kill" && value.per_kill <= 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["per_kill"],
      message: "Enter a price per kill above zero.",
    });
  }

  if (value.match_type === "custom" && !(value.custom_description ?? "").trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["custom_description"],
      message: "Describe the custom match before saving.",
    });
  }
});

export function tournamentValues(input: z.infer<typeof baseTournamentInputSchema>) {
  const { id, room_id, room_password, release_at, ...fields } = input;
  const team_mode = fields.team_mode;
  const match_type = fields.match_type;
  const survival_payouts =
    match_type === "survival"
      ? [...fields.survival_payouts].sort((a, b) => a.rank - b.rank)
      : [];
  const custom_description = fields.custom_description?.trim() || null;
  const title =
    fields.title?.trim() || generateTournamentTitle({ team_mode, match_type, custom_description });
  return {
    id: id ?? null,
    tournament: {
      ...fields,
      title,
      team_mode,
      match_type,
      survival_payouts,
      custom_description,
      prize_pool: calculateTournamentPrizePool({
        match_type,
        survival_payouts,
        per_kill: fields.per_kill,
        total_slots: fields.total_slots,
      }),
      registration_closes_at: fields.registration_closes_at ?? fields.start_time,
      rules: fields.rules?.trim() || null,
    },
    room: {
      room_id: room_id || null,
      room_password: room_password || null,
      release_at:
        release_at ?? new Date(Date.parse(fields.start_time) - 15 * 60 * 1000).toISOString(),
    },
  };
}
