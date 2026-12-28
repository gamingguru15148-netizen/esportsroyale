export const AVATAR_BUCKET = "avatars";
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_OUTPUT_SIZE = 512;
export const AVATAR_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export type AvatarMimeType = (typeof AVATAR_MIME_TYPES)[number];

export type AvatarFileCheck = { ok: true; mime: AvatarMimeType } | { ok: false; message: string };

export function validateAvatarFile(file: { type: string; size: number }): AvatarFileCheck {
  const mime = (file.type || "").toLowerCase();
  if (!AVATAR_MIME_TYPES.includes(mime as AvatarMimeType)) {
    return { ok: false, message: "Please choose a JPG, PNG or WebP image." };
  }
  if (file.size <= 0) {
    return { ok: false, message: "That file looks empty. Choose a different image." };
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return { ok: false, message: "That image is larger than 2 MB. Choose a smaller file." };
  }
  return { ok: true, mime: mime as AvatarMimeType };
}

export function avatarInitial(name?: string | null): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "P";
  return Array.from(trimmed)[0]!.toUpperCase();
}

export function avatarExtension(mime: string): string {
  if (mime === "image/webp") return "webp";
  if (mime === "image/png") return "png";
  return "jpg";
}

export function avatarObjectPath(userId: string, stamp: number, mime = "image/webp"): string {
  return `${userId}/avatar-${stamp}.${avatarExtension(mime)}`;
}

export function isOwnAvatarPath(
  path: string | null | undefined,
  userId: string | null | undefined,
): boolean {
  return Boolean(path && userId && path.startsWith(`${userId}/`));
}

export function isDirectAvatarUrl(value: string): boolean {
  return /^(https?:|blob:|data:)/i.test(value);
}

export function friendlyAvatarError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (/payload too large|exceeded the maximum|too large|file size/i.test(message)) {
    return "That image is larger than 2 MB. Choose a smaller file.";
  }
  if (/mime|content[ -]?type/i.test(message)) {
    return "Please choose a JPG, PNG or WebP image.";
  }
  if (/row-level security|not authorized|permission denied|unauthorized|jwt/i.test(message)) {
    return "We couldn't verify your account. Log in again and retry the upload.";
  }
  if (/bucket.*not found|not found/i.test(message)) {
    return "Photo storage isn't available right now. Please try again later.";
  }
  if (/network|fetch|timeout|offline/i.test(message)) {
    return "Check your internet connection and try again.";
  }
  return "Couldn't upload your photo right now. Please try again.";
}
