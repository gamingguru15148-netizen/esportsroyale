import { z } from "zod";

export const tournamentInputSchema = z.object({
  id: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(2).max(80),
  game: z.string().trim().min(2).max(40),
  map: z.string().trim().max(40).optional().nullable(),
  mode: z.enum(["BR", "CS", "LW"]),
  entry_fee: z.number().int().min(0).max(100000),
  prize_pool: z.number().int().min(0).max(1000000),
  per_kill: z.number().int().min(0).max(10000),
  total_slots: z.number().int().min(2).max(1000),
  start_time: z.string().datetime({ offset: true }),
  room_id: z.string().trim().max(40).optional().nullable(),
  room_password: z.string().trim().max(40).optional().nullable(),
  release_at: z.string().datetime({ offset: true }).optional().nullable(),
  status: z.enum(["upcoming", "live", "completed", "cancelled"]),
  registration_closes_at: z.string().datetime({ offset: true }).optional().nullable(),
});

export function tournamentValues(input: z.infer<typeof tournamentInputSchema>) {
  const { id, room_id, room_password, release_at, ...fields } = input;
  return {
    id: id ?? null,
    tournament: {
      ...fields,
      registration_closes_at: fields.registration_closes_at ?? fields.start_time,
    },
    room: {
      room_id: room_id || null,
      room_password: room_password || null,
      release_at:
        release_at ?? new Date(Date.parse(fields.start_time) - 15 * 60 * 1000).toISOString(),
    },
  };
}
