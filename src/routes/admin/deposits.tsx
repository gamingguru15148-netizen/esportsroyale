import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { reviewDeposit } from "@/lib/admin.functions";
import { AdminPage, type AdminOverview } from "@/components/admin/AdminShell";
import { Empty, ProofPreview, Row } from "@/components/admin/admin-ui";
import { TopupOffersManager } from "@/components/admin/TopupOffersManager";
import { CoinAmount } from "@/components/CoinIcon";
import { formatDateTime } from "@/lib/format";

export const Route = createFileRoute("/admin/deposits")({
  ssr: false,
  head: () => ({
    meta: [{ title: "Deposits — Admin — Esports Royale" }, { name: "robots", content: "noindex" }],
  }),
  component: DepositsPage,
});

function DepositsList({ d, refresh }: { d: AdminOverview; refresh: () => void }) {
  const usernameOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of d.profiles) map.set(p.id, p.username);
    return map;
  }, [d.profiles]);

  if (d.deposits.length === 0) return <Empty text="No deposits yet." />;

  return (
    <div className="space-y-2">
      {d.deposits.map((dep) => (
        <Row
          key={dep.id}
          title={
            <span className="inline-flex flex-wrap items-center gap-1.5">
              {usernameOf.get(dep.user_id) ?? "User"} ·{" "}
              <CoinAmount value={dep.amount} iconClassName="h-3.5 w-3.5" /> Royal Coins
            </span>
          }
          subtitle={
            dep.method === "spacepay"
              ? `UPI (SpacePay) ₹${((dep.spacepay_amount_paise ?? 0) / 100).toFixed(2)}${
                  dep.spacepay_payment_id ? ` · ${dep.spacepay_payment_id}` : ""
                } · ${formatDateTime(dep.created_at)}`
              : dep.screenshot_path
                ? `UPI payment · screenshot attached · ${formatDateTime(dep.created_at)}`
                : `UTR ${dep.utr} · ${formatDateTime(dep.created_at)}`
          }
          extra={
            dep.screenshot_path ? (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Payment screenshot
                </span>
                <ProofPreview path={dep.screenshot_path} bucket="deposit-screenshots" />
              </div>
            ) : null
          }
          status={dep.status}
          onApprove={async () => {
            const r = await reviewDeposit({ data: { id: dep.id, approve: true } });
            if (r.ok) toast.success("Deposit approved");
            else toast.error(r.error);
            refresh();
          }}
          onReject={async () => {
            const r = await reviewDeposit({ data: { id: dep.id, approve: false } });
            if (r.ok) toast.success("Deposit rejected");
            else toast.error(r.error);
            refresh();
          }}
        />
      ))}
    </div>
  );
}

function DepositsPage() {
  return (
    <AdminPage title="Deposits" description="Review Royal Coin deposits and manage top-up offers.">
      {(d, refresh) => (
        <div className="space-y-6">
          <DepositsList d={d} refresh={refresh} />
          <TopupOffersManager
            offers={d.topup_offers ?? []}
            ready={d.topupOffersReady !== false}
            onDone={refresh}
          />
        </div>
      )}
    </AdminPage>
  );
}
