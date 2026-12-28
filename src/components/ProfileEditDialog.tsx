import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession, type Profile } from "@/hooks/useAuth";
import {
  PROFILE_RING_COLORS,
  normalizeProfileRingColor,
  profileEditSchema,
  type ProfileRingColor,
} from "@/lib/profile";
import { friendlyError } from "@/lib/account-validation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { AvatarUploadDialog } from "@/components/AvatarUploadDialog";

type ProfileEditDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: Profile | null;
};

export function ProfileEditDialog({ open, onOpenChange, profile }: ProfileEditDialogProps) {
  const queryClient = useQueryClient();
  const { userId } = useSession();
  const [ringColor, setRingColor] = useState<ProfileRingColor>("yellow");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      setAvatarOpen(false);
      return;
    }
    setRingColor(normalizeProfileRingColor(profile?.profile_ring_color));
    setError("");
  }, [open, profile?.profile_ring_color]);

  const selectedLabel =
    PROFILE_RING_COLORS.find((color) => color.id === ringColor)?.label ?? "Yellow";

  async function handleSave() {
    if (busy || !profile?.id) return;
    const parsed = profileEditSchema.safeParse({ ringColor });
    if (!parsed.success) {
      setError("Choose a valid ring color.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { error: updateError } = await supabase
        .from("profiles")
        .update({ profile_ring_color: parsed.data.ringColor })
        .eq("id", profile.id);
      if (updateError) throw updateError;
      queryClient.setQueryData<Profile | null>(["profile", profile.id], (old) =>
        old ? { ...old, profile_ring_color: parsed.data.ringColor } : old,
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
          <DialogDescription>
            Change your profile picture and choose the ring color around it.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-4 rounded-xl border border-black bg-surface p-3 ring-1 ring-inset ring-[#65AFFF]/25">
          <div className="relative shrink-0">
            <PlayerAvatar
              avatarUrl={profile?.avatar_url}
              name={profile?.username}
              ringColor={ringColor}
              className="h-16 w-16 text-2xl"
              fallbackClassName="text-2xl"
            />
            <button
              type="button"
              aria-label="Change profile picture"
              onClick={() => setAvatarOpen(true)}
              disabled={busy || !profile?.id || !userId}
              className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border border-black bg-primary text-primary-foreground shadow-sm ring-2 ring-surface transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display font-bold">{profile?.username ?? "Player"}</p>
            <p className="text-xs text-muted-foreground">Ring color: {selectedLabel}</p>
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="font-display text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Profile Ring Color
          </legend>
          <div className="grid grid-cols-4 gap-2">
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
                    className={`flex h-7 w-7 items-center justify-center rounded-full border-2 ${
                      color.id === "black" ? "border-white/50" : "border-black"
                    }`}
                    style={{ backgroundColor: color.variable }}
                    aria-hidden="true"
                  >
                    {checked ? (
                      <Check
                        className={`h-4 w-4 ${color.id === "black" ? "text-white" : "text-black"}`}
                        strokeWidth={3}
                      />
                    ) : null}
                  </span>
                  <span>{color.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/60 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="cancel"
            className="w-full"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="w-full"
            onClick={handleSave}
            disabled={busy || !profile?.id}
          >
            {busy ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <Check aria-hidden="true" />
            )}
            {busy ? "Saving…" : "Save Changes"}
          </Button>
        </div>
      </DialogContent>
      <AvatarUploadDialog
        open={avatarOpen}
        onOpenChange={setAvatarOpen}
        userId={userId}
        currentAvatarUrl={profile?.avatar_url}
      />
    </Dialog>
  );
}
