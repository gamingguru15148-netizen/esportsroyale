import { z } from "zod";

export const PASSWORD_MESSAGE = "Password must be at least 8 characters and include a number.";
export const passwordSchema = z
  .string()
  .min(8, PASSWORD_MESSAGE)
  .max(72, "Password must be no more than 72 characters.")
  .regex(/[0-9]/, PASSWORD_MESSAGE);
