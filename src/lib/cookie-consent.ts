export type CookieConsent = {
  analytics: boolean;
  decidedAt: string;
};

const STORAGE_KEY = "esports-royale-cookie-consent";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 180; // 180 days

function readRaw(): string | null {
  if (typeof document !== "undefined") {
    const match = document.cookie
      .split("; ")
      .find((row) => row.startsWith(`${STORAGE_KEY}=`));
    if (match) {
      try {
        return decodeURIComponent(match.slice(STORAGE_KEY.length + 1));
      } catch {
        /* fall through to localStorage */
      }
    }
  }
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeRaw(raw: string | null) {
  if (typeof document !== "undefined") {
    document.cookie =
      raw === null
        ? `${STORAGE_KEY}=; path=/; max-age=0; SameSite=Lax`
        : `${STORAGE_KEY}=${encodeURIComponent(raw)}; path=/; max-age=${COOKIE_MAX_AGE}; SameSite=Lax`;
  }
  try {
    if (raw === null) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, raw);
  } catch {
    /* storage unavailable — the cookie above still carries the choice */
  }
}

export function readCookieConsent(): CookieConsent | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = readRaw();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CookieConsent;
    if (typeof parsed?.analytics !== "boolean") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCookieConsent(analytics: boolean): CookieConsent {
  const value: CookieConsent = { analytics, decidedAt: new Date().toISOString() };
  writeRaw(JSON.stringify(value));
  window.dispatchEvent(new CustomEvent("cookie-consent-changed", { detail: value }));
  return value;
}

export function clearCookieConsent() {
  writeRaw(null);
  window.dispatchEvent(new CustomEvent("cookie-consent-changed", { detail: null }));
}

/** Analytics/tracking may only run when the user explicitly accepted all cookies. */
export function analyticsAllowed() {
  return readCookieConsent()?.analytics === true;
}
