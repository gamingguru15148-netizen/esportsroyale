export const DEPOSIT_SCREENSHOT_BUCKET = "deposit-screenshots";
export const MAX_DEPOSIT_SCREENSHOT_BYTES = 5 * 1024 * 1024;

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function depositScreenshotError(file: { type: string; size: number }): string | null {
  if (!MIME_EXTENSIONS[file.type]) return "Upload a PNG, JPG or WEBP screenshot of your payment.";
  if (file.size <= 0) return "That screenshot file is empty. Choose another one.";
  if (file.size > MAX_DEPOSIT_SCREENSHOT_BYTES) return "Screenshot must be under 5 MB.";
  return null;
}

export function depositScreenshotPath(
  userId: string,
  file: { type: string },
  nonce = Math.random().toString(36).slice(2, 10),
): string {
  const ext = MIME_EXTENSIONS[file.type] ?? "jpg";
  return `${userId}/${Date.now()}-${nonce}.${ext}`;
}

export function isValidDepositScreenshotPath(path: string, userId?: string): boolean {
  const match = /^([0-9a-f-]{36})\/([A-Za-z0-9._-]+)\.(jpg|jpeg|png|webp)$/i.exec(path);
  if (!match) return false;
  if (userId && match[1].toLowerCase() !== userId.toLowerCase()) return false;
  return true;
}
