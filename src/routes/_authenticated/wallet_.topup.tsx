import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ImagePlus,
  RefreshCw,
  Sparkles,
  Timer,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAssetUrl, useProfile, useSession, useSettings } from "@/hooks/useAuth";
import { submitDeposit } from "@/lib/app.functions";
import {
  DEPOSIT_SCREENSHOT_BUCKET,
  depositScreenshotError,
  depositScreenshotPath,
  MAX_DEPOSIT_SCREENSHOT_BYTES,
} from "@/lib/deposit-screenshots";
import { createSpacePayDeposit, getSpacePayStatus } from "@/lib/spacepay.functions";
import { normalizeIndianMobile, royalCoinsForRupees } from "@/lib/spacepay";
import {
  INSTANT_TOPUP_AMOUNTS,
  topupOfferError,
  topupOfferLabel,
  type TopupOffer,
} from "@/lib/topup-offers";
import { formatRoyalCoinRate, royalCoinsLabel, useRupeesPerCoin } from "@/lib/royal-coins";
import { CoinIcon } from "@/components/CoinIcon";

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const cardClass = "glass-panel rounded-xl p-4 sm:p-5";

const fieldClass = `h-11 w-full rounded-lg border border-black bg-input px-3 text-sm font-medium text-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 placeholder:text-muted-foreground/60 transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;

const primaryButtonClass = `inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-black bg-primary px-4 font-display text-sm font-bold tracking-wide text-primary-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-[filter] hover:brightness-110 disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed ${focusRing}`;

const secondaryButtonClass = `inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-black bg-surface px-3 font-display text-xs font-bold uppercase tracking-wider text-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-card disabled:pointer-events-none disabled:opacity-50 ${focusRing}`;

const labelClass =
  "block font-display text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground";

type SubmittedTopup = {
  amount: number;
  baseCoins: number;
  bonusCoins: number;
  totalCoins: number;
  offerLabel: string | null;
};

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
  const queryClient = useQueryClient();

  const { userId } = useSession();
  const [amount, setAmount] = useState("");
  const [mobile, setMobile] = useState("");
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [payMethod, setPayMethod] = useState<"upi" | "spacepay" | null>(null);
  const [appliedOfferId, setAppliedOfferId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmittedTopup | null>(null);

  const minDeposit = settings?.min_deposit ?? 10;
  const spacepayMinRupees = Math.max(minDeposit, 1);

  const spacepayStatus = useQuery({
    queryKey: ["spacepay_status"],
    queryFn: () => getSpacePayStatus(),
  });
  const spacepayEnabled = Boolean(spacepayStatus.data?.enabled);
  const paymentOptionsLoading = spacepayStatus.isPending;
  const method = payMethod ?? (spacepayEnabled ? "spacepay" : "upi");

  const offersQuery = useQuery({
    queryKey: ["topup_offers", "active"],
    queryFn: async (): Promise<TopupOffer[]> => {
      const { data, error } = await supabase
        .from("topup_offers")
        .select("id, topup_amount, bonus_coins, active")
        .eq("active", true)
        .order("topup_amount", { ascending: true });
      if (error) throw new Error(error.message);
      return (data ?? []) as TopupOffer[];
    },
    retry: 1,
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
  const balance = profile?.coins ?? 0;
  const amountHint =
    amount === "" || !amountValid
      ? `Minimum ${method === "spacepay" ? "UPI top-up" : "deposit"} is ₹${minTopup}.`
      : bonusCoins > 0
        ? `${royalCoinsLabel(baseCoins)} + ${bonusCoins} offer bonus = ${royalCoinsLabel(totalCoins)}.`
        : `You'll get ${royalCoinsLabel(totalCoins)}.`;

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

  function chooseAmount(next: string) {
    setAmount(next);
    setErrorMessage(null);
  }

  function onApplyOffer(offer: TopupOffer) {
    setErrorMessage(null);
    const currentlyApplied =
      appliedOfferId === offer.id && !topupOfferError(offer, amountValid ? value : 0);
    if (currentlyApplied) {
      setAppliedOfferId(null);
      return;
    }
    setAppliedOfferId(offer.id);
    if (!Number.isInteger(value) || value < offer.topup_amount) {
      setAmount(String(offer.topup_amount));
    }
  }

  useEffect(() => {
    if (!screenshot) {
      setScreenshotPreview(null);
      return;
    }
    const url = URL.createObjectURL(screenshot);
    setScreenshotPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [screenshot]);

  function onPickScreenshot(file: File | null) {
    setErrorMessage(null);
    if (!file) return;
    const invalid = depositScreenshotError(file);
    if (invalid) {
      setScreenshot(null);
      setErrorMessage(invalid);
      setFileInputKey((k) => k + 1);
      return;
    }
    setScreenshot(file);
  }

  function clearScreenshot() {
    setScreenshot(null);
    setFileInputKey((k) => k + 1);
    setErrorMessage(null);
  }

  async function onManualDeposit() {
    setErrorMessage(null);
    if (!amountValid) {
      setErrorMessage(`Minimum deposit is ₹${minTopup}.`);
      return;
    }
    if (!screenshot) {
      setErrorMessage("Attach a screenshot of your UPI payment.");
      return;
    }
    if (!userId) {
      setErrorMessage("Sign in again to submit your payment.");
      return;
    }
    if (secondsLeft === 0) {
      setErrorMessage("The payment timer expired. Go back and open top-up again.");
      return;
    }
    setBusy(true);
    let uploadedPath: string | null = null;
    try {
      const path = depositScreenshotPath(userId, screenshot);
      const { error: uploadError } = await supabase.storage
        .from(DEPOSIT_SCREENSHOT_BUCKET)
        .upload(path, screenshot, { contentType: screenshot.type, upsert: false });
      if (uploadError) {
        setErrorMessage("Could not upload the screenshot. Check the file and try again.");
        return;
      }
      uploadedPath = path;
      const res = await submitDeposit({
        data: { amount: value, screenshotPath: path, offerId: activeOffer?.id ?? null },
      });
      if (!res.ok) {
        await supabase.storage.from(DEPOSIT_SCREENSHOT_BUCKET).remove([path]);
        setErrorMessage(res.error);
        return;
      }
      setSubmitted({
        amount: value,
        baseCoins,
        bonusCoins,
        totalCoins,
        offerLabel: activeOffer ? topupOfferLabel(activeOffer) : null,
      });
      setScreenshot(null);
      setFileInputKey((k) => k + 1);
      queryClient.invalidateQueries();
    } catch {
      if (uploadedPath) {
        await supabase.storage.from(DEPOSIT_SCREENSHOT_BUCKET).remove([uploadedPath]);
      }
      setErrorMessage("Enter a valid amount and payment screenshot, then try again.");
    } finally {
      setBusy(false);
    }
  }

  async function onSpacePayDeposit(payAmount: number = value) {
    setErrorMessage(null);
    if (!Number.isInteger(payAmount) || payAmount < spacepayMinRupees) {
      setErrorMessage(`Minimum UPI deposit is ₹${spacepayMinRupees}.`);
      return;
    }
    if (!mobileValid) {
      setErrorMessage("Enter a valid 10-digit Indian mobile number.");
      return;
    }
    const offerForAmount = offers.find((offer) => offer.id === appliedOfferId) ?? null;
    const offerId =
      offerForAmount && !topupOfferError(offerForAmount, payAmount) ? offerForAmount.id : null;
    setBusy(true);
    try {
      const res = await createSpacePayDeposit({
        data: {
          amount: payAmount,
          mobile: normalizeIndianMobile(mobile) ?? mobile,
          offerId,
        },
      });
      if (!res.ok) {
        setErrorMessage(res.error);
        return;
      }
      window.location.href = res.url;
    } catch {
      setErrorMessage("Could not start the UPI payment. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function onInstantTopup(packAmount: number) {
    setAmount(String(packAmount));
    setPayMethod("spacepay");
    setErrorMessage(null);
    if (!mobileValid) {
      setErrorMessage(`Enter your 10-digit mobile number to pay ₹${packAmount} instantly.`);
      window.setTimeout(() => {
        const input = document.getElementById("mobile-spacepay");
        input?.scrollIntoView({ behavior: "smooth", block: "center" });
        input?.focus();
      }, 0);
      return;
    }
    await onSpacePayDeposit(packAmount);
  }

  function resetForAnother() {
    setSubmitted(null);
    setAmount("");
    setScreenshot(null);
    setFileInputKey((k) => k + 1);
    setAppliedOfferId(null);
    setErrorMessage(null);
  }

  const spacepayHint = !amountValid
    ? `Choose an amount of ₹${minTopup} or more.`
    : !mobileValid
      ? "Enter your 10-digit mobile number to continue."
      : "You'll be redirected to SpacePay's secure UPI page.";

  return (
    <div className="mx-auto w-full max-w-lg space-y-4">
      <div className="space-y-4">
        <header className="glass-panel space-y-4 rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <Link to="/wallet" className={`${secondaryButtonClass} min-h-9 px-3`}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Wallet
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-black bg-muted px-3 py-1.5 font-display text-xs font-bold text-muted-foreground ring-1 ring-inset ring-[#65AFFF]/25">
              <CoinIcon className="h-4 w-4" />
              <span className="tabular-nums text-accent">{balance.toLocaleString("en-IN")}</span>
              {royalCoinsLabel(1).replace("1 ", "")}
            </span>
          </div>
          <div>
            <p className="font-display text-[11px] font-bold uppercase tracking-[0.28em] text-accent">
              Wallet top-up
            </p>
            <h1 className="mt-1 font-display text-2xl font-black tracking-wide text-heading text-glow sm:text-3xl">
              Add coins in two taps
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Tap an instant pack or enter your own amount in rupees. Admin offers appear below —
              apply one and your bonus coins land with the top-up.
            </p>
          </div>
        </header>

        {submitted ? (
          <section
            role="status"
            aria-live="polite"
            className={cardClass}
            aria-labelledby="submitted-heading"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-success/15 text-success ring-1 ring-inset ring-success/30">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="mt-4 font-display text-[11px] font-bold uppercase tracking-[0.2em] text-success">
              Payment submitted
            </p>
            <h2
              id="submitted-heading"
              className="mt-1 font-display text-xl font-bold tracking-wide text-heading"
            >
              Top-up request received
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              We've received your ₹{submitted.amount} top-up and payment screenshot. Your{" "}
              {royalCoinsLabel(submitted.totalCoins)} will be added once our team verifies the
              payment.
            </p>
            <dl className="mt-4 space-y-2 rounded-lg border border-black bg-muted/50 p-3 text-sm ring-1 ring-inset ring-[#65AFFF]/25">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Top-up amount</dt>
                <dd className="font-semibold tabular-nums text-heading">₹{submitted.amount}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Base coins</dt>
                <dd className="font-semibold tabular-nums text-heading">
                  {royalCoinsLabel(submitted.baseCoins)}
                </dd>
              </div>
              {submitted.bonusCoins > 0 && (
                <div className="flex justify-between gap-3 text-success">
                  <dt>Offer bonus{submitted.offerLabel ? ` (${submitted.offerLabel})` : ""}</dt>
                  <dd className="font-semibold tabular-nums">+{submitted.bonusCoins}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3 border-t border-[#65AFFF]/20 pt-2">
                <dt className="font-semibold text-heading">You'll receive</dt>
                <dd className="font-bold tabular-nums text-accent">
                  {royalCoinsLabel(submitted.totalCoins)}
                </dd>
              </div>
            </dl>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <Link to="/wallet" className={primaryButtonClass}>
                Back to wallet
              </Link>
              <button type="button" onClick={resetForAnother} className={secondaryButtonClass}>
                Add another top-up
              </button>
            </div>
          </section>
        ) : (
          <>
            <section aria-labelledby="instant-topup-heading" className={cardClass}>
              <div>
                <h2
                  id="instant-topup-heading"
                  className="font-display text-sm font-bold uppercase tracking-wider text-heading"
                >
                  Instant top-up
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Pick a pack and pay on SpacePay UPI. Coins are credited automatically once the
                  payment is confirmed.
                </p>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                {INSTANT_TOPUP_AMOUNTS.map((packAmount) => {
                  const coins = royalCoinsForRupees(packAmount, rupeesPerCoin);
                  return (
                    <button
                      key={packAmount}
                      type="button"
                      disabled={busy}
                      onClick={() => void onInstantTopup(packAmount)}
                      aria-label={`Pay ₹${packAmount} instant top-up on SpacePay`}
                      className={`relative flex min-h-[74px] flex-col items-center justify-center gap-1 rounded-lg border border-black bg-muted/40 px-2 py-2.5 text-heading ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-surface disabled:pointer-events-none disabled:opacity-50 ${focusRing}`}
                    >
                      <span className="font-display text-xl font-black tabular-nums">
                        ₹{packAmount}
                      </span>
                      <span className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                        <CoinIcon className="h-3 w-3" /> {coins}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section aria-labelledby="amount-heading" className={cardClass}>
              <div className="flex items-baseline justify-between gap-3">
                <div>
                  <h2
                    id="amount-heading"
                    className="font-display text-sm font-bold uppercase tracking-wider text-heading"
                  >
                    Choose amount
                  </h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Tap a pack or enter any amount in rupees.
                  </p>
                </div>
                <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
                  Min ₹{minTopup}
                </span>
              </div>

              <div
                className="mt-3 grid grid-cols-3 gap-2"
                role="group"
                aria-label="Instant top-up packs"
              >
                {INSTANT_TOPUP_AMOUNTS.map((preset) => {
                  const selected = amount === String(preset);
                  const coins = royalCoinsForRupees(preset, rupeesPerCoin);
                  return (
                    <button
                      key={preset}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => chooseAmount(String(preset))}
                      className={`relative flex min-h-[74px] flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2.5 text-heading transition-colors ${focusRing} ${
                        selected
                          ? "border-primary bg-primary/15 ring-2 ring-primary"
                          : "border-black bg-muted/40 ring-1 ring-inset ring-[#65AFFF]/25 hover:bg-surface"
                      }`}
                    >
                      {selected && (
                        <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                          <Check className="h-2.5 w-2.5" aria-hidden="true" />
                        </span>
                      )}
                      <span className="font-display text-xl font-black tabular-nums">
                        ₹{preset}
                      </span>
                      <span className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                        <CoinIcon className="h-3 w-3" /> {coins}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 space-y-1.5">
                <label htmlFor="custom-amount" className={labelClass}>
                  Custom amount in ₹
                </label>
                <div className="relative">
                  <span
                    className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 font-display text-base font-bold text-accent"
                    aria-hidden="true"
                  >
                    ₹
                  </span>
                  <input
                    id="custom-amount"
                    inputMode="numeric"
                    autoComplete="off"
                    value={amount}
                    onChange={(e) => chooseAmount(e.target.value.replace(/[^0-9]/g, ""))}
                    placeholder={String(minTopup)}
                    aria-invalid={amount !== "" && !amountValid}
                    aria-describedby="amount-help"
                    className={`${fieldClass} pl-8 font-display text-base font-bold tabular-nums`}
                  />
                </div>
                <p
                  id="amount-help"
                  className={`text-xs ${
                    amount !== "" && !amountValid ? "text-destructive" : "text-muted-foreground"
                  }`}
                >
                  {amountHint}
                </p>
              </div>

              {amountValid && (
                <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-black bg-muted/50 px-3 py-2.5 ring-1 ring-inset ring-[#65AFFF]/25">
                  <span className="font-display text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    You'll get
                  </span>
                  <span className="flex flex-wrap items-center justify-end gap-1.5 text-sm font-bold tabular-nums text-accent">
                    <CoinIcon className="h-4 w-4" />
                    {royalCoinsLabel(totalCoins)}
                    {bonusCoins > 0 && (
                      <span className="rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-semibold text-success">
                        +{bonusCoins} bonus
                      </span>
                    )}
                  </span>
                </div>
              )}
            </section>

            <section aria-labelledby="offers-heading" className={cardClass}>
              <div>
                <h2
                  id="offers-heading"
                  className="font-display text-sm font-bold uppercase tracking-wider text-heading"
                >
                  Offers
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Apply one before you pay and bonus coins land with your top-up.
                </p>
              </div>

              <div className="mt-3">
                {offersQuery.isLoading ? (
                  <div role="status" className="space-y-2">
                    <div className="h-[66px] rounded-lg bg-muted/60 motion-safe:animate-pulse" />
                    <div className="h-[66px] rounded-lg bg-muted/60 motion-safe:animate-pulse" />
                    <span className="sr-only">Loading offers…</span>
                  </div>
                ) : offersQuery.isError ? (
                  <div
                    role="alert"
                    className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3"
                  >
                    <div className="flex min-w-0 items-start gap-2">
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-destructive">
                          Couldn't load offers.
                        </p>
                        <p className="mt-0.5 text-xs text-foreground/80">
                          Your top-up still works without an offer.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => offersQuery.refetch()}
                      disabled={offersQuery.isFetching}
                      className={`${secondaryButtonClass} min-h-10 shrink-0 px-3 text-xs`}
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${offersQuery.isFetching ? "motion-safe:animate-spin" : ""}`}
                        aria-hidden="true"
                      />
                      Retry
                    </button>
                  </div>
                ) : offers.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#65AFFF]/25 bg-muted/40 p-4 text-center text-xs text-muted-foreground">
                    No offers available right now. Check back soon.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {offers.map((offer) => {
                      const selected = appliedOfferId === offer.id;
                      const mismatch = selected
                        ? topupOfferError(offer, amountValid ? value : 0)
                        : null;
                      const applied = selected && !mismatch;
                      return (
                        <div
                          key={offer.id}
                          className={`flex items-center justify-between gap-3 rounded-lg border p-3 transition-colors ${
                            applied
                              ? "border-success/50 bg-success/10 ring-1 ring-inset ring-success/25"
                              : "border-black bg-muted/40 ring-1 ring-inset ring-[#65AFFF]/25"
                          }`}
                        >
                          <div className="flex min-w-0 items-start gap-2.5">
                            <span
                              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                                applied ? "bg-success/15 text-success" : "bg-primary/15 text-accent"
                              }`}
                            >
                              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold leading-snug text-heading">
                                {topupOfferLabel(offer)}
                              </p>
                              {applied ? (
                                <p className="mt-0.5 text-xs font-medium text-success">
                                  Applied — +{offer.bonus_coins} coins with this top-up
                                </p>
                              ) : mismatch ? (
                                <p className="mt-0.5 text-xs text-destructive">{mismatch}</p>
                              ) : (
                                <p className="mt-0.5 text-xs text-muted-foreground">
                                  Bonus lands with your top-up
                                </p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-pressed={applied}
                            onClick={() => onApplyOffer(offer)}
                            className={`inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3.5 font-display text-xs font-bold uppercase tracking-wide transition-colors ${focusRing} ${
                              applied
                                ? "border-success/40 bg-success/15 text-success hover:bg-success/20"
                                : "border-black bg-primary text-primary-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 hover:brightness-110"
                            }`}
                          >
                            {applied ? (
                              <>
                                <Check className="h-3.5 w-3.5" aria-hidden="true" /> Applied
                              </>
                            ) : (
                              "Apply"
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            <section aria-labelledby="payment-heading" className={cardClass}>
              <div>
                <h2
                  id="payment-heading"
                  className="font-display text-sm font-bold uppercase tracking-wider text-heading"
                >
                  Payment
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {paymentOptionsLoading
                    ? "Checking available UPI options…"
                    : method === "spacepay"
                      ? `Pay via UPI through SpacePay. Minimum UPI top-up is ₹${spacepayMinRupees}. Royal Coins are credited automatically once the payment is confirmed.`
                      : "Pay to the UPI below, then upload a screenshot of the payment. Royal Coins are credited after review."}
                </p>
              </div>

              <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-black bg-muted px-2.5 py-1 text-xs font-semibold text-accent ring-1 ring-inset ring-[#65AFFF]/25">
                <CoinIcon className="h-3.5 w-3.5" />
                <span className="tabular-nums">{formatRoyalCoinRate(rupeesPerCoin)}</span>
              </span>

              {amountValid ? (
                <dl className="mt-3 space-y-1.5 rounded-lg border border-black bg-muted/50 p-3 text-sm ring-1 ring-inset ring-[#65AFFF]/25">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Top-up amount</dt>
                    <dd className="font-semibold tabular-nums text-heading">₹{value}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Base coins</dt>
                    <dd className="font-semibold tabular-nums text-heading">
                      {royalCoinsLabel(baseCoins)}
                    </dd>
                  </div>
                  {bonusCoins > 0 && (
                    <div className="flex justify-between gap-3 text-success">
                      <dt>Offer bonus</dt>
                      <dd className="font-semibold tabular-nums">+{royalCoinsLabel(bonusCoins)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-3 border-t border-[#65AFFF]/20 pt-2">
                    <dt className="font-semibold text-heading">You'll receive</dt>
                    <dd className="font-bold tabular-nums text-accent">
                      {royalCoinsLabel(totalCoins)}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="mt-3 rounded-lg border border-dashed border-[#65AFFF]/25 bg-muted/40 p-3 text-xs text-muted-foreground">
                  Pick a pack or enter an amount above to see how many Royal Coins you'll get.
                </p>
              )}

              {spacepayStatus.isError && (
                <p className="mt-3 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-foreground ring-1 ring-inset ring-warning/20">
                  <AlertCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning"
                    aria-hidden="true"
                  />
                  Instant UPI isn't available right now, so manual UPI is open below.
                </p>
              )}

              {spacepayEnabled && !paymentOptionsLoading && (
                <div
                  className="mt-4 grid grid-cols-2 gap-1 rounded-lg border border-black bg-muted p-1 ring-1 ring-inset ring-[#65AFFF]/25"
                  role="group"
                  aria-label="UPI payment method"
                >
                  {(
                    [
                      { id: "spacepay", label: "UPI — instant" },
                      { id: "upi", label: "UPI — manual" },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={method === option.id}
                      onClick={() => {
                        setPayMethod(option.id);
                        setErrorMessage(null);
                      }}
                      className={`min-h-10 rounded-md px-2 font-display text-xs font-bold uppercase tracking-wide transition-colors ${focusRing} ${
                        method === option.id
                          ? "bg-primary text-primary-foreground shadow-[var(--shadow-button)] ring-1 ring-black"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              )}

              {paymentOptionsLoading ? (
                <div role="status" className="mt-4 space-y-3">
                  <div className="h-11 rounded-lg bg-muted/60 motion-safe:animate-pulse" />
                  <div className="h-12 rounded-lg bg-muted/60 motion-safe:animate-pulse" />
                  <span className="sr-only">Checking UPI options…</span>
                </div>
              ) : method === "spacepay" ? (
                <div className="mt-4 space-y-3">
                  <div className="space-y-1.5">
                    <label htmlFor="mobile-spacepay" className={labelClass}>
                      Mobile number for UPI
                    </label>
                    <input
                      id="mobile-spacepay"
                      inputMode="tel"
                      autoComplete="tel-national"
                      value={mobile}
                      onChange={(e) => {
                        setMobile(e.target.value.replace(/\D/g, "").slice(0, 10));
                        setErrorMessage(null);
                      }}
                      placeholder="9876543210"
                      aria-invalid={mobile !== "" && !mobileValid}
                      aria-describedby="spacepay-help"
                      className={`${fieldClass} tabular-nums`}
                    />
                  </div>

                  {errorMessage && <ErrorAlert message={errorMessage} />}

                  <button
                    type="button"
                    disabled={busy || !amountValid || !mobileValid}
                    aria-describedby="spacepay-help"
                    onClick={() => void onSpacePayDeposit()}
                    className={primaryButtonClass}
                  >
                    {busy ? "Opening UPI…" : `Continue to UPI · ₹${amountValid ? value : 0}`}
                  </button>
                  <p id="spacepay-help" className="text-center text-xs text-muted-foreground">
                    {spacepayHint}
                  </p>
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-black bg-muted/50 px-3 py-2.5 ring-1 ring-inset ring-[#65AFFF]/25">
                    <span className="flex items-center gap-2 text-sm font-semibold text-heading">
                      <Timer className="h-4 w-4 text-accent" aria-hidden="true" /> Pay within
                    </span>
                    <span
                      className={`font-display text-lg font-bold tabular-nums ${
                        secondsLeft <= 60 ? "text-destructive" : "text-heading"
                      }`}
                    >
                      {mm}:{ss}
                    </span>
                  </div>

                  {qrUrl ? (
                    <img
                      src={qrUrl}
                      alt="Admin UPI QR code for deposits"
                      className="mx-auto h-56 w-56 rounded-lg border border-black bg-card object-contain p-2 ring-1 ring-inset ring-[#65AFFF]/25"
                    />
                  ) : (
                    <p className="rounded-lg border border-dashed border-[#65AFFF]/25 bg-muted/40 p-4 text-center text-xs text-muted-foreground">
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
                      className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-black bg-surface px-3 py-2 font-display text-sm font-bold text-heading shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-card ${focusRing}`}
                    >
                      <span className="truncate">{settings.upi_id}</span>
                      <Copy
                        className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="sr-only">Copy UPI ID</span>
                    </button>
                  )}

                  <div className="space-y-1.5">
                    <label htmlFor="payment-screenshot" className={labelClass}>
                      Payment screenshot
                    </label>
                    <div className="rounded-lg has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-ring has-[input:focus-visible]:ring-offset-2 has-[input:focus-visible]:ring-offset-background">
                      {screenshotPreview ? (
                        <div className="overflow-hidden rounded-lg border border-black bg-muted/50 ring-1 ring-inset ring-[#65AFFF]/25">
                          <img
                            src={screenshotPreview}
                            alt="Selected payment screenshot"
                            className="max-h-56 w-full bg-card object-contain"
                          />
                          <div className="flex items-center justify-between gap-2 border-t border-[#65AFFF]/20 px-3 py-2">
                            <span className="truncate text-xs text-muted-foreground">
                              {screenshot?.name}
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <label
                                htmlFor="payment-screenshot"
                                className="inline-flex min-h-9 cursor-pointer items-center rounded-md border border-black bg-surface px-2.5 font-display text-[11px] font-bold uppercase tracking-wide text-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-card"
                              >
                                Replace
                              </label>
                              <button
                                type="button"
                                onClick={clearScreenshot}
                                aria-label="Remove payment screenshot"
                                className={`inline-flex h-9 w-9 items-center justify-center rounded-md border border-black bg-surface text-muted-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-card hover:text-foreground ${focusRing}`}
                              >
                                <X className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <label
                          htmlFor="payment-screenshot"
                          className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#65AFFF]/30 bg-muted/40 px-4 py-5 text-center transition-colors hover:border-primary/70 hover:bg-muted/60"
                        >
                          <ImagePlus className="h-6 w-6 text-accent" aria-hidden="true" />
                          <span className="text-sm font-semibold text-heading">
                            Upload payment screenshot
                          </span>
                          <span className="text-xs text-muted-foreground">
                            PNG, JPG or WEBP · up to {MAX_DEPOSIT_SCREENSHOT_BYTES / (1024 * 1024)}{" "}
                            MB
                          </span>
                        </label>
                      )}
                      <input
                        key={fileInputKey}
                        id="payment-screenshot"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          onPickScreenshot(e.target.files?.[0] ?? null);
                          e.target.value = "";
                        }}
                      />
                    </div>
                  </div>

                  {errorMessage && <ErrorAlert message={errorMessage} />}

                  <button
                    type="button"
                    disabled={busy || secondsLeft === 0}
                    onClick={onManualDeposit}
                    className={primaryButtonClass}
                  >
                    {secondsLeft === 0
                      ? "Timer expired — go back and retry"
                      : busy
                        ? "Uploading screenshot…"
                        : "Submit payment screenshot"}
                  </button>
                  <p className="text-center text-xs text-muted-foreground">
                    {formatRoyalCoinRate(rupeesPerCoin)}. Coins are added after review.
                  </p>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function ErrorAlert({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs font-medium text-destructive ring-1 ring-inset ring-destructive/20"
    >
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}
