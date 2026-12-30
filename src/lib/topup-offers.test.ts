import { test } from "node:test";
import { equal, ok } from "node:assert/strict";
import {
  INSTANT_TOPUP_AMOUNTS,
  resolveTopupOffer,
  royalCoinsForRupees,
  topupOfferError,
  topupOfferLabel,
  type TopupOffer,
} from "./topup-offers";

const offer: TopupOffer = { id: "offer-1", topup_amount: 50, bonus_coins: 5, active: true };

test("instant top-ups are 10, 20 and 30", () => {
  equal(INSTANT_TOPUP_AMOUNTS.join(","), "10,20,30");
});

test("royalCoinsForRupees converts rupees at the configured rate with safe fallbacks", () => {
  equal(royalCoinsForRupees(50, 1), 50);
  equal(royalCoinsForRupees(10, 0.5), 20);
  equal(royalCoinsForRupees(15, 2), 7);
  equal(royalCoinsForRupees(15, 0), 15);
  equal(royalCoinsForRupees(-5, 1), 0);
});

test("offer label matches the admin wording", () => {
  equal(topupOfferLabel(offer), "Top up ₹50 get 5 extra Royal Coins");
});

test("offer requires the minimum top-up amount", () => {
  equal(topupOfferError(offer, 50), null);
  equal(topupOfferError(offer, 80), null);
  ok(topupOfferError(offer, 49)?.includes("₹50"), "under-threshold offer should name the amount");
});

test("inactive or missing offers are rejected", () => {
  equal(topupOfferError({ ...offer, active: false }, 50), "That offer is no longer available.");
  equal(topupOfferError(null, 50), "That offer is no longer available.");
});

test("resolveTopupOffer accepts a valid offer and rejects an under-funded one", async () => {
  const lookup = async (id: string) => (id === offer.id ? offer : null);

  const valid = await resolveTopupOffer(lookup, offer.id, 50);
  equal(valid.ok, true);
  if (valid.ok) equal(valid.offer?.bonus_coins, 5);

  const tooLow = await resolveTopupOffer(lookup, offer.id, 30);
  equal(tooLow.ok, false);
  if (!tooLow.ok) ok(tooLow.error.includes("₹50"));

  const missing = await resolveTopupOffer(lookup, "unknown", 50);
  equal(missing.ok, false);

  const none = await resolveTopupOffer(lookup, null, 10);
  equal(none.ok, true);
  if (none.ok) equal(none.offer, null);
});
