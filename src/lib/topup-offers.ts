export const INSTANT_TOPUP_AMOUNTS = [10, 20, 30] as const;

export function royalCoinsForRupees(rupees: number, rupeesPerCoin: number): number {
  const rate = Number.isFinite(rupeesPerCoin) && rupeesPerCoin > 0 ? rupeesPerCoin : 1;
  return Math.max(0, Math.floor(rupees / rate));
}

export type TopupOffer = {
  id: string;
  topup_amount: number;
  bonus_coins: number;
  active: boolean;
};

export function topupOfferLabel(offer: Pick<TopupOffer, "topup_amount" | "bonus_coins">): string {
  return `Top up ₹${offer.topup_amount} get ${offer.bonus_coins} extra Royal Coins`;
}

export function topupOfferError(
  offer: TopupOffer | null | undefined,
  amount: number,
): string | null {
  if (!offer || !offer.active) return "That offer is no longer available.";
  if (amount < offer.topup_amount) {
    return `Top up ₹${offer.topup_amount} or more to use this offer.`;
  }
  return null;
}

export async function resolveTopupOffer(
  lookup: (id: string) => Promise<TopupOffer | null>,
  offerId: string | null | undefined,
  amount: number,
): Promise<{ ok: true; offer: TopupOffer | null } | { ok: false; error: string }> {
  if (!offerId) return { ok: true, offer: null };
  const offer = await lookup(offerId);
  const error = topupOfferError(offer, amount);
  if (error) return { ok: false, error };
  return { ok: true, offer };
}
