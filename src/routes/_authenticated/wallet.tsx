import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAssetUrl, useProfile, useSession, useSettings } from "@/hooks/useAuth";
import { submitDeposit, requestWithdraw, redeemCode } from "@/lib/app.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { ArrowDownToLine, ArrowUpFromLine, Copy, Gift, Timer } from "lucide-react";

export const Route = createFileRoute("/_authenticated/wallet")({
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


  const minWithdraw = settings?.min_withdraw ?? 30;
  const minDeposit = settings?.min_deposit ?? 10;
  const rupeesPerCoin = useRupeesPerCoin();


  useEffect(() => {
    if (!depositOpen) return;
    setSecondsLeft(300);
    const timer = setInterval(() => setSecondsLeft((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(timer);
  }, [depositOpen]);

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

  async function onWithdraw() {
    const value = Number(wAmount);
    if (!Number.isInteger(value) || value < minWithdraw) {
      toast.error(`Minimum withdrawal is ${royalCoinsLabel(minWithdraw)}.`);
      return;
    }
    setBusy(true);
    try {
      const res = await requestWithdraw({ data: { amount: value, upiId: upiId.trim() } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Withdrawal requested — payout after admin approval.");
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
      <div className="glass-panel rounded-2xl p-5 text-center">
        <p className="text-[11px] uppercase tracking-[0.25em] text-muted-foreground">Balance</p>
        <div className="mt-2 flex items-center justify-center gap-2">
          <CoinIcon className="h-9 w-9" />
          <span className="font-display text-4xl font-black text-accent">
            {(profile?.coins ?? 0).toLocaleString("en-IN")}
          </span>
        </div>
        <p className="mt-1 text-xs font-semibold uppercase tracking-[0.2em] text-accent">Royal Coins</p>
        <div className="mt-3 flex justify-center">
          <RoyalCoinsRate />
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Minimum deposit {royalCoinsLabel(minDeposit)} · Minimum withdrawal {royalCoinsLabel(minWithdraw)}
        </p>
        <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl border border-border bg-secondary/60 p-1">
          <Button
            variant={panel === "add" ? "glow" : "ghost"}
            className="text-xs"
            onClick={() => {
              setPanel("add");
              setDepositOpen(true);
            }}
          >
            <ArrowDownToLine className="h-4 w-4" /> Add
          </Button>
          <Button
            variant={panel === "withdraw" ? "glow" : "ghost"}
            className="text-xs"
            onClick={() => setPanel("withdraw")}
          >
            <ArrowUpFromLine className="h-4 w-4" /> Withdraw
          </Button>
          <Button
            variant={panel === "code" ? "glow" : "ghost"}
            className="text-xs"
            onClick={() => setPanel("code")}
          >
            <Gift className="h-4 w-4" /> Code
          </Button>
        </div>
      </div>

      {panel === "code" && (
      <section id="code" className="glass-panel space-y-3 rounded-xl p-4">
        <h2 className="font-display text-sm font-bold tracking-wide">Redeem a code</h2>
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
          Redeem code
        </Button>
      </section>
      )}



      {panel === "withdraw" && (
      <section id="withdraw" className="glass-panel space-y-3 rounded-xl p-4">
        <h2 className="font-display text-sm font-bold tracking-wide">Withdraw</h2>
        <p className="text-xs text-muted-foreground">Minimum {royalCoinsLabel(minWithdraw)}. Paid to your UPI ID after review.</p>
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
        <Button className="w-full" variant="glow" disabled={busy} onClick={onWithdraw}>
          Request withdrawal
        </Button>
      </section>
      )}

      <Tabs defaultValue="history">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="history">Royal Coins history</TabsTrigger>
          <TabsTrigger value="requests">Requests</TabsTrigger>
        </TabsList>

        <TabsContent value="history" className="mt-4 space-y-2">
          {transactions.data?.length === 0 && (
            <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">
              No transactions yet.
            </p>
          )}
          {transactions.data?.map((t) => (
            <div key={t.id} className="glass-panel flex items-center justify-between rounded-xl p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {withRoyalCoinsWording(t.description ?? t.type)}
                </p>
                <p className="text-xs text-muted-foreground">{formatDateTime(t.created_at)}</p>
              </div>
              <CoinAmount
                value={t.amount}
                signed
                className={`shrink-0 font-display text-sm font-bold ${
                  t.amount >= 0 ? "text-primary" : "text-destructive"
                }`}
              />
            </div>
          ))}
        </TabsContent>

        <TabsContent value="requests" className="mt-4 space-y-2">
          {requests.data?.deposits.map((d) => (
            <RequestRow
              key={d.id}
              title={`Deposit · UTR ${d.utr}`}
              date={d.created_at}
              amount={d.amount}
              status={d.status}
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
              Minimum deposit is {royalCoinsLabel(minDeposit)}. Pay to the UPI below, then submit your
              UTR number. Royal Coins are credited after review. {formatRoyalCoinRate(rupeesPerCoin)}.

            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-center gap-2 rounded-md bg-secondary py-2 font-display text-lg tracking-widest text-accent">
            <Timer className="h-4 w-4" />
            {mm}:{ss}
          </div>

          {qrUrl ? (
            <img
              src={qrUrl}
              alt="Admin UPI QR code for deposits"
              className="mx-auto h-56 w-56 rounded-lg border border-border bg-card object-contain p-2"
            />
          ) : (
            <p className="rounded-md bg-secondary p-4 text-center text-xs text-muted-foreground">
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
              className="flex w-full items-center justify-center gap-2 rounded-md border border-border bg-secondary px-3 py-2 text-sm"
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
            variant="glow"
            className="w-full"
            disabled={busy || secondsLeft === 0}
            onClick={onDeposit}
          >
            {secondsLeft === 0 ? "Timer expired — reopen to retry" : busy ? "Submitting…" : "Submit UTR"}
          </Button>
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
}: {
  title: string;
  date: string;
  amount: number;
  status: string;
}) {
  return (
    <div className="glass-panel flex items-center justify-between rounded-xl p-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{title}</p>
        <p className="text-xs text-muted-foreground">{formatDateTime(date)}</p>
      </div>
      <div className="shrink-0 text-right">
        <CoinAmount value={Math.abs(amount)} className="text-sm" />
        <p
          className={`text-[11px] capitalize ${
            status === "approved"
              ? "text-primary"
              : status === "rejected"
                ? "text-destructive"
                : "text-muted-foreground"
          }`}
        >
          {status}
        </p>
      </div>
    </div>
  );
}
