import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/PasswordInput";
import { BrandLogo } from "@/components/BrandLogo";
import { passwordSchema, PASSWORD_MESSAGE } from "@/lib/password";
import { friendlyError } from "@/lib/account-validation";
import { supabase } from "@/integrations/supabase/client";

const searchSchema = z.object({
  error_description: z.string().max(500).optional(),
});
export const Route = createFileRoute("/auth_/reset")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Reset password — Esports Royale" },
      {
        name: "description",
        content: "Reset your Esports Royale account password by email.",
      },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [step, setStep] = useState<"email" | "new">("email");
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN")) {
        setStep("new");
      }
    });
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) setStep("new");
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function requestReset(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const value = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError("Enter a valid email address.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(value, {
        redirectTo: `${window.location.origin}/auth/reset`,
      });
      if (error) {
        setError(friendlyError(error));
        return;
      }
      toast.success("Password reset email sent. Check your inbox.");
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitNewPassword(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const parsed = passwordSchema.safeParse(newPassword);
    if (!parsed.success) {
      setError(PASSWORD_MESSAGE);
      return;
    }
    setError("");
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setError(friendlyError(error));
        return;
      }
      toast.success("Password updated.");
      navigate({ to: "/profile" });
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
              {step === "email" ? "Reset password" : "Set a new password"}
            </h1>
            <p className="mb-6 text-sm text-muted-foreground">
              {step === "email"
                ? "Enter your account email and we'll send you a reset link."
                : "Choose a new password for your account."}
            </p>
            {search.error_description ? (
              <p role="alert" className="mb-4 text-sm text-destructive">
                That reset link is invalid or has expired. Request a new one below.
              </p>
            ) : null}
            {step === "email" ? (
              <form noValidate onSubmit={requestReset} className="space-y-4">
                <div className="space-y-2">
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
                </div>
                {error && (
                  <p id="reset-error" role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}
                <Button type="submit" className="w-full" disabled={busy}>
                  {busy ? "Please wait…" : "Send reset link"}
                </Button>
                <p className="text-center text-sm text-muted-foreground">
                  <Link to="/auth" className="underline">
                    Back to login
                  </Link>
                </p>
              </form>
            ) : (
              <form noValidate onSubmit={submitNewPassword} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="new-password">New password</Label>
                  <PasswordInput
                    id="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    aria-invalid={Boolean(error)}
                    aria-describedby="new-password-error new-password-rule"
                  />
                  <p id="new-password-rule" className="text-xs text-muted-foreground">
                    At least 6 characters.
                  </p>
                </div>
                {error && (
                  <p id="new-password-error" role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                )}
                <Button type="submit" className="w-full" disabled={busy}>
                  {busy ? "Please wait…" : "Update password"}
                </Button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
