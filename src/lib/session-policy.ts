export const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_EXPIRED = "Your session expired, please log in again.";
export function sessionExpired(lastLogin: string | null | undefined, now = Date.now()) {
  if (!lastLogin) return true;
  const time = Date.parse(lastLogin);
  return !Number.isFinite(time) || now >= time + SESSION_MS;
}
