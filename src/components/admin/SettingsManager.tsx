import { useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { saveLeaderboardReward, saveSettings, uploadQrPath } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CoinAmount } from "@/components/CoinIcon";
import { RoyalCoinsRate } from "@/components/RoyalCoinsRate";
import { Field } from "@/components/admin/admin-ui";

export function SettingsManager({
  settings,
  rewards,
  onDone,
}: {
  settings: {
    upi_id: string | null;
    upi_qr_url: string | null;
    support_email: string | null;
    terms: string | null;
    min_withdraw: number;
    min_deposit: number;
    referral_bonus: number;
    inr_per_usd?: number | null;
  } | null;
  rewards: Array<{ id: string; board: string; rank: number; reward_coins: number }>;
  onDone: () => void;
}) {
  const [form, setForm] = useState({
    upi_id: settings?.upi_id ?? "",
    support_email: settings?.support_email ?? "",
    terms: settings?.terms ?? "",
    min_withdraw: settings?.min_withdraw ?? 30,
    min_deposit: settings?.min_deposit ?? 10,
    referral_bonus: settings?.referral_bonus ?? 5,
    inr_per_usd: settings?.inr_per_usd ?? 85,
  });
  const [reward, setReward] = useState({ board: "players", rank: 1, reward_coins: 100 });

  async function onQr(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const path = `upi-qr-${Date.now()}.${file.name.split(".").pop() ?? "png"}`;
    const { error } = await supabase.storage
      .from("app-assets")
      .upload(path, file, { upsert: true });
    if (error) {
      toast.error("Upload failed.");
      return;
    }
    await uploadQrPath({ data: { path } });
    toast.success("QR code updated");
    onDone();
  }

  return (
    <div className="space-y-4">
      <div className="glass-panel space-y-3 rounded-xl p-4">
        <h3 className="font-display text-sm font-bold">Payments &amp; support</h3>
        <RoyalCoinsRate />
        <Field
          label="UPI ID"
          value={form.upi_id}
          onChange={(v) => setForm({ ...form, upi_id: v })}
        />
        <div className="space-y-2">
          <Label>UPI QR image</Label>
          <Input type="file" accept="image/*" onChange={onQr} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Support email"
            value={form.support_email}
            onChange={(v) => setForm({ ...form, support_email: v })}
          />
          <Field
            label="Min withdraw (Royal Coins)"
            value={String(form.min_withdraw)}
            onChange={(v) => setForm({ ...form, min_withdraw: Number(v || 0) })}
          />
          <Field
            label="Min deposit (Royal Coins)"
            value={String(form.min_deposit)}
            onChange={(v) => setForm({ ...form, min_deposit: Number(v || 0) })}
          />

          <Field
            label="Referral bonus (Royal Coins)"
            value={String(form.referral_bonus)}
            onChange={(v) => setForm({ ...form, referral_bonus: Number(v || 0) })}
          />
          <Field
            label="INR per USD (SpacePay rate)"
            value={String(form.inr_per_usd)}
            onChange={(v) => setForm({ ...form, inr_per_usd: Number(v || 0) })}
          />
        </div>
        <div className="space-y-2">
          <Label>Terms &amp; conditions</Label>
          <Textarea
            rows={8}
            value={form.terms}
            onChange={(e) => setForm({ ...form, terms: e.target.value })}
          />
        </div>
        <Button
          variant="glow"
          onClick={async () => {
            const res = await saveSettings({
              data: {
                upi_id: form.upi_id || null,
                upi_qr_url: settings?.upi_qr_url ?? null,
                support_email: form.support_email || null,
                terms: form.terms || null,
                min_withdraw: Number(form.min_withdraw),
                min_deposit: Number(form.min_deposit),
                referral_bonus: Number(form.referral_bonus),
                inr_per_usd: Number(form.inr_per_usd),
              },
            });
            if (res.ok) toast.success("Settings saved");
            else toast.error(res.error);
            onDone();
          }}
        >
          Save settings
        </Button>
      </div>

      <div className="glass-panel space-y-3 rounded-xl p-4">
        <h3 className="font-display text-sm font-bold">Leaderboard rewards</h3>
        <div className="flex flex-wrap items-end gap-2">
          <select
            value={reward.board}
            onChange={(e) => setReward({ ...reward, board: e.target.value })}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="players">Top players</option>
            <option value="referrers">Top referrers</option>
          </select>
          <Input
            className="w-20"
            placeholder="Rank"
            value={String(reward.rank)}
            onChange={(e) => setReward({ ...reward, rank: Number(e.target.value || 1) })}
          />
          <Input
            className="w-28"
            placeholder="Royal Coins"
            value={String(reward.reward_coins)}
            onChange={(e) => setReward({ ...reward, reward_coins: Number(e.target.value || 0) })}
          />
          <Button
            variant="secondary"
            onClick={async () => {
              const res = await saveLeaderboardReward({
                data: {
                  board: reward.board as "players" | "referrers",
                  rank: reward.rank,
                  reward_coins: reward.reward_coins,
                },
              });
              if (res.ok) toast.success("Reward saved");
              else toast.error(res.error);
              onDone();
            }}
          >
            Save reward
          </Button>
        </div>
        <ul className="space-y-1 text-xs text-muted-foreground">
          {rewards.map((r) => (
            <li key={r.id}>
              {r.board} · rank {r.rank} →{" "}
              <CoinAmount value={r.reward_coins} iconClassName="h-3 w-3" /> Royal Coins
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
