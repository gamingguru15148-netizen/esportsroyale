import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { PasswordInput } from "@/components/PasswordInput";
import { BrandLogo } from "@/components/BrandLogo";
import { MathCaptcha, newCaptcha, isCaptchaValid } from "@/components/MathCaptcha";
import { signUpUser, signInAccount } from "@/lib/auth.functions";
import {
  registrationSchema,
  loginSchema,
  fieldErrors,
  friendlyError,
} from "@/lib/account-validation";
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
      { title: "Login — Esports Royale" },
      {
        name: "description",
        content: "Login by phone, email or username, or create your Free Fire tournament account.",
      },
      { property: "og:title", content: "Login — Esports Royale" },
      { property: "og:description", content: "Your next Free Fire match starts here." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});
function AuthPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register">(search.mode ?? "login");
  const [username, setUsername] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [referral, setReferral] = useState(search.ref ?? "");
  const [accepted, setAccepted] = useState(false);
  const [captcha, setCaptcha] = useState(newCaptcha);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const errorFor = (key: string) =>
    errors[key] ? (
      <p id={`${key}-error`} role="alert" className="text-sm text-destructive">
        {errors[key]}
      </p>
    ) : null;
  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const payload = {
      username,
      email,
      phone,
      password,
      referralCode: referral || null,
      termsAccepted: accepted,
    };
    const parsed =
      mode === "register"
        ? registrationSchema.safeParse(payload)
        : loginSchema.safeParse({ identifier, password });
    const nextErrors = parsed.success ? {} : fieldErrors(parsed.error);
    if (!isCaptchaValid(captcha)) nextErrors["captcha"] = "Captcha answer is incorrect.";
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      if (mode === "register") {
        const created = await signUpUser({ data: payload });
        if (!created.ok) {
          setErrors(
            "fields" in created
              ? (created.fields ?? { form: created.error })
              : { form: created.error },
          );
          return;
        }
      }
      const res = await signInAccount({
        data: { identifier: mode === "register" ? email : identifier, password },
      });
      if (!res.ok) {
        setErrors({ form: res.error });
        setCaptcha(newCaptcha());
        return;
      }
      const { error } = await supabase.auth.setSession({
        access_token: res.access_token,
        refresh_token: res.refresh_token,
      });
      if (error) {
        setErrors({ form: "Could not start your session. Please try again." });
        return;
      }
      toast.success(mode === "register" ? "Account created." : "Signed in.");
      const next = oauthReturnPath(search.next);
      if (next !== "/") window.location.assign(next);
      else navigate({ to: "/profile" });
    } catch (error) {
      setErrors({ form: friendlyError(error) });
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
            <div className="mb-6 grid grid-cols-2 gap-1 rounded-lg border border-black bg-muted p-1 ring-1 ring-inset ring-[#65AFFF]/25">
              {(["login", "register"] as const).map((m) => (
                <Button
                  key={m}
                  type="button"
                  variant={mode === m ? "default" : "ghost"}
                  aria-pressed={mode === m}
                  className={mode === m ? undefined : "min-h-9 shadow-none"}
                  onClick={() => {
                    setMode(m);
                    setErrors({});
                  }}
                >
                  {m === "login" ? "Login" : "Register"}
                </Button>
              ))}
            </div>
            <h1 className="mb-1 text-2xl font-black tracking-wide">
              {mode === "login" ? "Login" : "Create Account"}
            </h1>
            <p className="mb-6 text-sm text-muted-foreground">
              {mode === "login"
                ? "Lock in and take your next match."
                : "Register your squad for Free Fire tournaments."}
            </p>
            <form noValidate onSubmit={onSubmit} className="space-y-4">
              {mode === "login" ? (
                <div className="space-y-2">
                  <Label htmlFor="identifier">Phone, email or username</Label>
                  <Input
                    id="identifier"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Phone, email or username"
                    aria-invalid={Boolean(errors["identifier"])}
                    aria-describedby="identifier-error"
                  />
                  {errorFor("identifier")}
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="username">Username</Label>
                    <Input
                      id="username"
                      maxLength={20}
                      autoComplete="username"
                      value={username}
                      onChange={(e) =>
                        setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ""))
                      }
                      placeholder="royaleplayer"
                      aria-invalid={Boolean(errors["username"])}
                      aria-describedby="username-error"
                    />
                    {errorFor("username")}
                    <p className="text-xs text-muted-foreground">
                      Lowercase letters and numbers only.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@gmail.com"
                      aria-invalid={Boolean(errors["email"])}
                      aria-describedby="email-error"
                    />
                    {errorFor("email")}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="phone">Phone number</Label>
                    <Input
                      id="phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      maxLength={10}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/[^0-9]/g, ""))}
                      placeholder="9876543210"
                      aria-invalid={Boolean(errors["phone"])}
                      aria-describedby="phone-error"
                    />
                    {errorFor("phone")}
                  </div>
                </>
              )}
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <PasswordInput
                  id="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  aria-invalid={Boolean(errors["password"])}
                  aria-describedby="password-error password-rule"
                />
                {errorFor("password")}
                {mode === "register" && (
                  <p id="password-rule" className="text-xs text-muted-foreground">
                    At least 6 characters.
                  </p>
                )}
                {mode === "login" && (
                  <p className="text-right text-xs">
                    <Link to="/auth/reset" className="text-primary underline">
                      Forgot password?
                    </Link>
                  </p>
                )}
              </div>
              {mode === "register" && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="referral">Referral code (optional)</Label>
                    <Input
                      id="referral"
                      maxLength={20}
                      value={referral}
                      onChange={(e) => setReferral(e.target.value.toUpperCase())}
                      placeholder="ROYALE1234"
                    />
                    {errorFor("referralCode")}
                  </div>
                  <div className="flex min-h-11 items-center gap-3">
                    <Checkbox
                      id="terms"
                      checked={accepted}
                      onCheckedChange={(v) => setAccepted(v === true)}
                      aria-invalid={Boolean(errors["termsAccepted"])}
                    />
                    <Label htmlFor="terms" className="leading-relaxed">
                      I accept the{" "}
                      <Link to="/terms" className="text-primary underline" target="_blank">
                        Terms &amp; Conditions
                      </Link>
                    </Label>
                  </div>
                  {errorFor("termsAccepted")}
                </>
              )}
              <MathCaptcha value={captcha} onChange={setCaptcha} />
              {errorFor("captcha")}
              {errorFor("form")}
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? "Please wait…" : mode === "login" ? "Login" : "Create Account"}
              </Button>
            </form>
          </div>
          <p className="mt-5 text-center text-xs text-muted-foreground">
            <Link to="/terms" className="underline">
              Terms &amp; Conditions
            </Link>{" "}
            ·{" "}
            <Link to="/privacy-policy" className="underline">
              Privacy Policy
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
