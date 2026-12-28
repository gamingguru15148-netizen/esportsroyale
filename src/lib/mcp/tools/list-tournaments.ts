import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_tournaments",
  title: "List tournaments",
  description:
    "List upcoming and live Free Fire tournaments with mode, entry fee, prize pool, slots and start time.",
  inputSchema: { mode: z.enum(["BR", "CS", "LW"]).optional().describe("Filter by game mode.") },
  annotations: { readOnlyHint: true, openWorldHint: false },
  handler: async ({ mode }, ctx) => {
    if (!ctx.isAuthenticated())
      return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    let q = supabaseForUser(ctx)
      .from("tournaments")
      .select("id, title, mode, entry_fee, prize_pool, total_slots, start_time, status")
      .in("status", ["upcoming", "live"])
      .order("start_time", { ascending: true })
      .limit(50);
    if (mode) q = q.eq("mode", mode);
    const { data, error } = await q;
    if (error)
      return { content: [{ type: "text", text: "Could not load tournaments." }], isError: true };
    const tournaments = (data ?? []).map((t) => ({
      id: String(t.id),
      title: String(t.title),
      mode: String(t.mode ?? ""),
      entry_fee: Number(t.entry_fee),
      prize_pool: Number(t.prize_pool),
      total_slots: Number(t.total_slots),
      start_time: String(t.start_time),
      status: String(t.status),
    }));
    return {
      content: [{ type: "text", text: JSON.stringify(tournaments) }],
      structuredContent: { tournaments },
    };
  },
});
