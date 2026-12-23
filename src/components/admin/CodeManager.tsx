import { useState } from "react";
import { toast } from "sonner";
import { deleteRedeemCode, saveRedeemCode } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { CoinAmount } from "@/components/CoinIcon";
import { Empty, Field } from "@/components/admin/admin-ui";

export function CodeManager({
  codes,
  claims,
  onDone,
}: {
  codes: Array<{
    id: string;
    code: string;
    amount: number;
    max_claims: number;
    min_deposit: number;
    active: boolean;
  }>;
  claims: Array<{ code_id: string; user_id: string }>;
  onDone: () => void;
}) {
  const [form, setForm] = useState({
    code: "",
    amount: 10,
    max_claims: 10,
    min_deposit: 0,
  });

  const usedCount = (id: string) => claims.filter((c) => c.code_id === id).length;

  return (
    <div className="space-y-4">
      <div className="glass-panel space-y-3 rounded-xl p-4">
        <h3 className="font-display text-sm font-bold">Create redeem code</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Code"
            value={form.code}
            onChange={(v) => setForm({ ...form, code: v.toUpperCase() })}
          />
          <Field
            label="Royal Coins"
            value={String(form.amount)}
            onChange={(v) => setForm({ ...form, amount: Number(v.replace(/[^0-9]/g, "") || 0) })}
          />
          <Field
            label="Number of people"
            value={String(form.max_claims)}
            onChange={(v) =>
              setForm({ ...form, max_claims: Number(v.replace(/[^0-9]/g, "") || 0) })
            }
          />
          <Field
            label="Min total deposit in Rs (0 = no condition)"
            value={String(form.min_deposit)}
            onChange={(v) =>
              setForm({ ...form, min_deposit: Number(v.replace(/[^0-9]/g, "") || 0) })
            }
          />
        </div>
        <Button
          variant="glow"
          onClick={async () => {
            const res = await saveRedeemCode({
              data: {
                code: form.code.trim(),
                amount: form.amount,
                max_claims: form.max_claims,
                min_deposit: form.min_deposit,
                active: true,
              },
            });
            if (!res.ok) {
              toast.error(res.error);
              return;
            }
            toast.success("Code created");
            setForm({ code: "", amount: 10, max_claims: 10, min_deposit: 0 });
            onDone();
          }}
        >
          Create code
        </Button>
      </div>

      {codes.length === 0 && <Empty text="No codes created yet." />}
      {codes.map((c) => (
        <div key={c.id} className="glass-panel flex flex-wrap items-center gap-3 rounded-xl p-4">
          <div className="min-w-0 flex-1">
            <p className="font-display text-sm font-bold tracking-widest">{c.code}</p>
            <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
              <CoinAmount value={c.amount} iconClassName="h-3.5 w-3.5" /> Royal Coins ·{" "}
              {usedCount(c.id)}/{c.max_claims} claimed
              {c.min_deposit > 0 ? ` · needs Rs ${c.min_deposit} deposited` : ""}
              {c.active ? "" : " · disabled"}
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              await saveRedeemCode({
                data: {
                  id: c.id,
                  code: c.code,
                  amount: c.amount,
                  max_claims: c.max_claims,
                  min_deposit: c.min_deposit,
                  active: !c.active,
                },
              });
              onDone();
            }}
          >
            {c.active ? "Disable" : "Enable"}
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={async () => {
              await deleteRedeemCode({ data: { id: c.id } });
              toast.success("Code deleted");
              onDone();
            }}
          >
            Delete
          </Button>
        </div>
      ))}
    </div>
  );
}
