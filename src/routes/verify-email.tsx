import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { CoinIcon } from "@/components/CoinIcon";
import { MailCheck, RefreshCw, ShieldAlert } from "lucide-react";
import { useProfile, useSession } from "@/hooks/useAuth";
import { sendVerificationEmail, confirmEmailVerified } from "@/lib/verification.functions";

export const Route = createFileRoute("/verify-email")({
  validateSearch: z.object({ confirmed: z.string().optional() }),
  head: () => ({
    meta: [
      { title: "Verify your email — Esports Royale" },
      {
        name: "description",
        content:
          "Confirm your email address to unlock deposits, withdrawals and rewards on Esports Royale.",
      },
      { property: "og:title", content: "Verify your email — Esports Royale" },
      { property: "og:description", content: "Confirm your email to unlock rewards." },
    ],
  }),
  component: VerifyEmailPage,
});

function VerifyEmailPage() {
  const { session, loading } = useSession();
  const { data: profile, isLoading: profileLoading } = useProfile();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const confirmRan = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  // Supabase returns link errors in the URL hash (e.g. expired one-time link)
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.includes("error")) {
      setExpired(true);
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  const runConfirm = useCallback(async () => {
    const res = await confirmEmailVerified({ data: undefined });
    if (!res.ok) {
      setExpired(true);
      toast.error(res.error);
      return;
    }
    await queryClient.invalidateQueries();
    toast.success("Email verified — welcome aboard!");
    navigate({ to: "/play", replace: true });
  }, [navigate, queryClient]);

  useEffect(() => {
    if (loading || !session || confirmRan.current) return;
    const isCallback =
      new URLSearchParams(window.location.search).get("confirmed") === "1" ||
      window.location.hash.includes("access_token");
    if (!isCallback) return;
    confirmRan.current = true;
    void runConfirm();
  }, [loading, session, runConfirm]);

  useEffect(() => {
    if (!loading && !session) navigate({ to: "/auth", replace: true });
  }, [loading, session, navigate]);

  useEffect(() => {
    if (profile?.email_verified) navigate({ to: "/play", replace: true });
  }, [profile?.email_verified, navigate]);

  async function onResend() {
    setBusy(true);
    try {
      const res = await sendVerificationEmail({
        data: { redirectTo: `${window.location.origin}/verify-email?confirmed=1` },
      });
      if (!res.ok) {
        toast.error(res.error);
        if (res.retryInMs) setCooldown(Math.ceil(res.retryInMs / 1000));
        return;
      }
      setExpired(false);
      setCooldown(60);
      toast.success("Verification email sent.");
    } catch {
      toast.error("Could not send the email. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-10">
      <div className="pointer-events-none absolute inset-0 bg-royale" />
      <div className="relative w-full max-w-md">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2">
          <CoinIcon className="h-9 w-9" />
          <span className="font-display text-xl font-black tracking-wide">ESPORTS ROYALE</span>
        </Link>

        <div className="glass-panel space-y-4 rounded-2xl p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/15 text-primary">
            <MailCheck className="h-7 w-7" />
          </div>
          <h1 className="font-display text-lg font-black tracking-wide">VERIFY YOUR EMAIL</h1>
          <p className="text-sm text-muted-foreground">
            We&apos;ve sent a verification link to{" "}
            <span className="font-semibold text-foreground">
              {profileLoading ? "your email" : (profile?.email ?? "your email")}
            </span>
            . Click it to activate your account.
          </p>
          <p className="text-xs text-muted-foreground">
            The link expires in 30 minutes. Check your spam folder if it hasn&apos;t arrived.
          </p>

          {expired && (
            <div className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-left text-xs text-destructive">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                That verification link has expired or was already used. Request a new one below.
              </span>
            </div>
          )}

          <Button
            variant="glow"
            className="w-full"
            onClick={onResend}
            disabled={busy || cooldown > 0}
          >
            <RefreshCw className="h-4 w-4" />
            {cooldown > 0 ? `Resend in ${cooldown}s` : busy ? "Sending…" : "Resend verification email"}
          </Button>

          <Button variant="outline" className="w-full" asChild>
            <Link to="/play">Continue browsing</Link>
          </Button>
        </div>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Deposits, withdrawals, referral bonuses and task rewards stay locked until your email is
          verified.
        </p>
      </div>
    </div>
  );
}
