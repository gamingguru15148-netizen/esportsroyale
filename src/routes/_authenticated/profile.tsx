import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/useAuth";
import { changePassword } from "@/lib/app.functions";
import { passwordSchema, PASSWORD_MESSAGE } from "@/lib/password";
import { friendlyError } from "@/lib/account-validation";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/PasswordInput";
import { GameIdentityForm } from "@/components/GameIdentityForm";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { CoinAmount } from "@/components/CoinIcon";
import { FileText, LifeBuoy, LogOut, KeyRound, Cookie, Pencil } from "lucide-react";
import { clearCookieConsent } from "@/lib/cookie-consent";
import { formatDateOnly } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({ meta: [ { title: "Profile — Esports Royale" }, { name: "description", content: "Manage your Free Fire identity, password and account." }, { property: "og:title", content: "Profile — Esports Royale" }, { property: "og:description", content: "Your player details and account settings." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" } ] }), component: ProfilePage,
});
function ProfilePage() {
  const { data: profile, isLoading } = useProfile();
  const queryClient = useQueryClient(); const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [currentError, setCurrentError] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  async function onChangePassword(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    const valid = passwordSchema.safeParse(newPassword);
    setCurrentError(currentPassword ? '' : 'Enter your current password.');
    setError(valid.success ? '' : PASSWORD_MESSAGE);
    if (!valid.success || !currentPassword) return;
    setBusy(true);
    try {
      const res = await changePassword({ data: { currentPassword, newPassword } });
      if (!res.ok) { if (res.error === 'Current password is incorrect.') setCurrentError(res.error); else setError(res.error); return; }
      toast.success('Password updated.'); setNewPassword(''); setCurrentPassword(''); setPasswordOpen(false);
    } catch (err) { setError(friendlyError(err)); } finally { setBusy(false); }
  }
  async function onSignOut() {
    if (busy) return; setBusy(true);
    await queryClient.cancelQueries(); queryClient.clear(); await supabase.auth.signOut(); navigate({ to: '/auth', replace: true });
  }
  return <div className="space-y-5">
    <div>
      <p className="font-display text-[11px] font-bold uppercase tracking-[0.3em] text-accent">Player Profile</p>
      <h1 className="mt-1 text-2xl font-black tracking-wide">Profile</h1>
    </div>
    {isLoading ? <Skeleton className="h-36 w-full" /> : <section className="glass-panel rounded-xl p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-all font-display text-xl font-black">{profile?.username ?? 'Player'}</h2>
          <p className="break-all text-sm text-muted-foreground">{profile?.email}</p>
          {profile?.phone && <p className="text-sm text-muted-foreground tabular-nums">{profile.phone}</p>}
          <p className="mt-1 font-display text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Member since {formatDateOnly(profile?.created_at)}
          </p>
        </div>
        <div className="shrink-0 rounded-lg border border-black bg-muted px-3 py-2 text-right ring-1 ring-inset ring-[#65AFFF]/25">
          <p className="font-display text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Balance</p>
          <CoinAmount value={profile?.coins} className="text-accent" />
        </div>
      </div>
    </section>}
    <section className="glass-panel rounded-xl p-4">
      <div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-display text-base font-bold uppercase tracking-wider">Free Fire Details</h2><Button size="sm" variant="outline" onClick={() => setEditOpen(true)} disabled={isLoading}><Pencil /> Edit</Button></div>
      <dl className="grid grid-cols-2 gap-3"><div><dt className="font-display text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Game UID</dt><dd className="break-all font-display font-bold tabular-nums">{profile?.game_uid ?? 'Not added'}</dd></div><div><dt className="font-display text-[10px] font-bold uppercase tracking-wider text-muted-foreground">In-game name</dt><dd className="break-all font-display font-bold">{profile?.game_name ?? 'Not added'}</dd></div></dl>
      <p className="mt-3 text-xs text-muted-foreground">Used for new match entries. Existing entries keep the details you registered with. Minimum game account level: 40.</p>
    </section>
    <Dialog open={editOpen} onOpenChange={setEditOpen}><DialogContent><DialogHeader><DialogTitle>Edit Free Fire Details</DialogTitle><DialogDescription>Your UID must belong to your own game account.</DialogDescription></DialogHeader><GameIdentityForm uid={profile?.game_uid ?? ''} name={profile?.game_name ?? ''} onSaved={() => setEditOpen(false)} /></DialogContent></Dialog>
    <Dialog open={passwordOpen} onOpenChange={setPasswordOpen}><DialogTrigger asChild><Button variant="outline" className="w-full justify-start"><KeyRound /> Change Password</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Change Password</DialogTitle><DialogDescription>Keep your account secure with a unique password.</DialogDescription></DialogHeader>
      <form noValidate onSubmit={onChangePassword} className="space-y-4"><div className="space-y-2"><Label htmlFor="current-password">Current password</Label><PasswordInput id="current-password" autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} aria-invalid={Boolean(currentError)} />{currentError && <p role="alert" className="text-sm text-destructive">{currentError}</p>}</div><div className="space-y-2"><Label htmlFor="new-password">New password</Label><PasswordInput id="new-password" autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} aria-invalid={Boolean(error)} /><p className="text-xs text-muted-foreground">At least 8 characters and at least one number.</p>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}</div><Button type="submit" className="w-full" disabled={busy}>{busy ? 'Updating…' : 'Update Password'}</Button></form>
    </DialogContent></Dialog>
    <div className="glass-panel space-y-1.5 rounded-xl p-2">
      <Button asChild variant="ghost" className="min-h-12 w-full justify-start text-foreground"><Link to="/support"><LifeBuoy /> Support</Link></Button>
      <Button asChild variant="ghost" className="min-h-12 w-full justify-start text-foreground"><Link to="/terms"><FileText /> Terms &amp; Conditions</Link></Button>
      <Button asChild variant="ghost" className="min-h-12 w-full justify-start text-foreground"><Link to="/privacy-policy"><FileText /> Privacy Policy</Link></Button>
      <Button variant="ghost" className="min-h-12 w-full justify-start text-foreground" onClick={() => { clearCookieConsent(); toast.success('Choose your cookie preferences below.'); }}><Cookie /> Cookie Preferences</Button>
    </div>
    <Dialog><DialogTrigger asChild><Button variant="outline" className="w-full justify-start text-destructive"><LogOut /> Sign Out</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>Sign Out?</DialogTitle><DialogDescription>You can log in again with your phone, email or username.</DialogDescription></DialogHeader><Button variant="destructive" disabled={busy} onClick={onSignOut}>{busy ? 'Signing out…' : 'Sign Out'}</Button></DialogContent></Dialog>
  </div>;
}
