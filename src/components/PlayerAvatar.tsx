import type { CSSProperties } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAvatarUrl } from "@/hooks/useAuth";
import { avatarInitial, isDirectAvatarUrl } from "@/lib/avatar";
import { profileRingColorVariable } from "@/lib/profile";
import { cn } from "@/lib/utils";

type PlayerAvatarProps = {
  avatarUrl?: string | null;
  name?: string | null;
  className?: string;
  fallbackClassName?: string;
  ringColor?: string | null;
};

export function PlayerAvatar({
  avatarUrl,
  name,
  className,
  fallbackClassName,
  ringColor,
}: PlayerAvatarProps) {
  const isDirect = Boolean(avatarUrl && isDirectAvatarUrl(avatarUrl));
  const { data: signedUrl } = useAvatarUrl(avatarUrl);
  const src = isDirect ? avatarUrl! : (signedUrl ?? undefined);
  const initial = avatarInitial(name);
  const ringVariable = ringColor ? profileRingColorVariable(ringColor) : null;

  return (
    <Avatar
      className={cn(
        "h-10 w-10 shrink-0 border border-black bg-muted",
        ringVariable ? "ring-4" : "ring-1 ring-inset ring-[#65AFFF]/40",
        className,
      )}
      style={ringVariable ? ({ "--tw-ring-color": ringVariable } as CSSProperties) : undefined}
    >
      {src ? (
        <AvatarImage
          key={src}
          src={src}
          alt={name ? `${name}'s profile picture` : "Profile picture"}
          className="object-cover"
        />
      ) : null}
      <AvatarFallback
        delayMs={0}
        className={cn("bg-muted font-display font-black text-accent", fallbackClassName)}
      >
        {initial}
      </AvatarFallback>
    </Avatar>
  );
}
