import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { reviewDeposit } from "@/lib/admin.functions";
import { AdminPage, type AdminOverview } from "@/components/admin/AdminShell";
import { Empty, Row } from "@/components/admin/admin-ui";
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
              : `UTR ${dep.utr} · ${formatDateTime(dep.created_at)}`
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
    <AdminPage title="Deposits" description="Review and approve Royal Coin deposits.">
      {(d, refresh) => <DepositsList d={d} refresh={refresh} />}
    </AdminPage>
  );
}
