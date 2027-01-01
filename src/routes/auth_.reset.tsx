import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/PasswordInput";
import { BrandLogo } from "@/components/BrandLogo";
import { passwordSchema } from "@/lib/password";
import { recoveryOtpSchema } from "@/lib/password-recovery";
import { friendlyError } from "@/lib/account-validation";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth_/reset")({
  head: () => ({
    meta: [{ title: "Reset password — Esports Royale" }],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<"email" | "otp" | "new">("email");
  const [email, setEmail] = useState("");
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(0);
  const resendSeconds = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    setReady(true);
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function sendCode() {
    if (busy || !ready || (step === "otp" && Date.now() < resendAt)) return;
    const value = step === "otp" ? recoveryEmail : email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError("Enter a valid email address.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(value);
      if (error) {
        setError(friendlyError(error));
        return;
      }
      setRecoveryEmail(value);
      setOtp("");
      setResendAt(Date.now() + 60000);
      setNow(Date.now());
      setStep("otp");
      toast.success("If an account exists for this email, a recovery code has been sent.");
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !ready) return;
    if (step === "email") {
      await sendCode();
      return;
    }
    const parsed =
      step === "otp" ? recoveryOtpSchema.safeParse(otp) : passwordSchema.safeParse(newPassword);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setError("");
    setBusy(true);
    try {
      if (step === "otp") {
        const { data, error } = await supabase.auth.verifyOtp({
          email: recoveryEmail,
          token: parsed.data,
          type: "recovery",
        });
        if (error || !data.session) {
          setError("That code is invalid or expired. Try again or request a new code.");
          return;
        }
        setOtp("");
        setStep("new");
      } else {
        const { error } = await supabase.auth.updateUser({ password: parsed.data });
        if (error) {
          setError(friendlyError(error));
          return;
        }
        toast.success("Password updated.");
        navigate({ to: "/profile" });
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-screen">
      <div className="pointer-events-none absolute inset-0 bg-royale" />
      <div className="relative flex min-h-screen items-center justify-center px-4 pb-44 pt-8">
        <div className="w-full max-w-md">
          <Link to="/" className="mb-7 flex flex-col items-center gap-2">
            <BrandLogo className="h-16 w-16" />
            <span className="font-display text-xl font-black uppercase tracking-[0.18em] text-foreground">
              Esports Royale
            </span>
            <span className="font-display text-xs font-bold uppercase tracking-[0.28em] text-accent">
              Experience the Royal
            </span>
          </Link>
          <div className="panel rounded-xl p-6 ring-1 ring-inset ring-[#65AFFF]/25">
            <h1 className="mb-1 text-2xl font-black tracking-wide">
              {step === "email"
                ? "Reset password"
                : step === "otp"
                  ? "Verify recovery code"
                  : "Set a new password"}
            </h1>
            <p className="mb-6 break-words text-sm text-muted-foreground">
              {step === "email"
                ? "Enter your account email to receive a one-time recovery code."
                : step === "otp"
                  ? `If an account exists for ${recoveryEmail}, a code has been sent. Check your inbox and spam folder.`
                  : "Your code is verified. Choose a new password."}
            </p>
            <form noValidate onSubmit={submit} className="space-y-4">
              <div className="space-y-2">
                {step === "email" ? (
                  <>
                    <Label htmlFor="reset-email">Email</Label>
                    <Input
                      id="reset-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@gmail.com"
                      aria-invalid={Boolean(error)}
                      aria-describedby="reset-error"
                    />
                  </>
                ) : step === "otp" ? (
                  <>
                    <Label htmlFor="recovery-otp">Recovery code</Label>
                    <Input
                      id="recovery-otp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      maxLength={6}
                      placeholder="6-digit code"
                      aria-invalid={Boolean(error)}
                      aria-describedby="reset-error"
                    />
                  </>
                ) : (
                  <>
                    <Label htmlFor="new-password">New password</Label>
                    <PasswordInput
                      id="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      autoComplete="new-password"
                      aria-invalid={Boolean(error)}
                      aria-describedby="reset-error new-password-rule"
                    />
                    <p id="new-password-rule" className="text-xs text-muted-foreground">
                      At least 6 characters.
                    </p>
                  </>
                )}
              </div>
              {error && (
                <p id="reset-error" role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <Button type="submit" className="w-full" disabled={busy || !ready}>
                {busy
                  ? "Please wait…"
                  : step === "email"
                    ? "Send recovery code"
                    : step === "otp"
                      ? "Verify code"
                      : "Update password"}
              </Button>
              {step === "otp" && (
                <div className="flex flex-wrap justify-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy || resendSeconds > 0}
                    onClick={sendCode}
                  >
                    {resendSeconds > 0 ? `Resend in ${resendSeconds}s` : "Resend code"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      setStep("email");
                      setError("");
                      setOtp("");
                    }}
                  >
                    Change email
                  </Button>
                </div>
              )}
              <p className="text-center text-sm text-muted-foreground">
                <Link to="/auth" className="underline">
                  Back to login
                </Link>
              </p>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
