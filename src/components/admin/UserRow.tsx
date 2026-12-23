import { useState } from "react";
import { toast } from "sonner";
import { adjustUserCoins, setUserBanned } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CoinAmount } from "@/components/CoinIcon";

export function UserRow({
  profile,
  onDone,
}: {
  profile: {
    id: string;
    username: string;
    phone: string | null;
    coins: number;
    banned: boolean;
  };
  onDone: () => void;
}) {
  const [amount, setAmount] = useState("");

  return (
    <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-xl p-3">
      <div className="min-w-0">
        <p className="truncate font-display text-sm font-bold">
          {profile.username} {profile.banned && <span className="text-destructive">(banned)</span>}
        </p>
        <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
          {profile.phone ?? "No phone"} ·{" "}
          <CoinAmount value={profile.coins} iconClassName="h-3.5 w-3.5" /> Royal Coins
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Input
          className="w-24"
          placeholder="+/- Royal Coins"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9-]/g, ""))}
        />
        <Button
          size="sm"
          variant="secondary"
          onClick={async () => {
            const res = await adjustUserCoins({
              data: { userId: profile.id, amount: Number(amount || 0), note: "Manual adjustment" },
            });
            if (res.ok) toast.success("Royal Coins updated");
            else toast.error(res.error);
            setAmount("");
            onDone();
          }}
        >
          Apply
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            await setUserBanned({ data: { userId: profile.id, banned: !profile.banned } });
            toast.success(profile.banned ? "Unbanned" : "Banned");
            onDone();
          }}
        >
          {profile.banned ? "Unban" : "Ban"}
        </Button>
      </div>
    </div>
  );
}
