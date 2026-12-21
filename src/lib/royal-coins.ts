import { useSettings } from "@/hooks/useAuth";

export const ROYAL_COIN = "Royal Coin";
export const ROYAL_COINS = "Royal Coins";
export const DEFAULT_RUPEES_PER_COIN = 1;

export function parseRupeesPerCoin(value: unknown): number {
  const rate = Number(value);
  return Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_RUPEES_PER_COIN;
}

export function useRupeesPerCoin(): number {
  const { data } = useSettings();
  return parseRupeesPerCoin(data?.rupees_per_coin);
}

export function formatRateValue(rate: number): string {
  return Number(rate).toLocaleString("en-IN", { maximumFractionDigits: 4 });
}

export function formatRupees(amount: number): string {
  return `Rs ${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function formatRoyalCoinRate(rate: number): string {
  return `1 ${ROYAL_COIN} = ${formatRupees(rate)}`;
}

export function royalCoinsLabel(amount: number): string {
  return `${amount.toLocaleString("en-IN")} ${ROYAL_COINS}`;
}

export function convertRoyalCoinsToRupees(amount: number, rate: number): number {
  return amount * rate;
}

const LEGACY_COIN_WORDS: Array<[RegExp, string]> = [
  [/(?<![Rr][Oo][Yy][Aa][Ll]\s)\bCOINS\b/g, "ROYAL COINS"],
  [/(?<![Rr][Oo][Yy][Aa][Ll]\s)\bCoins\b/g, "Royal Coins"],
  [/(?<![Rr][Oo][Yy][Aa][Ll]\s)\bcoins\b/g, "Royal Coins"],
  [/(?<![Rr][Oo][Yy][Aa][Ll]\s)\bCOIN\b/g, "ROYAL COIN"],
  [/(?<![Rr][Oo][Yy][Aa][Ll]\s)\bCoin\b/g, "Royal Coin"],
  [/(?<![Rr][Oo][Yy][Aa][Ll]\s)\bcoin\b/g, "Royal Coin"],
];

/** Replaces legacy generic "coin(s)" wording in user-supplied or stored text. */
export function withRoyalCoinsWording(text: string): string {
  return LEGACY_COIN_WORDS.reduce(
    (out, [pattern, replacement]) => out.replace(pattern, replacement),
    text,
  );
}
