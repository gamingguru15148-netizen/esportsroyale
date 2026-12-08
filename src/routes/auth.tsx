import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/BrandLogo";
import { MathCaptcha, newCaptcha, isCaptchaValid } from "@/components/MathCaptcha";
import { signUpUser, signInWithUsername } from "@/lib/auth.functions";
import { supabase } from "@/integrations/supabase/client";
import { oauthReturnPath } from "@/lib/oauth-return-path";

const searchSchema = z.object({
  mode: z.enum(["login", "register"]).optional(),
  ref: z.string().max(20).optional(),
  next: z.string().max(2000).optional(),
});

export const Route = createFileRoute("/auth")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Sign in — Esports Royale" },
      { name: "description", content: "Log in or create your Esports Royale account to join tournaments." },
      { property: "og:title", content: "Sign in — Esports Royale" },
      { property: "og:description", content: "Log in or create your Esports Royale account." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register">(search.mode ?? "login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [referral, setReferral] = useState(search.ref ?? "");
  const [captcha, setCaptcha] = useState(newCaptcha);
  const [busy, setBusy] = useState(false);

  async function establishSession(user: string, pass: string) {
    const res = await signInWithUsername({ data: { username: user, password: pass } });
    if (!res.ok) return res.error;
    await supabase.auth.setSession({
      access_token: res.access_token,
      refresh_token: res.refresh_token,
    });
    return null;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isCaptchaValid(captcha)) {
      toast.error("Captcha answer is incorrect.");
      setCaptcha(newCaptcha());
      return;
    }
    setBusy(true);
    try {
      if (mode === "register") {
        const res = await signUpUser({
          data: { username, email, phone, password, referralCode: referral || null },
        });
        if (!res.ok) {
          toast.error(res.error);
          setCaptcha(newCaptcha());
          return;
        }
      }
      const err = await establishSession(username, password);
      if (err) {
        toast.error(err);
        setCaptcha(newCaptcha());
        return;
      }
      toast.success(mode === "register" ? "Account created!" : "Welcome back!");
      const next = oauthReturnPath(search.next);
      if (next !== "/") window.location.assign(next);
      else navigate({ to: "/profile" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong.");
      setCaptcha(newCaptcha());
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-10">
      <div className="pointer-events-none absolute inset-0 bg-royale" />
      <div className="relative w-full max-w-md">
        <Link to="/" className="mb-6 flex flex-col items-center justify-center gap-2">
          <BrandLogo className="h-16 w-16" />
          <span className="font-display text-xl font-black tracking-wide">ESPORTS ROYALE</span>
          <span className="font-display text-[11px] tracking-[0.35em] text-accent">
            EXPERIENCE THE ROYAL
          </span>
        </Link>

        <div className="glass-panel rounded-2xl p-6">
          <div className="mb-6 grid grid-cols-2 gap-1 rounded-lg bg-secondary p-1">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`rounded-md py-2 font-display text-xs tracking-widest transition-colors ${
                  mode === m
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m === "login" ? "LOGIN" : "REGISTER"}
              </button>
            ))}
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username">Username</Label>
              <Input
                id="username"
                value={username}
                onChange={(e) =>
                  setUsername(
                    mode === "register"
                      ? e.target.value.toLowerCase().replace(/[^a-z0-9]/g, "")
                      : e.target.value,
                  )
                }
                placeholder="royaleplayer"
                autoComplete="username"
                required
              />
              {mode === "register" && (
                <p className="text-xs text-muted-foreground">
                  Lowercase letters and numbers only.
                </p>
              )}
            </div>

            {mode === "register" && (
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@gmail.com"
                  autoComplete="email"
                  required
                />
              </div>
            )}

            {mode === "register" && (
              <div className="space-y-2">
                <Label htmlFor="phone">Mobile number</Label>
                <Input
                  id="phone"
                  type="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/[^0-9]/g, "").slice(0, 10))}
                  placeholder="9876543210"
                  autoComplete="tel"
                  required
                />
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                required
              />
            </div>

            {mode === "register" && (
              <div className="space-y-2">
                <Label htmlFor="referral">Referral code (optional)</Label>
                <Input
                  id="referral"
                  value={referral}
                  onChange={(e) => setReferral(e.target.value.toUpperCase())}
                  placeholder="ROYALE1234"
                />
              </div>
            )}

            <MathCaptcha value={captcha} onChange={setCaptcha} />

            <Button type="submit" variant="glow" className="w-full" disabled={busy}>
              {busy ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
            </Button>
          </form>
        </div>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          <Link to="/terms" className="hover:text-primary">
            Terms &amp; Conditions
          </Link>
        </p>
      </div>
    </div>
  );
}
