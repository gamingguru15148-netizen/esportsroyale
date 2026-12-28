import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Check, Copy, Sparkles, Timer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAssetUrl, useProfile, useSettings } from "@/hooks/useAuth";
import { submitDeposit } from "@/lib/app.functions";
import { createSpacePayDeposit, getSpacePayStatus } from "@/lib/spacepay.functions";
import { normalizeIndianMobile, royalCoinsForRupees } from "@/lib/spacepay";
import {
  INSTANT_TOPUP_AMOUNTS,
  topupOfferError,
  topupOfferLabel,
  type TopupOffer,
} from "@/lib/topup-offers";
import { formatRoyalCoinRate, royalCoinsLabel, useRupeesPerCoin } from "@/lib/royal-coins";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RoyalCoinsRate } from "@/components/RoyalCoinsRate";

export const Route = createFileRoute("/_authenticated/wallet_/topup")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Top Up — Esports Royale" },
      {
        name: "description",
        content: "Top up Royal Coins with instant amounts, a custom amount or an offer.",
      },
      { property: "og:title", content: "Top Up — Esports Royale" },
      { property: "og:description", content: "Add Royal Coins over UPI and apply top-up offers." },
    ],
  }),
  component: TopUpPage,
});

function TopUpPage() {
  const { data: profile } = useProfile();
  const { data: settings } = useSettings();
  const { data: qrUrl } = useAssetUrl(settings?.upi_qr_url);
  const rupeesPerCoin = useRupeesPerCoin();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [amount, setAmount] = useState("");
  const [mobile, setMobile] = useState("");
  const [utr, setUtr] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [payMethod, setPayMethod] = useState<"upi" | "spacepay" | null>(null);
  const [appliedOfferId, setAppliedOfferId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const minDeposit = settings?.min_deposit ?? 10;
  const spacepayMinRupees = Math.max(minDeposit, 1);

  const spacepayStatus = useQuery({
    queryKey: ["spacepay_status"],
    queryFn: () => getSpacePayStatus(),
  });
  const spacepayEnabled = Boolean(spacepayStatus.data?.enabled);
  const method = payMethod ?? (spacepayEnabled ? "spacepay" : "upi");

  const offersQuery = useQuery({
    queryKey: ["topup_offers", "active"],
    queryFn: async (): Promise<TopupOffer[]> => {
      const { data, error } = await supabase
        .from("topup_offers")
        .select("id, topup_amount, bonus_coins, active")
        .eq("active", true)
        .order("topup_amount", { ascending: true });
      if (error) return [];
      return (data ?? []) as TopupOffer[];
    },
  });
  const offers = offersQuery.data ?? [];

  const minTopup = method === "spacepay" ? spacepayMinRupees : minDeposit;
  const value = Number(amount);
  const amountValid = Number.isInteger(value) && value >= minTopup;
  const baseCoins = amountValid ? royalCoinsForRupees(value, rupeesPerCoin) : 0;

  const appliedOffer = offers.find((offer) => offer.id === appliedOfferId) ?? null;
  const appliedOfferError = appliedOffer
    ? topupOfferError(appliedOffer, amountValid ? value : 0)
    : null;
  const activeOffer = appliedOffer && !appliedOfferError ? appliedOffer : null;
  const bonusCoins = activeOffer?.bonus_coins ?? 0;
  const totalCoins = baseCoins + bonusCoins;

  const mobileValid = normalizeIndianMobile(mobile) !== null;

  useEffect(() => {
    const phone = profile?.phone?.replace(/\D/g, "").slice(-10);
    if (phone) setMobile((current) => current || phone);
  }, [profile?.phone]);

  useEffect(() => {
    if (method !== "upi") return;
    setSecondsLeft(300);
    const timer = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [method]);

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  function onApplyOffer(offer: TopupOffer) {
    if (appliedOfferId === offer.id) {
      setAppliedOfferId(null);
      return;
    }
    setAppliedOfferId(offer.id);
    if (!Number.isInteger(value) || value < offer.topup_amount) {
      setAmount(String(offer.topup_amount));
    }
  }

  async function onManualDeposit() {
    if (!amountValid) {
      toast.error(`Minimum deposit is ${royalCoinsLabel(minTopup)}.`);
      return;
    }
    if (!utr.trim()) {
      toast.error("Enter the UTR / reference number of your payment.");
      return;
    }
    if (secondsLeft === 0) {
      toast.error("The payment timer expired. Go back and open top-up again.");
      return;
    }
    setBusy(true);
    try {
      const res = await submitDeposit({
        data: { amount: value, utr: utr.trim(), offerId: activeOffer?.id ?? null },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        activeOffer
          ? `Top-up submitted — Royal Coins and +${bonusCoins} bonus coins are added after review.`
          : "Top-up submitted — Royal Coins are added after admin approval.",
      );
      queryClient.invalidateQueries();
      navigate({ to: "/wallet" });
    } catch {
      toast.error("Enter a valid amount and UTR number.");
    } finally {
      setBusy(false);
    }
  }

  async function onSpacePayDeposit() {
    if (!Number.isInteger(value) || value < spacepayMinRupees) {
      toast.error(`Minimum UPI deposit is ₹${spacepayMinRupees}.`);
      return;
    }
    if (!mobileValid) {
      toast.error("Enter a valid 10-digit Indian mobile number.");
      return;
    }
    setBusy(true);
    try {
      const res = await createSpacePayDeposit({
        data: {
          amount: value,
          mobile: normalizeIndianMobile(mobile) ?? mobile,
          offerId: activeOffer?.id ?? null,
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      window.location.href = res.url;
    } catch {
      toast.error("Could not start the UPI payment. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5 pb-10">
      <div className="flex items-center gap-3">
        <Link
          to="/wallet"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md border bg-surface px-3 py-1.5 text-xs font-bold text-foreground hover:bg-card"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Wallet
        </Link>
        <div>
          <h1 className="font-display text-xl font-bold tracking-wide">Top Up</h1>
          <p className="text-xs text-muted-foreground">Add Royal Coins over UPI</p>
        </div>
      </div>

      <section className="glass-panel space-y-4 rounded-xl p-4">
        <div>
          <h2 className="font-display text-sm font-bold uppercase tracking-wider">Choose amount</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Pick an instant top-up or enter any custom amount in rupees.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {INSTANT_TOPUP_AMOUNTS.map((preset) => {
            const selected = amount === String(preset);
            const coins = royalCoinsForRupees(preset, rupeesPerCoin);
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setAmount(String(preset))}
                className={`flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-lg border px-2 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  selected
                    ? "border-success bg-success/15 text-foreground ring-1 ring-success/60"
                    : "border-black bg-surface text-foreground hover:bg-card"
                }`}
              >
                <span className="font-display text-lg font-bold tabular-nums">₹{preset}</span>
                <span className="text-[11px] text-muted-foreground">{royalCoinsLabel(coins)}</span>
              </button>
            );
          })}
        </div>

        <div className="space-y-2">
          <Label htmlFor="custom-amount">Custom amount (₹)</Label>
          <Input
            id="custom-amount"
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))}
            placeholder={`${minTopup}`}
          />
          <p className="text-xs text-muted-foreground">
            {amountValid
              ? `You will get ${royalCoinsLabel(totalCoins)}${bonusCoins > 0 ? ` (${royalCoinsLabel(baseCoins)} + ${bonusCoins} bonus)` : ""}.`
              : `Minimum ${method === "spacepay" ? "UPI top-up" : "deposit"} is ₹${minTopup}.`}
          </p>
        </div>
      </section>

      <section className="glass-panel space-y-3 rounded-xl p-4">
        <div>
          <h2 className="font-display text-sm font-bold uppercase tracking-wider">Offers</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Apply an offer to your top-up and the bonus Royal Coins are added along with it.
          </p>
        </div>
        {offersQuery.isLoading ? (
          <p className="text-xs text-muted-foreground">Loading offers…</p>
        ) : offers.length === 0 ? (
          <p className="rounded-lg border bg-muted/40 p-3 text-center text-xs text-muted-foreground">
            No offers available right now. Check back soon.
          </p>
        ) : (
          <div className="space-y-2">
            {offers.map((offer) => {
              const selected = appliedOfferId === offer.id;
              const applied = selected && !topupOfferError(offer, amountValid ? value : 0);
              const mismatch = selected ? topupOfferError(offer, amountValid ? value : 0) : null;
              return (
                <div
                  key={offer.id}
                  className={`flex items-center justify-between gap-3 rounded-lg border p-3 ${
                    applied ? "border-success/60 bg-success/10" : "bg-muted/40"
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-2">
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                    <div className="min-w-0">
                      <p className="font-display text-sm font-bold">{topupOfferLabel(offer)}</p>
                      {mismatch && (
                        <p className="mt-0.5 text-[11px] text-destructive">{mismatch}</p>
                      )}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={applied ? "success" : "outline"}
                    onClick={() => onApplyOffer(offer)}
                    className="shrink-0"
                  >
                    {applied ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Applied
                      </>
                    ) : (
                      "Apply"
                    )}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="glass-panel space-y-4 rounded-xl p-4">
        <div>
          <h2 className="font-display text-sm font-bold uppercase tracking-wider">Payment</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {method === "spacepay"
              ? `Pay via UPI through SpacePay. Minimum UPI top-up is ₹${spacepayMinRupees}. Royal Coins are credited automatically once the payment is confirmed.`
              : `Pay to the UPI below, then submit your UTR number. Royal Coins are credited after review. ${formatRoyalCoinRate(rupeesPerCoin)}.`}
          </p>
        </div>

        <RoyalCoinsRate />

        {spacepayEnabled && (
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant={method === "spacepay" ? "default" : "outline"}
              size="sm"
              onClick={() => setPayMethod("spacepay")}
            >
              UPI — instant
            </Button>
            <Button
              type="button"
              variant={method === "upi" ? "default" : "outline"}
              size="sm"
              onClick={() => setPayMethod("upi")}
            >
              UPI — manual
            </Button>
          </div>
        )}

        {method === "spacepay" ? (
          <>
            <div className="space-y-2">
              <Label htmlFor="mobile-spacepay">Mobile number (for UPI payment)</Label>
              <Input
                id="mobile-spacepay"
                inputMode="tel"
                autoComplete="tel-national"
                value={mobile}
                onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="9876543210"
              />
            </div>
            <Button
              variant="success"
              className="w-full"
              disabled={busy || !amountValid || !mobileValid}
              onClick={onSpacePayDeposit}
            >
              {busy ? "Opening SpacePay…" : `Pay ₹${amountValid ? value : 0} via UPI`}
            </Button>
          </>
        ) : (
          <>
            <div className="flex items-center justify-center gap-2 rounded-lg border border-black bg-muted py-2 font-display text-lg font-bold tracking-widest text-accent shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 tabular-nums">
              <Timer className="h-4 w-4" />
              {mm}:{ss}
            </div>

            {qrUrl ? (
              <img
                src={qrUrl}
                alt="Admin UPI QR code for deposits"
                className="mx-auto h-56 w-56 rounded-lg border border-black bg-card object-contain p-2 shadow-[var(--shadow-card)] ring-1 ring-inset ring-[#65AFFF]/25"
              />
            ) : (
              <p className="rounded-lg border border-black bg-muted p-4 text-center text-xs text-muted-foreground ring-1 ring-inset ring-[#65AFFF]/25">
                QR code not set up yet — use the UPI ID below.
              </p>
            )}

            {settings?.upi_id && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(settings.upi_id!);
                  toast.success("UPI ID copied");
                }}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-black bg-muted px-3 py-2 font-display text-sm font-bold shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {settings.upi_id} <Copy className="h-3.5 w-3.5" />
              </button>
            )}

            <div className="space-y-2">
              <Label htmlFor="utr">UTR / reference number</Label>
              <Input
                id="utr"
                value={utr}
                onChange={(e) => setUtr(e.target.value.replace(/[^a-zA-Z0-9]/g, ""))}
                placeholder="123456789012"
              />
            </div>

            <Button
              variant="success"
              className="w-full"
              disabled={busy || secondsLeft === 0}
              onClick={onManualDeposit}
            >
              {secondsLeft === 0
                ? "Timer expired — go back and retry"
                : busy
                  ? "Submitting…"
                  : "Submit UTR"}
            </Button>
          </>
        )}
      </section>
    </div>
  );
}
