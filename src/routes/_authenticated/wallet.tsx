import { useEffect, useRef, useState, type ReactNode } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAssetUrl, useProfile, useSession, useSettings } from "@/hooks/useAuth";
import { submitDeposit, requestWithdraw, redeemCode } from "@/lib/app.functions";
import {
  createSpacePayDeposit,
  getSpacePayStatus,
  syncSpacePayDeposit,
} from "@/lib/spacepay.functions";
import {
  SPACEPAY_MIN_AMOUNT_PAISE,
  normalizeIndianMobile,
  royalCoinsForRupees,
} from "@/lib/spacepay";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CoinAmount, CoinIcon } from "@/components/CoinIcon";
import { RoyalCoinsRate } from "@/components/RoyalCoinsRate";
import { formatDateTime } from "@/lib/format";
import {
  formatRoyalCoinRate,
  royalCoinsLabel,
  useRupeesPerCoin,
  withRoyalCoinsWording,
} from "@/lib/royal-coins";
import { ArrowDownToLine, ArrowUpFromLine, Copy, Gift, RefreshCw, Timer } from "lucide-react";

export const Route = createFileRoute("/_authenticated/wallet")({
  validateSearch: (search: Record<string, unknown>): { spacepay?: string; deposit?: string } => ({
    spacepay: typeof search.spacepay === "string" ? search.spacepay : undefined,
    deposit: typeof search.deposit === "string" ? search.deposit : undefined,
  }),
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Wallet — Esports Royale" },
      { name: "description", content: "Add Royal Coins over UPI, withdraw your winnings and review every transaction." },
      { property: "og:title", content: "Wallet — Esports Royale" },
      { property: "og:description", content: "Add Royal Coins, withdraw winnings, track history." },
    ],
  }),
  component: WalletPage,
});

