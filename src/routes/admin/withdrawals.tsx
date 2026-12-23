import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { reviewWithdrawal } from "@/lib/admin.functions";
import { AdminPage, type AdminOverview } from "@/components/admin/AdminShell";
import { Empty, Row } from "@/components/admin/admin-ui";
import { CoinAmount } from "@/components/CoinIcon";
import { formatDateTime } from "@/lib/format";

export const Route = createFileRoute("/admin/withdrawals")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Withdrawals — Admin — Esports Royale" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WithdrawalsPage,
});

function WithdrawalsList({ d, refresh }: { d: AdminOverview; refresh: () => void }) {
  const usernameOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of d.profiles) map.set(p.id, p.username);
    return map;
  }, [d.profiles]);

  if (d.withdrawals.length === 0) return <Empty text="No withdrawal requests yet." />;

  return (
    <div className="space-y-2">
      {d.withdrawals.map((w) => (
        <Row
          key={w.id}
          title={
            <span className="inline-flex flex-wrap items-center gap-1.5">
              {usernameOf.get(w.user_id) ?? "User"} ·{" "}
              <CoinAmount value={w.amount} iconClassName="h-3.5 w-3.5" /> Royal Coins
            </span>
          }
          subtitle={`${w.upi_id} · ${formatDateTime(w.created_at)}`}
          status={w.status}
          onApprove={async () => {
            const r = await reviewWithdrawal({ data: { id: w.id, approve: true } });
            if (r.ok) toast.success("Marked as paid");
            else toast.error(r.error);
            refresh();
          }}
          onReject={async () => {
            const r = await reviewWithdrawal({ data: { id: w.id, approve: false } });
            if (r.ok) toast.success("Rejected and refunded");
            else toast.error(r.error);
            refresh();
          }}
        />
      ))}
    </div>
  );
}

function WithdrawalsPage() {
  return (
    <AdminPage title="Withdrawals" description="Approve or reject payout requests.">
      {(d, refresh) => <WithdrawalsList d={d} refresh={refresh} />}
    </AdminPage>
  );
}
