import { CoinIcon } from "@/components/CoinIcon";
import { formatRoyalCoinRate, useRupeesPerCoin } from "@/lib/royal-coins";

export function RoyalCoinsRate({ className = "" }: { className?: string }) {
  const rate = useRupeesPerCoin();
  return (
    <p
      className={`inline-flex items-center gap-1.5 rounded-full border border-black bg-muted px-3 py-1 font-display text-xs font-bold text-accent shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 ${className}`}
    >
      <CoinIcon className="h-3.5 w-3.5" />
      <span className="tabular-nums">{formatRoyalCoinRate(rate)}</span>
    </p>
  );
}
