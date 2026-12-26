import { z } from "zod";

export const LIVE_STREAM_URL_PATTERN = /^https?:\/\/[^\s]+$/i;

export interface LiveStreamSettings {
  isLive: boolean;
  url: string | null;
}

export type LiveStreamInput = z.infer<typeof liveStreamInputSchema>;

export const liveStreamInputSchema = z
  .object({
    isLive: z.boolean(),
    url: z
      .string()
      .trim()
      .max(2048, "Link is too long.")
      .optional()
      .nullable()
      .transform((value) => (value ? value : null)),
  })
  .superRefine((value, ctx) => {
    if (value.isLive && !value.url) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["url"],
        message: "Enter the live video link before going live.",
      });
      return;
    }
    if (value.url && !LIVE_STREAM_URL_PATTERN.test(value.url)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["url"],
        message: "Enter a full link starting with https://",
      });
    }
  });

export function liveStreamErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (/forbidden|only admins|not authorized|permission denied|unauthorized|jwt/i.test(message)) {
    return "You don't have permission to manage the live stream.";
  }
  return "Could not reach the server. Check your connection and try again.";
}
