import { z } from "zod";

export const SOCIAL_PLATFORMS = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "instagram", label: "Instagram" },
  { value: "youtube", label: "YouTube" },
  { value: "telegram", label: "Telegram" },
  { value: "discord", label: "Discord" },
  { value: "facebook", label: "Facebook" },
  { value: "x", label: "X (Twitter)" },
  { value: "website", label: "Website" },
  { value: "other", label: "Other" },
] as const;

export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number]["value"];

const platformValues = SOCIAL_PLATFORMS.map((platform) => platform.value) as [
  SocialPlatform,
  ...SocialPlatform[],
];

export const SOCIAL_LINK_URL_PATTERN = /^https?:\/\/[^\s]+$/i;

export interface SocialLink {
  id: string;
  platform: SocialPlatform;
  label: string;
  subtitle: string | null;
  url: string;
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type SocialLinkInput = z.infer<typeof socialLinkInputSchema>;

export const socialLinkInputSchema = z.object({
  id: z.string().uuid().optional().nullable(),
  platform: z.enum(platformValues, {
    errorMap: () => ({ message: "Choose a platform." }),
  }),
  label: z.string().trim().min(1, "Enter a label.").max(60, "Keep the label under 60 characters."),
  subtitle: z
    .string()
    .trim()
    .max(120, "Keep the subtitle under 120 characters.")
    .optional()
    .nullable()
    .transform((value) => (value ? value : null)),
  url: z
    .string()
    .trim()
    .min(8, "Enter the full link.")
    .max(2048, "Link is too long.")
    .refine(
      (value) => SOCIAL_LINK_URL_PATTERN.test(value),
      "Enter a full link starting with https://",
    ),
  display_order: z
    .number({ invalid_type_error: "Enter a display order." })
    .int("Use a whole number for the display order.")
    .min(0, "Display order cannot be negative.")
    .max(9999, "Display order is too large."),
  is_active: z.boolean().default(true),
});

export function platformLabel(platform: string): string {
  return SOCIAL_PLATFORMS.find((item) => item.value === platform)?.label ?? "Other";
}

export function sortSocialLinks<T extends Pick<SocialLink, "display_order" | "created_at">>(
  links: T[],
): T[] {
  return [...links].sort(
    (a, b) =>
      a.display_order - b.display_order || Date.parse(a.created_at) - Date.parse(b.created_at),
  );
}

export function filterActiveSocialLinks(links: SocialLink[]): SocialLink[] {
  return sortSocialLinks(links.filter((link) => link.is_active));
}

export function socialLinkErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (/forbidden|only admins|not authorized|permission denied|unauthorized|jwt/i.test(message)) {
    return "You don't have permission to manage social links.";
  }
  return "Could not reach the server. Check your connection and try again.";
}
