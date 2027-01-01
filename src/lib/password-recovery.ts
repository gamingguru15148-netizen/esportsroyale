import { z } from "zod";

export const recoveryOtpSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit recovery code.");

export function passwordRecoveryError(search: string, hash: string): boolean {
  return [search, hash].some((value) => {
    const params = new URLSearchParams(value.replace(/^[?#]/, ""));
    return Boolean(
      params.get("error") || params.get("error_description") || params.get("error_code"),
    );
  });
}
