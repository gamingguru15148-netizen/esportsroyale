import { auth, defineMcp } from "@lovable.dev/mcp-js";
import getMyProfile from "./tools/get-my-profile";
import listTournaments from "./tools/list-tournaments";
import myWalletHistory from "./tools/my-wallet-history";

// Vite inlines the stable ref; the published SUPABASE_URL may be a proxy.
const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "esports-royale",
  title: "Esports Royale",
  version: "0.1.0",
  instructions:
    "Tools for Esports Royale, a Free Fire tournament app: view your profile and Royal Coins, browse open tournaments and read your wallet history.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [getMyProfile, listTournaments, myWalletHistory],
});
