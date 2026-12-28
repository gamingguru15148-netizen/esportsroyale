import { useState } from "react";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/PasswordInput";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/BrandLogo";
import { MathCaptcha, newCaptcha, isCaptchaValid } from "@/components/MathCaptcha";
import { signInWithUsername } from "@/lib/auth.functions";
import { supabase } from "@/integrations/supabase/client";
import { ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/admin/login")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Admin Login — Esports Royale" },
      {
        name: "description",
        content: "Restricted admin access for managing Esports Royale tournaments and payouts.",
      },
      { property: "og:title", content: "Admin Login — Esports Royale" },
      { property: "og:description", content: "Restricted admin access." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminLogin,
});

function AdminLogin() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [captcha, setCaptcha] = useState(newCaptcha);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isCaptchaValid(captcha)) {
      toast.error("Captcha answer is incorrect.");
      setCaptcha(newCaptcha());
      return;
    }
    setBusy(true);
    try {
      const res = await signInWithUsername({ data: { username, password, admin: true } });
      if (!res.ok) {
        toast.error(res.error);
        setCaptcha(newCaptcha());
        return;
      }
      await supabase.auth.setSession({
        access_token: res.access_token,
        refresh_token: res.refresh_token,
      });
      toast.success("Admin session started.");
      navigate({ to: "/admin/dashboard" });
    } catch {
      toast.error("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-10">
      <div className="pointer-events-none absolute inset-0 bg-royale" />
      <div className="relative w-full max-w-md">
        <Link to="/" className="mb-6 flex items-center justify-center gap-2">
          <BrandLogo className="h-9 w-9" />
          <span className="font-display text-xl font-black tracking-wide">ESPORTS ROYALE</span>
        </Link>
        <div className="glass-panel rounded-xl p-6">
          <div className="mb-5 flex items-center gap-2 text-primary">
            <ShieldCheck className="h-5 w-5" />
            <h1 className="font-display text-sm font-bold tracking-[0.25em]">ADMIN CONTROL</h1>
          </div>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="admin-username">Username</Label>
              <Input
                id="admin-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-password">Password</Label>
              <PasswordInput
                id="admin-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </div>
            <MathCaptcha value={captcha} onChange={setCaptcha} />
            <Button type="submit" variant="glow" className="w-full" disabled={busy}>
              {busy ? "Verifying…" : "Enter Admin Panel"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
