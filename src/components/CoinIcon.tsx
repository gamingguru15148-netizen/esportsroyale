type CoinIconProps = { className?: string; title?: string };

/** Royal Coins symbol: an "R" monogram wearing a crown. */
export function CoinIcon({ className = "h-5 w-5", title = "Royal Coins" }: CoinIconProps) {
  return (
    <svg viewBox="0 0 48 48" className={className} role="img" aria-label={title}>
      <defs>
        <linearGradient id="coinFace" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="oklch(0.93 0.13 92)" />
          <stop offset="100%" stopColor="oklch(0.75 0.16 78)" />
        </linearGradient>
        <linearGradient id="coinRim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="oklch(0.97 0.09 95)" />
          <stop offset="100%" stopColor="oklch(0.65 0.14 72)" />
        </linearGradient>
      </defs>
      <circle cx="24" cy="24" r="22" fill="url(#coinRim)" />
      <circle cx="24" cy="24" r="18" fill="url(#coinFace)" />
      <circle cx="24" cy="24" r="18" fill="none" stroke="oklch(0.99 0.04 95)" strokeOpacity="0.6" />
      {/* crown */}
      <path
        d="M15 15.5 L18.6 18.8 L24 12.5 L29.4 18.8 L33 15.5 L31.6 21.6 L16.4 21.6 Z"
        fill="oklch(0.98 0.06 95)"
        stroke="oklch(0.6 0.13 70)"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />

      {/* R monogram */}
      <text
        x="24"
        y="37"
        textAnchor="middle"
        fontSize="17"
        fontWeight="700"
        fontFamily="Orbitron, sans-serif"
        fill="oklch(0.18 0.06 262)"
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
    <span className={`inline-flex items-center gap-1.5 font-semibold tabular-nums ${className}`}>
      <CoinIcon className={iconClassName} />
      {signed && amount > 0 ? "+" : ""}
      {amount.toLocaleString("en-IN")}
    </span>
  );
}
