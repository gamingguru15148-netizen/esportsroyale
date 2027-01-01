import { z } from "zod";

export const PASSWORD_MESSAGE = "Password must be at least 6 characters.";
export const passwordSchema = z
  .string()
  .min(6, PASSWORD_MESSAGE)
  .max(72, "Password must be no more than 72 characters.");
