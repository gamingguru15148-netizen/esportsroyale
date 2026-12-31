type InsertResult = { error: { code?: string; message?: string } | null };
type InsertBuilder = PromiseLike<InsertResult>;
type TableApi = { insert: (values: Record<string, unknown>) => InsertBuilder };

export type RegistrationAdminClient = {
  from: (table: string) => TableApi;
};

export type ProfileRegistrationInput = {
  userId: string;
  username: string;
  email: string;
  phone: string;
  referralCode: string;
  referredBy: string | null;
};

export type ProfileRegistrationResult =
  | { ok: true }
  | { ok: false; code: string | null; table: "profiles" | "user_roles" | "referrals" };

export async function createProfileRecords(
  client: RegistrationAdminClient,
  input: ProfileRegistrationInput,
): Promise<ProfileRegistrationResult> {
  const profile = await client.from("profiles").insert({
    id: input.userId,
    username: input.username,
    email: input.email,
    phone: input.phone,
    referral_code: input.referralCode,
    referred_by: input.referredBy,
    last_login_at: new Date().toISOString(),
  });
  if (profile.error) return { ok: false, code: profile.error.code ?? null, table: "profiles" };

  const role = await client.from("user_roles").insert({ user_id: input.userId, role: "user" });
  if (role.error) return { ok: false, code: role.error.code ?? null, table: "user_roles" };

  if (input.referredBy) {
    const referral = await client.from("referrals").insert({
      referrer_id: input.referredBy,
      referred_id: input.userId,
      status: "pending",
    });
    if (referral.error) {
      return { ok: false, code: referral.error.code ?? null, table: "referrals" };
    }
  }

  return { ok: true };
}
