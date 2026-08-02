export type CookieConsent = {
  analytics: boolean;
  decidedAt: string;
};

const STORAGE_KEY = "esports-royale-cookie-consent";

export function readCookieConsent(): CookieConsent | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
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
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    /* storage unavailable — consent simply asks again next visit */
  }
  window.dispatchEvent(new CustomEvent("cookie-consent-changed", { detail: value }));
  return value;
}

export function clearCookieConsent() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent("cookie-consent-changed", { detail: null }));
}

/** Analytics/tracking may only run when the user explicitly accepted all cookies. */
export function analyticsAllowed() {
  return readCookieConsent()?.analytics === true;
}
