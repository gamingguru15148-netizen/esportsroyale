import { cn } from "@/lib/utils";

type CoinIconProps = { className?: string; title?: string };

/** Royal Coins symbol: an "R" monogram wearing a crown. */
export function CoinIcon({ className = "h-5 w-5", title = "Royal Coins" }: CoinIconProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} role="img" aria-label={title}>
      <defs>
        <linearGradient id="coinFace" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFE066" />
          <stop offset="100%" stopColor="#E0A800" />
        </linearGradient>
        <linearGradient id="coinRim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFF2B2" />
          <stop offset="100%" stopColor="#C98A00" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="22" fill="url(#coinRim)" stroke="#000000" strokeWidth="2" />
      <circle cx="24" cy="24" r="18" fill="url(#coinFace)" />
      <circle cx="24" cy="24" r="18" fill="none" stroke="#FFFBEA" strokeOpacity="0.6" />
      {/* crown */}
      <path
        d="M15 15.5 L18.6 18.8 L24 12.5 L29.4 18.8 L33 15.5 L31.6 21.6 L16.4 21.6 Z"
        fill="#FFF6CC"
        stroke="#A66A00"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />

      {/* R monogram */}
      <text
        x="24"
        y="37"
        textAnchor="middle"
        fontSize="17"
        fontWeight="800"
        fontFamily="Hubot Sans, sans-serif"
        fill="#1A1200"
      >
        R
      </text>
    </svg>
  );
}

export function CoinAmount({
  value,
  signed = false,
  className = "",
  iconClassName = "h-4 w-4",
}: {
  value: number | null | undefined;
  signed?: boolean;
  className?: string;
  iconClassName?: string;
}) {
  const amount = value ?? 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 font-display font-bold tabular-nums text-yellow",
        className,
      )}
    >
      <CoinIcon className={iconClassName} />
      {signed && amount > 0 ? "+" : ""}
      {amount < 0 ? "−" : ""}
      {Math.abs(amount).toLocaleString("en-IN")}
    </span>
  );
}
