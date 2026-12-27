import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Profile } from "@/hooks/useAuth";
import {
  GENDER_OPTIONS,
  PROFILE_RING_COLORS,
  normalizeProfileGender,
  normalizeProfileRingColor,
  profileEditSchema,
  type ProfileGender,
  type ProfileRingColor,
} from "@/lib/profile";
import { friendlyError } from "@/lib/account-validation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PlayerAvatar } from "@/components/PlayerAvatar";

type ProfileEditDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: Profile | null;
  onChangePhoto: () => void;
};

export function ProfileEditDialog({ open, onOpenChange, profile, onChangePhoto }: ProfileEditDialogProps) {
  const queryClient = useQueryClient();
  const [gender, setGender] = useState<ProfileGender | null>(null);
  const [ringColor, setRingColor] = useState<ProfileRingColor>("yellow");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setGender(normalizeProfileGender(profile?.gender));
    setRingColor(normalizeProfileRingColor(profile?.profile_ring_color));
    setError("");
  }, [open, profile?.gender, profile?.profile_ring_color]);

  async function handleSave() {
    if (busy || !profile?.id) return;
    const parsed = profileEditSchema.safeParse({ gender, ringColor });
    if (!parsed.success) {
      setError("Choose a valid gender and ring color.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { error: updateError } = await supabase
        .from("profiles")
        .update({ gender: parsed.data.gender, profile_ring_color: parsed.data.ringColor })
        .eq("id", profile.id);
      if (updateError) throw updateError;
      queryClient.setQueryData<Profile | null>(["profile", profile.id], (old) =>
        old ? { ...old, gender: parsed.data.gender, profile_ring_color: parsed.data.ringColor } : old,
      );
      toast.success("Profile updated.");
      onOpenChange(false);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Profile</DialogTitle>
          <DialogDescription>Update your photo, gender and profile ring color.</DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-4 rounded-xl border border-black bg-surface p-3 ring-1 ring-inset ring-[#65AFFF]/25">
          <PlayerAvatar
            avatarUrl={profile?.avatar_url}
            name={profile?.username}
            ringColor={ringColor}
            className="h-16 w-16 text-2xl"
            fallbackClassName="text-2xl"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display font-bold">{profile?.username ?? "Player"}</p>
            <p className="text-xs text-muted-foreground">Square JPG, PNG or WebP · up to 2 MB</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="mt-2 min-h-11"
              onClick={() => {
                onOpenChange(false);
                onChangePhoto();
              }}
            >
              <Camera aria-hidden="true" />
              {profile?.avatar_url ? "Change Photo" : "Add Photo"}
            </Button>
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="font-display text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Gender
          </legend>
          <div className="grid grid-cols-2 gap-2">
            {GENDER_OPTIONS.map((option) => {
              const checked = gender === option.id;
              return (
                <label
                  key={option.id}
                  className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border px-3 text-center font-display text-sm font-bold transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background ${
                    checked
                      ? "border-black bg-primary text-primary-foreground"
                      : "border-black bg-surface text-foreground ring-1 ring-inset ring-[#65AFFF]/25 hover:bg-card"
                  }`}
                >
                  <input
                    type="radio"
                    name="profile-gender"
                    value={option.id}
                    checked={checked}
                    onChange={() => setGender(option.id)}
                    className="sr-only"
                  />
                  {option.label}
                </label>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="font-display text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Profile Ring Color
          </legend>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {PROFILE_RING_COLORS.map((color) => {
              const checked = ringColor === color.id;
              return (
                <label
                  key={color.id}
                  className={`flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border p-2 font-display text-[11px] font-bold uppercase tracking-wide transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background ${
                    checked
                      ? "border-black bg-primary/20 ring-2 ring-inset ring-[#65AFFF]"
                      : "border-black bg-surface ring-1 ring-inset ring-[#65AFFF]/25 hover:bg-card"
                  }`}
                >
                  <input
                    type="radio"
                    name="profile-ring-color"
                    value={color.id}
                    checked={checked}
                    onChange={() => setRingColor(color.id)}
                    className="sr-only"
                  />
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-black"
                    style={{ backgroundColor: color.variable }}
                    aria-hidden="true"
                  >
                    {checked ? <Check className="h-4 w-4 text-black" strokeWidth={3} /> : null}
                  </span>
                  <span>{color.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {error ? (
          <p role="alert" className="rounded-lg border border-destructive/60 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="cancel" className="w-full" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" className="w-full" onClick={handleSave} disabled={busy || !profile?.id}>
            {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
            {busy ? "Saving…" : "Save Changes"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
