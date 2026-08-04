import { useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAvatarUrl, useProfile, useSession, useSettings } from "@/hooks/useAuth";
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
import { Camera, FileText, LifeBuoy, LogOut, KeyRound, Send, Mail, MessageCircle, BadgeCheck, ShieldAlert, Cookie } from "lucide-react";
import { clearCookieConsent } from "@/lib/cookie-consent";
import { formatDateOnly } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: [
      { title: "Profile — Esports Royale" },
      { name: "description", content: "Manage your profile picture, password, support contact and account settings." },
      { property: "og:title", content: "Profile — Esports Royale" },
      { property: "og:description", content: "Manage your Esports Royale account." },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const { userId } = useSession();
  const { data: profile } = useProfile();
  const { data: settings } = useSettings();
  const { data: avatarUrl } = useAvatarUrl(profile?.avatar_url);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function onAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !userId) return;
    if (file.size > 4 * 1024 * 1024) {
      toast.error("Image must be under 4 MB.");
      return;
    }
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
    const path = `${userId}/avatar-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("avatars").upload(path, file, { upsert: true });
    if (error) {
      toast.error("Upload failed. Try another image.");
      return;
    }
    await supabase.from("profiles").update({ avatar_url: path }).eq("id", userId);
    toast.success("Profile picture updated.");
    queryClient.invalidateQueries();
  }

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
      <div className="glass-panel flex items-center gap-4 rounded-2xl p-5">
        <div className="relative">
          <div className="h-20 w-20 overflow-hidden rounded-full border-2 border-primary/50 bg-secondary">
            {avatarUrl ? (
              <img src={avatarUrl} alt="Your profile picture" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center font-display text-2xl text-muted-foreground">
                {profile?.username?.[0]?.toUpperCase() ?? "?"}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            aria-label="Change profile picture"
            className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground"
          >
            <Camera className="h-4 w-4" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={onAvatar}
          />
        </div>
        <div className="min-w-0">
          <h1 className="truncate font-display text-xl font-black">{profile?.username ?? "—"}</h1>
          <div className="flex items-center gap-1.5">
            <p className="truncate text-xs text-muted-foreground">{profile?.phone ?? "No phone number"}</p>
            {profile?.phone_verified ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                <BadgeCheck className="h-3 w-3" /> Verified
              </span>
            ) : (
              <Link
                to="/verify-phone"
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-destructive/15 px-1.5 py-0.5 text-[10px] font-semibold text-destructive"
              >
                <ShieldAlert className="h-3 w-3" /> Verify
              </Link>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Member since {formatDateOnly(profile?.created_at)}
          </p>
          <CoinAmount value={profile?.coins} className="mt-1 text-sm text-accent" />
        </div>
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
