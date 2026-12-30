import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  RefreshCw,
  Smartphone,
  Sparkles,
  Timer,
  X,
} from "lucide-react";
import { CoinIcon } from "@/components/CoinIcon";
import { buyCoins, pollCoinOrder } from "@/lib/buyCoins";
import {
  COIN_PACK_LIST,
  type CoinPack,
  type CoinPackId,
  type PaymentLaunchPayload,
  type PaymentStatusPayload,
} from "@/lib/payments/shared";

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const primaryButtonClass = `inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-black bg-primary px-3 font-display text-xs font-bold uppercase tracking-wider text-primary-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-[filter] hover:brightness-110 disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed ${focusRing}`;

const secondaryButtonClass = `inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-black bg-surface px-3 font-display text-xs font-bold uppercase tracking-wider text-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-card disabled:pointer-events-none disabled:opacity-50 ${focusRing}`;

function qrImageSource(qrBase64: string | null | undefined): string | null {
  if (!qrBase64) return null;
  return qrBase64.startsWith("data:") ? qrBase64 : `data:image/png;base64,${qrBase64}`;
}

export function CoinPackCheckout() {
  const queryClient = useQueryClient();
  const [activePackId, setActivePackId] = useState<CoinPackId | null>(null);
  const [launch, setLaunch] = useState<PaymentLaunchPayload | null>(null);
  const [status, setStatus] = useState<PaymentStatusPayload | null>(null);
  const [buyingPackId, setBuyingPackId] = useState<CoinPackId | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const paid = status?.status === "PAID";
  const waiting = Boolean(launch) && !paid && !error;
  const packForLaunch = COIN_PACK_LIST.find((pack) => pack.id === launch?.packId) ?? null;
  const qrSrc = qrImageSource(launch?.qrBase64);

  async function runPolling(orderId: string, controller: AbortController) {
    abortRef.current = controller;
    setChecking(true);
    setError(null);
    const result = await pollCoinOrder(orderId, {
      signal: controller.signal,
      onStatus: (next) => setStatus(next),
    });
    if (abortRef.current === controller) abortRef.current = null;
    setChecking(false);

    if (result.ok) {
      toast.success(`${result.coins} Royal Coins added to your wallet`);
      queryClient.invalidateQueries();
      setActivePackId(null);
      return;
    }
    if (result.status === "FAILED" || result.status === "EXPIRED") {
      setLaunch(null);
      setStatus(null);
      setActivePackId(null);
      setError(result.error);
      queryClient.invalidateQueries();
      return;
    }
    setError(result.error);
  }

  async function startPurchase(pack: CoinPack) {
    if (buyingPackId || checking || (launch && !paid && !error)) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setActivePackId(pack.id);
    setLaunch(null);
    setStatus(null);
    setError(null);
    setBuyingPackId(pack.id);

    const result = await buyCoins({
      packId: pack.id,
      signal: controller.signal,
      onLaunch: (next) => {
        setLaunch(next);
        setBuyingPackId(null);
        setChecking(true);
      },
      onStatus: (next) => setStatus(next),
    });

    if (abortRef.current === controller) abortRef.current = null;
    setBuyingPackId(null);
    setChecking(false);

    if (!result.ok && result.orderId === null) {
      setLaunch(null);
      setActivePackId(null);
      setError(result.error);
      return;
    }
    if (result.ok) {
      toast.success(`${result.coins} Royal Coins added to your wallet`);
      queryClient.invalidateQueries();
      setActivePackId(null);
      return;
    }
    if (result.status === "FAILED" || result.status === "EXPIRED") {
      setLaunch(null);
      setStatus(null);
      setActivePackId(null);
      setError(result.error);
      queryClient.invalidateQueries();
      return;
    }
    setError(result.error);
  }

  async function checkAgain() {
    if (!launch || checking) return;
    const controller = new AbortController();
    await runPolling(launch.orderId, controller);
  }

  function closePanel() {
    abortRef.current?.abort();
    abortRef.current = null;
    setLaunch(null);
    setStatus(null);
    setError(null);
    setChecking(false);
    setActivePackId(null);
  }

  return (
    <section aria-labelledby="coin-packs-heading" className="glass-panel rounded-xl p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2
            id="coin-packs-heading"
            className="font-display text-sm font-bold uppercase tracking-wider text-heading"
          >
            Instant coin packs
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Pay securely via FamPay UPI. Coins are credited automatically once the payment is
            confirmed.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-black bg-muted px-2.5 py-1 font-display text-[10px] font-bold uppercase tracking-wider text-success ring-1 ring-inset ring-[#65AFFF]/25">
          <Sparkles className="h-3 w-3" aria-hidden="true" /> Auto
        </span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label="Coin packs">
        {COIN_PACK_LIST.map((pack) => {
          const selected = activePackId === pack.id && Boolean(launch) && !paid;
          const starting = buyingPackId === pack.id;
          const disabled =
            Boolean(buyingPackId) || checking || (Boolean(launch) && !paid && !error);
          return (
            <button
              key={pack.id}
              type="button"
              onClick={() => startPurchase(pack)}
              disabled={disabled}
              aria-pressed={selected}
              className={`flex min-h-[126px] flex-col items-center justify-center gap-1 rounded-lg border px-2 py-3 text-heading transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${focusRing} ${
                selected
                  ? "border-primary bg-primary/15 ring-2 ring-primary"
                  : "border-black bg-muted/40 ring-1 ring-inset ring-[#65AFFF]/25 hover:bg-surface"
              }`}
            >
              <span className="font-display text-[10px] font-bold uppercase tracking-[0.16em] text-accent">
                {pack.name}
              </span>
              <span className="flex items-center gap-1 font-display text-xl font-black tabular-nums">
                <CoinIcon className="h-4 w-4" />
                {pack.coins.toLocaleString("en-IN")}
              </span>
              <span className="-mt-0.5 text-[11px] font-medium text-muted-foreground">
                Royal Coins
              </span>
              <span className="mt-2 inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-md border border-black bg-primary px-2 font-display text-xs font-bold uppercase tracking-wider text-primary-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25">
                {starting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden="true" />
                    Starting…
                  </>
                ) : (
                  <>Buy ₹{pack.amountInr}</>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {error && !launch && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <p className="text-xs font-medium leading-relaxed text-destructive">{error}</p>
        </div>
      )}

      {launch && (
        <div className="mt-4 rounded-xl border border-black bg-muted/40 p-3 ring-1 ring-inset ring-[#65AFFF]/25">
          {paid ? (
            <div role="status" aria-live="polite" className="space-y-3 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-success/15 text-success ring-1 ring-inset ring-success/30">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-heading">
                  Payment confirmed
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  <span className="font-bold tabular-nums text-accent">
                    {(status?.coins ?? launch.coins).toLocaleString("en-IN")}
                  </span>{" "}
                  Royal Coins added to your wallet.
                </p>
              </div>
              <button type="button" onClick={closePanel} className={secondaryButtonClass}>
                Done
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider text-heading">
                    Complete payment
                  </h3>
                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {packForLaunch?.name ?? "Coin pack"} · Order {launch.orderId}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closePanel}
                  aria-label="Cancel payment"
                  className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-black bg-surface text-muted-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-card hover:text-foreground ${focusRing}`}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <dl className="grid grid-cols-2 gap-2 rounded-lg border border-black bg-surface/60 p-2.5 text-center ring-1 ring-inset ring-[#65AFFF]/25">
                <div>
                  <dt className="font-display text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Pay
                  </dt>
                  <dd className="mt-0.5 font-display text-lg font-black tabular-nums text-heading">
                    ₹
                    {(launch.exactAmountInr ?? launch.amountInr).toLocaleString("en-IN", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </dd>
                </div>
                <div>
                  <dt className="font-display text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    You get
                  </dt>
                  <dd className="mt-0.5 flex items-center justify-center gap-1 font-display text-lg font-black tabular-nums text-accent">
                    <CoinIcon className="h-4 w-4" />
                    {launch.coins.toLocaleString("en-IN")}
                  </dd>
                </div>
              </dl>

              {qrSrc && (
                <img
                  src={qrSrc}
                  alt={`UPI QR code for ${launch.coins} Royal Coins`}
                  className="mx-auto h-44 w-44 rounded-lg border border-black bg-card object-contain p-2 ring-1 ring-inset ring-[#65AFFF]/25"
                />
              )}

              <div className="grid gap-2">
                {launch.paymentUrl && (
                  <a
                    href={launch.paymentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={primaryButtonClass}
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    Open payment page
                  </a>
                )}
                {launch.upiLink && (
                  <a href={launch.upiLink} className={secondaryButtonClass}>
                    <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                    Open UPI app
                  </a>
                )}
              </div>

              <p
                role="status"
                aria-live="polite"
                className="flex items-center justify-center gap-2 text-xs font-medium text-muted-foreground"
              >
                {checking ? (
                  <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden="true" />
                ) : (
                  <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Waiting for payment confirmation…
              </p>
              <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
                Coins are credited automatically after payment. Keep this page open — closing it
                will not affect your order.
              </p>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                    aria-hidden="true"
                  />
                  <p className="text-xs font-medium leading-relaxed text-destructive">{error}</p>
                </div>
              )}

              {error && (
                <button
                  type="button"
                  onClick={checkAgain}
                  disabled={checking}
                  className={secondaryButtonClass}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${checking ? "motion-safe:animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  Check payment again
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
