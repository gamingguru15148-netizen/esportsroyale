import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useProfile, useSettings } from "@/hooks/useAuth";
import { changePassword } from "@/lib/app.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { CoinAmount } from "@/components/CoinIcon";
import { FileText, LifeBuoy, LogOut, KeyRound, Send, Mail, MessageCircle, Cookie } from "lucide-react";
import { clearCookieConsent } from "@/lib/cookie-consent";
import { formatDateOnly } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Profile — Esports Royale" },
      { name: "description", content: "Manage your profile picture, password, support contact and account settings." },
      { property: "og:title", content: "Profile — Esports Royale" },
      { property: "og:description", content: "Manage your Esports Royale account." },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const { data: profile } = useProfile();
  const { data: settings } = useSettings();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function onChangePassword() {
    setBusy(true);
    try {
      const res = await changePassword({ data: { currentPassword, newPassword } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Password updated.");
      setCurrentPassword("");
      setNewPassword("");
    } catch {
      toast.error("New password must be at least 6 characters.");
    } finally {
      setBusy(false);
    }
  }

  async function onSignOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="space-y-5">
      <div className="glass-panel rounded-2xl p-5">
        <h1 className="truncate font-display text-xl font-black">{profile?.username ?? "—"}</h1>
        <p className="truncate text-xs text-muted-foreground">{profile?.email ?? "No email"}</p>
        <p className="truncate text-xs text-muted-foreground">{profile?.phone ?? "No phone number"}</p>
        <p className="text-xs text-muted-foreground">
          Member since {formatDateOnly(profile?.created_at)}
        </p>
        <CoinAmount value={profile?.coins} className="mt-1 text-sm text-accent" />
      </div>

      <div className="glass-panel rounded-2xl p-5">
        <h2 className="font-display text-sm font-bold tracking-wide">Free Fire details</h2>
        {profile?.game_uid ? (
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Game UID</p>
              <p className="truncate font-semibold">{profile.game_uid}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                In-game name
              </p>
              <p className="truncate font-semibold">{profile.game_name}</p>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">
            Not added yet — open Play to add your Game UID and in-game name.
          </p>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          These are used for every tournament and cannot be changed. Minimum account level to play
          is 40.
        </p>
      </div>


      <Dialog>
        <DialogTrigger asChild>
          <button className="glass-panel flex w-full items-center gap-3 rounded-xl p-4 text-left">
            <KeyRound className="h-5 w-5 text-primary" />
            <span className="flex-1 text-sm font-semibold">Change password</span>
          </button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change password</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="cpw">Current password</Label>
            <Input
              id="cpw"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="npw">New password</Label>
            <Input
              id="npw"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <Button variant="glow" disabled={busy} onClick={onChangePassword}>
            {busy ? "Updating…" : "Update password"}
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog>
        <DialogTrigger asChild>
          <button className="glass-panel flex w-full items-center gap-3 rounded-xl p-4 text-left">
            <LifeBuoy className="h-5 w-5 text-primary" />
            <span className="flex-1 text-sm font-semibold">Customer support</span>
          </button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Customer support</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <Button
              asChild
              variant="glow"
              className="w-full justify-start gap-3 rounded-xl py-6 text-sm font-semibold"
            >
              <a href="https://t.me/esportsroyale_support" target="_blank" rel="noopener noreferrer">
                <Send className="h-5 w-5" />
                Chat on Telegram
                <span className="ml-auto text-xs opacity-80">@esportsroyale_support</span>
              </a>
            </Button>
            {settings?.support_email && (
              <Button
                asChild
                variant="glow"
                className="w-full justify-start gap-3 rounded-xl py-6 text-sm font-semibold"
              >
                <a href={`mailto:${settings.support_email}`}>
                  <Mail className="h-5 w-5" />
                  Email support
                  <span className="ml-auto truncate text-xs opacity-80">
                    {settings.support_email}
                  </span>
                </a>
              </Button>
            )}
            {settings?.support_whatsapp && (
              <Button
                asChild
                variant="glow"
                className="w-full justify-start gap-3 rounded-xl py-6 text-sm font-semibold"
              >
                <a
                  href={`https://wa.me/91${settings.support_whatsapp.replace(/[^0-9]/g, "").slice(-10)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle className="h-5 w-5" />
                  WhatsApp us
                  <span className="ml-auto text-xs opacity-80">
                    {settings.support_whatsapp}
                  </span>
                </a>
              </Button>
            )}
          </div>

        </DialogContent>
      </Dialog>

      <Link to="/terms" className="glass-panel flex w-full items-center gap-3 rounded-xl p-4">
        <FileText className="h-5 w-5 text-primary" />
        <span className="flex-1 text-sm font-semibold">Terms &amp; Conditions</span>
      </Link>

      <Link to="/privacy-policy" className="glass-panel flex w-full items-center gap-3 rounded-xl p-4">
        <FileText className="h-5 w-5 text-primary" />
        <span className="flex-1 text-sm font-semibold">Privacy Policy</span>
      </Link>

      <button
        onClick={() => {
          clearCookieConsent();
          toast.success("Choose your cookie preferences below.");
        }}
        className="glass-panel flex w-full items-center gap-3 rounded-xl p-4 text-left"
      >
        <Cookie className="h-5 w-5 text-primary" />
        <span className="flex-1 text-sm font-semibold">Cookie Preferences</span>
      </button>

      <button
        onClick={onSignOut}
        className="glass-panel flex w-full items-center gap-3 rounded-xl p-4 text-left text-destructive"
      >
        <LogOut className="h-5 w-5" />
        <span className="flex-1 text-sm font-semibold">Logout</span>
      </button>
    </div>
  );
}
