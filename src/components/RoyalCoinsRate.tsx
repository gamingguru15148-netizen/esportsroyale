import { CoinIcon } from "@/components/CoinIcon";
import { formatRoyalCoinRate, useRupeesPerCoin } from "@/lib/royal-coins";

export function RoyalCoinsRate({ className = "" }: { className?: string }) {
  const rate = useRupeesPerCoin();
  return (
    <p
      className={`inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-accent ${className}`}
    >
      <CoinIcon className="h-3.5 w-3.5" />
      <span className="tabular-nums">{formatRoyalCoinRate(rate)}</span>
    </p>
  );
}
