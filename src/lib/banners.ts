import { z } from "zod";

export const BANNER_BUCKET = "banners";
export const BANNER_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const BANNER_OUTPUT_WIDTH = 1600;
export const BANNER_OUTPUT_HEIGHT = 900;
export const BANNER_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export interface Banner {
  id: string;
  image_url: string;
  title: string;
  cta_text: string | null;
  cta_link: string | null;
  display_order: number;
  is_active: boolean;
  start_date: string | null;
  end_date: string | null;
  created_at: string;
  updated_at: string;
}

export type PublicBanner = Pick<
  Banner,
  | "id"
  | "image_url"
  | "title"
  | "cta_text"
  | "cta_link"
  | "display_order"
  | "is_active"
  | "start_date"
  | "end_date"
  | "created_at"
>;

export interface BannerInput {
  id?: string | null;
  image_url: string;
  title: string;
  cta_text?: string | null;
  cta_link?: string | null;
  display_order: number;
  is_active: boolean;
  start_date?: string | null;
  end_date?: string | null;
}

export function isValidCtaLink(link: string): boolean {
  const value = link.trim();
  if (!value || /\s/.test(value)) return false;
  if (value.startsWith("/")) return !value.startsWith("//");
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function isExternalCtaLink(link: string): boolean {
  return /^https?:\/\//i.test(link.trim());
}

export function isValidImageUrl(url: string): boolean {
  const value = url.trim();
  if (!value || /\s/.test(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function isBannerLive(
  banner: Pick<Banner, "is_active" | "start_date" | "end_date">,
  now = Date.now(),
) {
  if (!banner.is_active) return false;
  if (banner.start_date && Date.parse(banner.start_date) > now) return false;
  if (banner.end_date && Date.parse(banner.end_date) < now) return false;
  return true;
}

export function filterActiveBanners<
  T extends Pick<Banner, "is_active" | "start_date" | "end_date" | "display_order" | "created_at">,
>(banners: T[], now = Date.now()): T[] {
  return banners
    .filter((banner) => isBannerLive(banner, now))
    .sort((a, b) => a.display_order - b.display_order || a.created_at.localeCompare(b.created_at));
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((value) => (value ? value : null));

export const bannerInputSchema = z
  .object({
    id: z.string().uuid().optional().nullable(),
    image_url: z
      .string()
      .trim()
      .min(1, "Upload a banner image.")
      .max(2048)
      .refine(isValidImageUrl, "Banner image URL is invalid."),
    title: z
      .string()
      .trim()
      .min(1, "Enter a title.")
      .max(120, "Keep the title under 120 characters."),
    cta_text: optionalText(40),
    cta_link: optionalText(500),
    display_order: z.number().int().min(0, "Order must be 0 or higher.").max(9999),
    is_active: z.boolean(),
    start_date: z.string().datetime({ offset: true }).optional().nullable(),
    end_date: z.string().datetime({ offset: true }).optional().nullable(),
  })
  .superRefine((value, ctx) => {
    if (Boolean(value.cta_text) !== Boolean(value.cta_link)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [value.cta_text ? "cta_link" : "cta_text"],
        message: "Add both CTA text and a CTA link, or leave both blank.",
      });
    }
    if (value.cta_link && !isValidCtaLink(value.cta_link)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cta_link"],
        message: "Use a path like /play/tournaments or a full https:// link.",
      });
    }
    if (
      value.start_date &&
      value.end_date &&
      Date.parse(value.end_date) < Date.parse(value.start_date)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["end_date"],
        message: "End date must be after the start date.",
      });
    }
  });

export function bannerErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (
    /forbidden|row-level security|not authorized|permission denied|unauthorized|jwt/i.test(message)
  ) {
    return "You don't have permission to manage banners.";
  }
  if (/bucket|mime|payload|too large|exceeded/i.test(message)) {
    return "That image could not be uploaded. Use a JPG, PNG or WebP under 10 MB.";
  }
  if (/fetch|network/i.test(message)) {
    return "Connection problem. Check your internet and try again.";
  }
  return "Something went wrong. Please try again.";
}

export function bannerStoragePathFromUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const marker = `/storage/v1/object/public/${BANNER_BUCKET}/`;
    const index = parsed.pathname.indexOf(marker);
    if (index === -1) return null;
    return decodeURIComponent(parsed.pathname.slice(index + marker.length));
  } catch {
    return null;
  }
}

export function toDateTimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export function fromDateTimeLocalValue(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function bannerStatus(
  banner: Pick<Banner, "is_active" | "start_date" | "end_date">,
  now = Date.now(),
): "Live" | "Scheduled" | "Expired" | "Paused" {
  if (!banner.is_active) return "Paused";
  if (banner.start_date && Date.parse(banner.start_date) > now) return "Scheduled";
  if (banner.end_date && Date.parse(banner.end_date) < now) return "Expired";
  return "Live";
}