function WalletPage() {
  const { userId } = useSession();
  const { data: profile } = useProfile();
  const { data: settings } = useSettings();
  const { data: qrUrl } = useAssetUrl(settings?.upi_qr_url);
  const queryClient = useQueryClient();

  const [depositOpen, setDepositOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [utr, setUtr] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [wAmount, setWAmount] = useState("");
  const [upiId, setUpiId] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [panel, setPanel] = useState<"add" | "withdraw" | "code">("add");
  const [payMethod, setPayMethod] = useState<"upi" | "spacepay">("upi");
  const search = Route.useSearch();
  const navigate = useNavigate();
  const syncedReturnRef = useRef(false);

  const minWithdraw = settings?.min_withdraw ?? 30;
  const minDeposit = settings?.min_deposit ?? 10;
  const rupeesPerCoin = useRupeesPerCoin();
  const [mobile, setMobile] = useState("");
  const spacepayMinRupees = Math.max(minDeposit, Math.ceil(SPACEPAY_MIN_AMOUNT_PAISE / 100));
  const spacepayAmount = Number(amount);
  const spacepayValid = Number.isInteger(spacepayAmount) && spacepayAmount >= spacepayMinRupees;
  const spacepayCoins = spacepayValid ? royalCoinsForRupees(spacepayAmount, rupeesPerCoin) : 0;
  const spacepayMobileValid = normalizeIndianMobile(mobile) !== null;

  const spacepayStatus = useQuery({
    queryKey: ["spacepay_status"],
    queryFn: () => getSpacePayStatus(),
  });
  const spacepayEnabled = Boolean(spacepayStatus.data?.enabled);

  useEffect(() => {
    if (profile?.phone && !mobile) setMobile(profile.phone.replace(/\D/g, "").slice(-10));
  }, [profile?.phone]);

  useEffect(() => {
    if (!depositOpen) return;
    setSecondsLeft(300);
    const timer = setInterval(() => setSecondsLeft((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(timer);
  }, [depositOpen]);

  useEffect(() => {
    const depositId = search.deposit;
    if (search.spacepay !== "return" || !depositId || syncedReturnRef.current) return;
    syncedReturnRef.current = true;
    (async () => {
      try {
        const res = await syncSpacePayDeposit({ data: { depositId } });
        if (!res.ok) {
          toast.error(res.error);
        } else if (res.status === "approved") {
          toast.success("Payment confirmed — Royal Coins added to your wallet.");
        } else if (res.status === "rejected") {
          toast.error("The UPI payment was not completed.");
        } else {
          toast.message("Payment is still pending. Royal Coins will be added once SpacePay confirms it.");
        }
        queryClient.invalidateQueries();
      } catch {
        toast.error("Could not check your payment status.");
      } finally {
        navigate({ to: "/wallet", search: {}, replace: true });
      }
    })();
  }, [search.spacepay, search.deposit]);

  const transactions = useQuery({
    queryKey: ["wallet_transactions", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("wallet_transactions")
        .select("*")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data;
    },
  });

  const winnings = useQuery({
    queryKey: ["winnings_balance", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_winnings_balance");
      if (error) throw error;
      return Number(data ?? 0);
    },
  });
  const winningsAvailable = winnings.data ?? 0;

  const requests = useQuery({
    queryKey: ["wallet_requests", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const [dep, wd] = await Promise.all([
        supabase.from("deposits").select("*").eq("user_id", userId!).order("created_at", { ascending: false }),
        supabase.from("withdrawals").select("*").eq("user_id", userId!).order("created_at", { ascending: false }),
      ]);
      return {
        deposits: dep.data ?? [],
        withdrawals: wd.data ?? [],
      };
    },
  });

  async function onRedeem() {
    const value = code.trim();
    if (value.length < 3) {
      toast.error("Enter a valid code.");
      return;
    }
    setBusy(true);
    try {
      const res = await redeemCode({ data: { code: value } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Code redeemed — ${royalCoinsLabel(res.amount ?? 0)} added.`);
      setCode("");
      queryClient.invalidateQueries();
    } catch {
      toast.error("Could not redeem this code.");
    } finally {
      setBusy(false);
    }
  }

  async function onDeposit() {
    const value = Number(amount);
    if (!Number.isInteger(value) || value < minDeposit) {
      toast.error(`Minimum deposit is ${royalCoinsLabel(minDeposit)}.`);
      return;
    }

    setBusy(true);
    try {
      const res = await submitDeposit({ data: { amount: value, utr: utr.trim() } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Deposit submitted — Royal Coins are added after admin approval.");
      setDepositOpen(false);
      setAmount("");
      setUtr("");
      queryClient.invalidateQueries();
    } catch {
      toast.error("Enter a valid amount and UTR number.");
    } finally {
      setBusy(false);
    }
  }

  async function onSpacePayDeposit() {
    const value = Number(amount);
    if (!Number.isInteger(value) || value < spacepayMinRupees) {
      toast.error(`Minimum UPI deposit is ₹${spacepayMinRupees}.`);
      return;
    }
    if (!spacepayMobileValid) {
      toast.error("Enter a valid 10-digit Indian mobile number.");
      return;
    }
    setBusy(true);
    try {
      const res = await createSpacePayDeposit({
        data: { amount: value, mobile: normalizeIndianMobile(mobile) ?? mobile },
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

  async function onCheckSpacePay(depositId: string) {
    try {
      const res = await syncSpacePayDeposit({ data: { depositId } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.status === "approved") {
        toast.success(
          res.coins > 0
            ? `Payment confirmed — ${royalCoinsLabel(res.coins)} added.`
            : "Payment confirmed — Royal Coins added.",
        );
      } else if (res.status === "rejected") {
        toast.error("The UPI payment was not completed.");
      } else {
        toast.message("Still waiting for SpacePay confirmation. Try again shortly.");
      }
      queryClient.invalidateQueries();
    } catch {
      toast.error("Could not check payment status.");
    }
  }

  async function onWithdraw() {
    const value = Number(wAmount);
    if (!Number.isInteger(value) || value < minWithdraw) {
      toast.error(`Minimum withdrawal is ${royalCoinsLabel(minWithdraw)}.`);
      return;
    }
    if (value > winningsAvailable) {
      toast.error(`You can only withdraw your winnings — ${royalCoinsLabel(winningsAvailable)} available.`);
      return;
    }
    setBusy(true);
    try {
      const res = await requestWithdraw({ data: { amount: value, upiId: upiId.trim() } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Withdrawal requested — you'll receive it in your UPI within 24 hours.");
      setWAmount("");
      setUpiId("");
      queryClient.invalidateQueries();
    } catch {
      toast.error("Enter a valid amount and UPI ID.");
    } finally {
      setBusy(false);
    }
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="space-y-5">
      <div className="glass-panel rounded-xl p-5 text-center">
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.28em] text-muted-foreground">Wallet Balance</p>
        <div className="mt-2 flex items-center justify-center gap-2">
          <CoinIcon className="h-9 w-9" />
          <span className="font-display text-4xl font-black text-accent tabular-nums text-glow">
            {(profile?.coins ?? 0).toLocaleString("en-IN")}
          </span>
        </div>
        <p className="mt-1 font-display text-xs font-bold uppercase tracking-[0.22em] text-accent">Royal Coins</p>
        <div className="mt-3 flex justify-center">
          <RoyalCoinsRate />
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground tabular-nums">
          Minimum deposit {royalCoinsLabel(minDeposit)} · Withdrawals of winnings only, received within 24 hours
        </p>
        <div className="mt-5 grid grid-cols-3 gap-1 rounded-lg border border-black bg-muted p-1 ring-1 ring-inset ring-[#65AFFF]/25">
          <Button
            variant={panel === "add" ? "success" : "ghost"}
            className="min-h-11 px-2 text-xs"
            onClick={() => {
              setPanel("add");
              setDepositOpen(true);
            }}
          >
            <ArrowDownToLine className="h-4 w-4" /> Add
          </Button>
          <Button
            variant={panel === "withdraw" ? "success" : "ghost"}
            className="min-h-11 px-2 text-xs"
            onClick={() => setPanel("withdraw")}
          >
            <ArrowUpFromLine className="h-4 w-4" /> Withdraw
          </Button>
          <Button
            variant={panel === "code" ? "success" : "ghost"}
            className="min-h-11 px-2 text-xs"
            onClick={() => setPanel("code")}
          >
            <Gift className="h-4 w-4" /> Code
          </Button>
        </div>
      </div>

      {panel === "code" && (
      <section id="code" className="glass-panel space-y-3 rounded-xl p-4">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider">Redeem Code</h2>
        <RoyalCoinsRate />
        <p className="text-xs text-muted-foreground">
          Enter a code shared by the admins to get free Royal Coins. Some codes unlock only after you have
          deposited a set amount.
        </p>
        <div className="space-y-2">
          <Label htmlFor="code">Code</Label>
          <Input
            id="code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            placeholder="ROYALE50"
            className="tracking-widest"
          />
        </div>
        <Button className="w-full" variant="glow" disabled={busy} onClick={onRedeem}>
          Redeem Code
        </Button>
      </section>
      )}



      {panel === "withdraw" && (
      <section id="withdraw" className="glass-panel space-y-3 rounded-xl p-4">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider">Withdraw</h2>
        <p className="text-xs text-muted-foreground">
          Only your winnings can be withdrawn — deposited coins stay in your wallet. Minimum{" "}
          {royalCoinsLabel(minWithdraw)}. Received in your UPI within 24 hours.
        </p>
        <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2">
          <span className="text-xs text-muted-foreground">Winnings available</span>
          {winnings.isLoading ? (
            <Skeleton className="h-4 w-16" />
          ) : (
            <CoinAmount value={winningsAvailable} className="text-sm" />
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="wamount">Amount</Label>
          <Input
            id="wamount"
            inputMode="numeric"
            value={wAmount}
            onChange={(e) => setWAmount(e.target.value.replace(/[^0-9]/g, ""))}
            placeholder={`${minWithdraw}`}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="upi">UPI ID</Label>
          <Input
            id="upi"
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            placeholder="yourname@bank"
          />
        </div>
        <Button className="w-full" variant="success" disabled={busy} onClick={onWithdraw}>
          Request Withdrawal
        </Button>
      </section>
      )}

      <Tabs defaultValue="history">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="history">Coin History</TabsTrigger>
          <TabsTrigger value="requests">Requests</TabsTrigger>
        </TabsList>

        <TabsContent value="history" className="mt-4 space-y-2">
          {transactions.isLoading && <Skeleton className="h-16 w-full" />}
          {transactions.isError && (
            <div className="glass-panel flex items-center justify-between gap-3 rounded-xl p-4">
              <p className="text-sm text-muted-foreground">Couldn't load history.</p>
              <Button variant="outline" size="sm" onClick={() => transactions.refetch()}>
                <RefreshCw className="h-4 w-4" /> Retry
              </Button>
            </div>
          )}
          {!transactions.isLoading && transactions.data?.length === 0 && (
            <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
              No transactions yet. Add Royal Coins to get started.
            </p>
          )}
          {transactions.data?.map((t) => (
            <div key={t.id} className="glass-panel flex items-center justify-between rounded-xl p-3">
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold">
                  {withRoyalCoinsWording(t.description ?? t.type)}
                </p>
                <p className="text-xs text-muted-foreground">{formatDateTime(t.created_at)}</p>
              </div>
              <CoinAmount
                value={t.amount}
                signed
                className={`shrink-0 font-display text-sm font-bold ${
                  t.amount >= 0 ? "text-success" : "text-destructive"
                }`}
              />
            </div>
          ))}
        </TabsContent>

        <TabsContent value="requests" className="mt-4 space-y-2">
          {requests.isLoading && <Skeleton className="h-16 w-full" />}
          {requests.isError && (
            <div className="glass-panel flex items-center justify-between gap-3 rounded-xl p-4">
              <p className="text-sm text-muted-foreground">Couldn't load requests.</p>
              <Button variant="outline" size="sm" onClick={() => requests.refetch()}>
                <RefreshCw className="h-4 w-4" /> Retry
              </Button>
            </div>
          )}
          {requests.data?.deposits.map((d) => (
            <RequestRow
              key={d.id}
              title={
                d.method === "spacepay"
                  ? `Deposit · UPI (SpacePay)${
                      d.spacepay_amount_paise ? ` (₹${d.spacepay_amount_paise / 100})` : ""
                    }`
                  : `Deposit · UTR ${d.utr}`
              }
              date={d.created_at}
              amount={d.amount}
              status={d.status}
              action={
                d.method === "spacepay" && d.status === "pending" ? (
                  d.spacepay_checkout_url ? (
                    <a
                      href={d.spacepay_checkout_url}
                      className="font-display text-[11px] font-bold text-accent underline"
                    >
                      Complete payment
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onCheckSpacePay(d.id)}
                      className="font-display text-[11px] font-bold text-accent underline"
                    >
                      Check status
                    </button>
                  )
                ) : null
              }
            />
          ))}
          {requests.data?.withdrawals.map((w) => (
            <RequestRow
              key={w.id}
              title={`Withdrawal · ${w.upi_id}`}
              date={w.created_at}
              amount={-w.amount}
              status={w.status}
            />
          ))}
          {requests.data &&
            requests.data.deposits.length === 0 &&
            requests.data.withdrawals.length === 0 && (
              <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
                No add or withdrawal requests yet.
              </p>
            )}
        </TabsContent>
      </Tabs>

      <Dialog open={depositOpen} onOpenChange={setDepositOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Royal Coins</DialogTitle>
            <DialogDescription>
              {payMethod === "spacepay"
                ? `Pay via UPI through SpacePay. Minimum UPI deposit is ₹${spacepayMinRupees}. Royal Coins are credited automatically once the payment is confirmed.`
                : `Minimum deposit is ${royalCoinsLabel(minDeposit)}. Pay to the UPI below, then submit your UTR number. Royal Coins are credited after review. ${formatRoyalCoinRate(rupeesPerCoin)}.`}
            </DialogDescription>
          </DialogHeader>

          {spacepayEnabled && (
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={payMethod === "upi" ? "default" : "outline"}
                size="sm"
                onClick={() => setPayMethod("upi")}
              >
                UPI (manual)
              </Button>
              <Button
                type="button"
                variant={payMethod === "spacepay" ? "default" : "outline"}
                size="sm"
                onClick={() => setPayMethod("spacepay")}
              >
                UPI (SpacePay)
              </Button>
            </div>
          )}

          {payMethod === "spacepay" ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="amount-spacepay">Amount to pay (₹)</Label>
                <Input
                  id="amount-spacepay"
                  inputMode="numeric"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))}
                  placeholder={String(spacepayMinRupees)}
                />
                <p className="text-xs text-muted-foreground">
                  {spacepayValid
                    ? `You will pay ₹${spacepayAmount} via UPI on SpacePay and receive ${royalCoinsLabel(spacepayCoins)}.`
                    : `Minimum UPI deposit is ₹${spacepayMinRupees}.`}
                </p>
              </div>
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
                disabled={busy || !spacepayValid || !spacepayMobileValid}
                onClick={onSpacePayDeposit}
              >
                {busy ? "Opening SpacePay…" : `Pay ₹${spacepayValid ? spacepayAmount : 0} via UPI`}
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
                <Label htmlFor="amount">Amount paid (Royal Coins)</Label>
                <Input
                  id="amount"
                  inputMode="numeric"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))}
                  placeholder="100"
                />
              </div>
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
                onClick={onDeposit}
              >
                {secondsLeft === 0
                  ? "Timer expired — reopen to retry"
                  : busy
                    ? "Submitting…"
                    : "Submit UTR"}
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RequestRow({
  title,
  date,
  amount,
  status,
  action,
}: {
  title: string;
  date: string;
  amount: number;
  status: string;
  action?: ReactNode;
}) {
  return (
    <div className="glass-panel flex items-center justify-between rounded-xl p-3">
      <div className="min-w-0">
        <p className="truncate font-display text-sm font-bold">{title}</p>
        <p className="text-xs text-muted-foreground">{formatDateTime(date)}</p>
        {action}
      </div>
      <div className="shrink-0 text-right">
        <CoinAmount value={Math.abs(amount)} className="text-sm" />
        <p
          className={`font-display text-[11px] font-bold uppercase tracking-wider ${
            status === "approved"
              ? "text-success"
              : status === "rejected"
                ? "text-destructive"
                : "text-purple-400"
          }`}
        >
          {status}
        </p>
      </div>
    </div>
  );
}
