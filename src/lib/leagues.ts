import { z } from "zod";
import { isValidImageUrl } from "./banners";

export interface League {
  id: string;
  name: string;
  season: string;
  banner_image_url: string | null;
  description: string | null;
  entry_rule: string;
  prize_pool: number;
  start_date: string;
  end_date: string;
  created_at: string;
  updated_at: string;
}

export interface LeagueTournament {
  league_id: string;
  tournament_id: string;
  position: number;
  created_at: string;
}

export type LeagueInput = z.infer<typeof leagueInputSchema>;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((value) => (value ? value : null));

export const leagueInputSchema = z
  .object({
    id: z.string().uuid().optional().nullable(),
    name: z
      .string()
      .trim()
      .min(2, "Enter a league name of at least 2 characters.")
      .max(120, "Keep the league name under 120 characters."),
    season: z
      .string()
      .trim()
      .min(1, "Enter the season.")
      .max(60, "Keep the season under 60 characters."),
    banner_image_url: z
      .string()
      .trim()
      .max(2048, "Banner image URL is too long.")
      .optional()
      .nullable()
      .transform((value) => (value ? value : null))
      .refine((value) => value === null || isValidImageUrl(value), "Banner image URL is invalid."),
    description: optionalText(2000),
    entry_rule: z
      .string()
      .trim()
      .min(3, "Enter the entry rule.")
      .max(500, "Keep the entry rule under 500 characters."),
    prize_pool: z
      .number({ invalid_type_error: "Enter a prize pool amount." })
      .int("Use a whole number for the prize pool.")
      .min(0, "Prize pool cannot be negative.")
      .max(100000000, "Prize pool is too large."),
    start_date: z.string().datetime({ offset: true, message: "Choose a valid start date." }),
    end_date: z.string().datetime({ offset: true, message: "Choose a valid end date." }),
    tournament_ids: z
      .array(z.string().uuid("Tournament id is invalid."))
      .max(100, "A league can include up to 100 tournaments.")
      .default([])
      .refine((ids) => new Set(ids).size === ids.length, "A tournament can only be added once."),
  })
  .superRefine((value, ctx) => {
    if (Date.parse(value.end_date) <= Date.parse(value.start_date)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["end_date"],
        message: "End date must be after the start date.",
      });
    }
  });

export function leagueErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (/forbidden|only admins|not authorized|permission denied/i.test(message)) {
    return "You don't have permission to manage leagues.";
  }
  if (/fetch|network/i.test(message)) {
    return "Connection problem. Check your internet and try again.";
  }
  return "Something went wrong. Please try again.";
}

export function sortLeagues(leagues: League[]): League[] {
  return [...leagues].sort(
    (a, b) => Date.parse(b.start_date) - Date.parse(a.start_date) || a.name.localeCompare(b.name),
  );
}
