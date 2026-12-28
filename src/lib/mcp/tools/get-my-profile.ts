import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "get_my_profile",
  title: "Get my profile",
  description:
    "Show the signed-in player's username, Royal Coins balance, Free Fire UID and in-game name.",
  inputSchema: {},
  annotations: { readOnlyHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    if (!ctx.isAuthenticated())
      return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    const db = supabaseForUser(ctx);
    const { data, error } = await db
      .from("profiles")
      .select("username, coins, game_uid, game_name, referral_code, created_at")
      .eq("id", ctx.getUserId() ?? "")
      .maybeSingle();
    if (error || !data)
      return { content: [{ type: "text", text: "Profile not found." }], isError: true };
    const profile = {
      username: String(data.username),
      coins: Number(data.coins),
      game_uid: data.game_uid ?? null,
      game_name: data.game_name ?? null,
      referral_code: String(data.referral_code),
      created_at: String(data.created_at),
    };
    return {
      content: [{ type: "text", text: JSON.stringify(profile) }],
      structuredContent: { profile },
    };
  },
});
