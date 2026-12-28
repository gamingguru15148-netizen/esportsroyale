import { z } from "zod";
import { passwordSchema } from "./password";

export const gameIdentitySchema = z.object({
  gameUid: z
    .string()
    .trim()
    .regex(/^[0-9]{6,15}$/, "Game UID must contain 6 to 15 digits."),
  gameName: z
    .string()
    .trim()
    .min(2, "In-game name must be 2 to 20 characters.")
    .max(20, "In-game name must be 2 to 20 characters."),
});
export const registrationSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Username must be 3 to 20 characters.")
    .max(20, "Username must be 3 to 20 characters.")
    .regex(/^[a-z0-9]+$/, "Use only lowercase letters and numbers."),
  email: z.string().trim().email("Enter a valid email address.").max(120),
  phone: z
    .string()
    .trim()
    .regex(/^(?:\+91)?[6-9][0-9]{9}$/, "Enter a valid 10-digit Indian mobile number."),
  password: passwordSchema,
  referralCode: z
    .string()
    .trim()
    .max(20, "Referral code must be no more than 20 characters.")
    .optional()
    .nullable(),
  termsAccepted: z.literal(true, {
    errorMap: () => ({ message: "Please accept the Terms & Conditions to continue." }),
  }),
});
export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, "Enter your phone number, email or username.")
    .max(120)
    .refine(
      (v) =>
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ||
        /^(?:\+91|91)?[6-9][0-9]{9}$/.test(v) ||
        /^[a-zA-Z0-9]{3,20}$/.test(v),
      "Enter a valid phone number, email or username.",
    ),
  password: z.string().min(1, "Enter your password.").max(72),
});
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}
export function friendlyError(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? "Please check your details.";
  return "Something went wrong. Please try again.";
}
export function hasGameIdentity(
  profile: { game_uid: string | null; game_name: string | null } | null | undefined,
) {
  return Boolean(profile?.game_uid?.trim() && profile?.game_name?.trim());
}
