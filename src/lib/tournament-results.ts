import { z } from "zod";

export const MAX_KILLS_PER_PLAYER = 500;
export const BOOYAH_BONUS_POINTS = 10;

export const playerResultSchema = z
  .object({
    entryId: z.string().uuid(),
    kills: z
      .number({ invalid_type_error: "Enter kills as a whole number." })
      .int("Kills must be a whole number.")
      .min(0, "Kills cannot be negative.")
      .max(MAX_KILLS_PER_PLAYER, `Kills cannot exceed ${MAX_KILLS_PER_PLAYER}.`),
    booyah: z.boolean({ invalid_type_error: "Choose Yes or No for Booyah." }),
  })
  .strict();

export const tournamentResultsSchema = z
  .object({
    tournamentId: z.string().uuid(),
    results: z.array(playerResultSchema).min(1, "There are no participants to save."),
    idempotencyKey: z.string().uuid("Missing result request id."),
  })
  .strict();

export type PlayerResultInput = z.infer<typeof playerResultSchema>;

export function calculateResultPoints(kills: number, booyah: boolean): number {
  const safeKills = Number.isFinite(kills) ? Math.max(0, Math.trunc(kills)) : 0;
  return safeKills + (booyah ? BOOYAH_BONUS_POINTS : 0);
}

export function summarizeResults(results: Array<{ kills: number; booyah: boolean }>): {
  totalPoints: number;
  totalWins: number;
  totalKills: number;
  totalBooyahs: number;
} {
  return results.reduce(
    (totals, result) => {
      totals.totalKills += result.kills;
      if (result.booyah) {
        totals.totalBooyahs += 1;
        totals.totalWins += 1;
      }
      totals.totalPoints += calculateResultPoints(result.kills, result.booyah);
      return totals;
    },
    { totalPoints: 0, totalWins: 0, totalKills: 0, totalBooyahs: 0 },
  );
}

export function parseKillsDraft(value: string): { value: number | null; error: string | null } {
  const trimmed = value.trim();
  if (!trimmed) return { value: null, error: "Enter kills (0 or more)." };
  if (!/^\d+$/.test(trimmed)) return { value: null, error: "Kills must be a whole number." };
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > MAX_KILLS_PER_PLAYER) {
    return { value: null, error: `Kills must be between 0 and ${MAX_KILLS_PER_PLAYER}.` };
  }
  return { value: parsed, error: null };
}

export function validateResultsDraft(
  participants: Array<{ entryId: string }>,
  draft: Record<string, { kills: string; booyah: boolean | null }>,
): { ok: boolean; errors: Record<string, { kills?: string; booyah?: string }> } {
  const errors: Record<string, { kills?: string; booyah?: string }> = {};
  for (const participant of participants) {
    const row = draft[participant.entryId];
    const rowErrors: { kills?: string; booyah?: string } = {};
    const kills = parseKillsDraft(row?.kills ?? "");
    if (kills.error) rowErrors.kills = kills.error;
    if (row?.booyah !== true && row?.booyah !== false) {
      rowErrors.booyah = "Choose Yes or No for Booyah.";
    }
    if (rowErrors.kills || rowErrors.booyah) errors[participant.entryId] = rowErrors;
  }
  return { ok: Object.keys(errors).length === 0, errors };
}
