import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "my_wallet_history",
  title: "My wallet history",
  description: "List the signed-in player's latest 50 Royal Coins transactions.",
  inputSchema: {},
  annotations: { readOnlyHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    if (!ctx.isAuthenticated())
      return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    const { data, error } = await supabaseForUser(ctx)
      .from("wallet_transactions")
      .select("type, amount, description, created_at")
      .eq("user_id", ctx.getUserId() ?? "")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error)
      return { content: [{ type: "text", text: "Could not load history." }], isError: true };
    const items = (data ?? []).map((r) => ({
      type: String(r.type),
      amount: Number(r.amount),
      description: r.description ? String(r.description) : null,
      created_at: String(r.created_at),
    }));
    return {
      content: [{ type: "text", text: JSON.stringify(items) }],
      structuredContent: { items },
    };
  },
});
