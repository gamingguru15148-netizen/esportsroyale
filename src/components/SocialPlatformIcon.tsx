import {
  Facebook,
  Gamepad2,
  Globe,
  Instagram,
  MessageCircle,
  Send,
  Share2,
  Twitter,
  Youtube,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SocialPlatform } from "@/lib/social-links";

const PLATFORM_STYLES: Record<
  SocialPlatform,
  { icon: LucideIcon; iconClass: string; bgClass: string }
> = {
  whatsapp: { icon: MessageCircle, iconClass: "text-[#25D366]", bgClass: "bg-[#25D366]/15" },
  instagram: { icon: Instagram, iconClass: "text-[#E1306C]", bgClass: "bg-[#E1306C]/15" },
  youtube: { icon: Youtube, iconClass: "text-[#FF0033]", bgClass: "bg-[#FF0033]/15" },
  telegram: { icon: Send, iconClass: "text-[#229ED9]", bgClass: "bg-[#229ED9]/15" },
  discord: { icon: Gamepad2, iconClass: "text-[#5865F2]", bgClass: "bg-[#5865F2]/15" },
  facebook: { icon: Facebook, iconClass: "text-[#1877F2]", bgClass: "bg-[#1877F2]/15" },
  x: { icon: Twitter, iconClass: "text-foreground", bgClass: "bg-muted" },
  website: { icon: Globe, iconClass: "text-[#65AFFF]", bgClass: "bg-[#65AFFF]/15" },
  other: { icon: Share2, iconClass: "text-accent", bgClass: "bg-accent/15" },
};

export function SocialPlatformIcon({
  platform,
  className,
}: {
  platform: SocialPlatform;
  className?: string;
}) {
  const style = PLATFORM_STYLES[platform] ?? PLATFORM_STYLES.other;
  const Icon = style.icon;
  return (
    <span
      className={cn(
        "flex h-11 w-11 shrink-0 items-center justify-center rounded-full",
        style.bgClass,
        className,
      )}
      aria-hidden="true"
    >
      <Icon className={cn("h-5 w-5", style.iconClass)} />
    </span>
  );
}
