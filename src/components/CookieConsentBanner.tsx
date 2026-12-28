import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/button";
import { readCookieConsent, saveCookieConsent } from "@/lib/cookie-consent";

export function CookieConsentBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const sync = () => setVisible(readCookieConsent() === null);
    sync();
    window.addEventListener("cookie-consent-changed", sync);
    return () => window.removeEventListener("cookie-consent-changed", sync);
  }, []);

  if (!visible) return null;

  function decide(analytics: boolean) {
    saveCookieConsent(analytics);
    setVisible(false);
  }

  return (
    <div className="relative z-40 px-3 pt-3 sm:px-4">
      <div className="glass-panel mx-auto flex max-w-3xl flex-col gap-3 rounded-xl p-3 ring-1 ring-inset ring-[#65AFFF]/25 sm:flex-row sm:items-center">
        <Cookie className="hidden h-5 w-5 shrink-0 text-primary sm:block" />
        <p className="flex-1 text-xs leading-relaxed text-muted-foreground">
          We use cookies to keep you logged in and understand how the app is used. See our{" "}
          <Link to="/privacy-policy" className="text-primary underline">
            Privacy Policy
          </Link>{" "}
          for details.
        </p>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            className="min-h-11 flex-1 text-xs"
            onClick={() => decide(false)}
          >
            Only Necessary
          </Button>
          <Button
            size="sm"
            variant="glow"
            className="min-h-11 flex-1 text-xs"
            onClick={() => decide(true)}
          >
            Accept All
          </Button>
        </div>
      </div>
    </div>
  );
}
