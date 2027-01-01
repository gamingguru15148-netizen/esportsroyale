import { test } from "node:test";
import { deepEqual, equal } from "node:assert/strict";
import { createProfileRecords, type RegistrationAdminClient } from "./registration";
import { passwordSchema } from "./password";
import { passwordRecoveryError, recoveryOtpSchema } from "./password-recovery";

test("password recovery requires exactly six numeric OTP digits", () => {
  for (const token of ["000000", "123456", " 123456 "]) {
    equal(recoveryOtpSchema.safeParse(token).success, true);
  }
  for (const token of ["", "12345", "1234567", "abcdef", "12345!"]) {
    equal(recoveryOtpSchema.safeParse(token).success, false);
  }
});

test("password recovery detects expired links in query strings and URL fragments", () => {
  equal(passwordRecoveryError("?error_description=expired", ""), true);
  equal(passwordRecoveryError("", "#error=access_denied&error_code=otp_expired"), true);
  equal(passwordRecoveryError("", "#type=recovery&access_token=test"), false);
  equal(passwordRecoveryError("", ""), false);
});
import {
  DEFAULT_PROFILE_RING_COLOR,
  GENDER_OPTIONS,
  PROFILE_RING_COLORS,
  formatStatNumber,
  formatWinRate,
  genderLabel,
  normalizeProfileGender,
  normalizeProfileRingColor,
  profileEditSchema,
  profileRingColorVariable,
  winRatePercent,
} from "./profile";

test("ring colors are eight distinct options with yellow as default", () => {
  equal(PROFILE_RING_COLORS.length, 8);
  equal(new Set(PROFILE_RING_COLORS.map((color) => color.id)).size, 8);
  deepEqual(
    PROFILE_RING_COLORS.map((color) => color.id),
    ["red", "cyan", "green", "yellow", "purple", "orange", "black", "white"],
  );
  equal(DEFAULT_PROFILE_RING_COLOR, "yellow");
});

test("unknown or missing ring colors fall back to yellow and legacy blue maps to cyan", () => {
  equal(normalizeProfileRingColor("purple"), "purple");
  equal(normalizeProfileRingColor("blue"), "cyan");
  equal(normalizeProfileRingColor("pink"), "yellow");
  equal(normalizeProfileRingColor(null), "yellow");
  equal(normalizeProfileRingColor(undefined), "yellow");
  equal(profileRingColorVariable("red"), "var(--profile-ring-red)");
  equal(profileRingColorVariable("cyan"), "var(--profile-ring-cyan)");
  equal(profileRingColorVariable("black"), "var(--profile-ring-black)");
  equal(profileRingColorVariable("white"), "var(--profile-ring-white)");
  equal(profileRingColorVariable("nope"), "var(--profile-ring-yellow)");
});

test("gender options map ids to readable labels and reject unknown values", () => {
  equal(GENDER_OPTIONS.length, 4);
  equal(genderLabel("male"), "Male");
  equal(genderLabel("female"), "Female");
  equal(genderLabel("other"), "Other");
  equal(genderLabel("prefer_not_to_say"), "Prefer not to say");
  equal(genderLabel("unknown"), null);
  equal(normalizeProfileGender(""), null);
  equal(normalizeProfileGender("female"), "female");
});

test("win rate handles zero matches, rounding and clamping", () => {
  equal(winRatePercent(0, 0), 0);
  equal(winRatePercent(4, 3), 75);
  equal(winRatePercent(3, 1), 33);
  equal(winRatePercent(3, 2), 67);
  equal(winRatePercent(5, 9), 100);
  equal(formatWinRate(0, 0), "0%");
  equal(formatWinRate(8, 6), "75%");
});

test("profile edit schema accepts valid gender and ring color", () => {
  const parsed = profileEditSchema.safeParse({ gender: "female", ringColor: "orange" });
  equal(parsed.success, true);
  equal(profileEditSchema.safeParse({ gender: null, ringColor: "yellow" }).success, true);
  equal(profileEditSchema.safeParse({ gender: "male", ringColor: "pink" }).success, false);
  equal(profileEditSchema.safeParse({ gender: "robot", ringColor: "blue" }).success, false);
  equal(profileEditSchema.safeParse({ ringColor: "cyan" }).success, true);
  equal(profileEditSchema.safeParse({ ringColor: "black" }).success, true);
  equal(profileEditSchema.safeParse({ ringColor: "white" }).success, true);
  equal(profileEditSchema.safeParse({ ringColor: "blue" }).success, false);
});

test("stat numbers use Indian grouping and never go negative", () => {
  equal(formatStatNumber(1234567), "12,34,567");
  equal(formatStatNumber(-5), "0");
  equal(formatStatNumber(null), "0");
});

function fakeRegistrationClient(profileError: { code?: string } | null = null) {
  const inserts: { table: string; values: Record<string, unknown> }[] = [];
  const client: RegistrationAdminClient = {
    from(table) {
      return {
        insert(values) {
          inserts.push({ table, values });
          return Promise.resolve({ error: table === "profiles" ? profileError : null });
        },
      };
    },
  };
  return { client, inserts };
}

test("registration creates profile, role and referral rows directly", async () => {
  const { client, inserts } = fakeRegistrationClient();
  const result = await createProfileRecords(client, {
    userId: "user-1",
    username: "giyu12",
    email: "new@example.com",
    phone: "+918920829781",
    referralCode: "GIYU1212345678",
    referredBy: "referrer-1",
  });
  deepEqual(result, { ok: true });
  deepEqual(
    inserts.map((entry) => entry.table),
    ["profiles", "user_roles", "referrals"],
  );
  equal(inserts[0].values.id, "user-1");
  equal(inserts[0].values.username, "giyu12");
  equal(inserts[0].values.email, "new@example.com");
  equal(inserts[0].values.phone, "+918920829781");
  equal(inserts[0].values.referral_code, "GIYU1212345678");
  equal(inserts[0].values.referred_by, "referrer-1");
  equal(typeof inserts[0].values.last_login_at, "string");
  deepEqual(inserts[1].values, { user_id: "user-1", role: "user" });
  deepEqual(inserts[2].values, {
    referrer_id: "referrer-1",
    referred_id: "user-1",
    status: "pending",
  });
});

test("registration skips referrals without a code and reports profile errors", async () => {
  const { client, inserts } = fakeRegistrationClient();
  const ok = await createProfileRecords(client, {
    userId: "user-2",
    username: "solo",
    email: "solo@example.com",
    phone: "+919999999999",
    referralCode: "SOLO12345678",
    referredBy: null,
  });
  deepEqual(ok, { ok: true });
  deepEqual(
    inserts.map((entry) => entry.table),
    ["profiles", "user_roles"],
  );
  equal(inserts[0].values.referred_by, null);

  const failing = fakeRegistrationClient({ code: "23505" });
  const result = await createProfileRecords(failing.client, {
    userId: "user-3",
    username: "taken",
    email: "taken@example.com",
    phone: "+918888888888",
    referralCode: "TAKEN12345678",
    referredBy: null,
  });
  deepEqual(result, { ok: false, code: "23505", table: "profiles" });
  deepEqual(
    failing.inserts.map((entry) => entry.table),
    ["profiles"],
  );
});

test("registration password accepts any 6+ character password", () => {
  for (const password of ["123456", "!!!!!!", "abcdef"]) {
    const result = passwordSchema.safeParse(password);
    equal(result.success, true);
  }
  equal(passwordSchema.safeParse("12345").success, false);
});
