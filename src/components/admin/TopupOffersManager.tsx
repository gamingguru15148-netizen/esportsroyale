import { useState } from "react";
import { toast } from "sonner";
import { deleteTopupOffer, saveTopupOffer } from "@/lib/admin.functions";
import { topupOfferLabel } from "@/lib/topup-offers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Offer = { id: string; topup_amount: number; bonus_coins: number; active: boolean };

export function TopupOffersManager({
  offers,
  ready,
  onDone,
}: {
  offers: Offer[];
  ready: boolean;
  onDone: () => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [topupAmount, setTopupAmount] = useState("");
  const [bonusCoins, setBonusCoins] = useState("");
  const [busy, setBusy] = useState(false);

  function reset() {
    setEditingId(null);
    setTopupAmount("");
    setBonusCoins("");
  }

  async function onSave() {
    const amount = Number(topupAmount);
    const bonus = Number(bonusCoins);
    if (!Number.isInteger(amount) || amount < 1) {
      toast.error("Enter a top-up amount of at least ₹1.");
      return;
    }
    if (!Number.isInteger(bonus) || bonus < 1) {
      toast.error("Enter bonus coins of at least 1.");
      return;
    }
    setBusy(true);
    try {
      const res = await saveTopupOffer({
        data: {
          id: editingId,
          topup_amount: amount,
          bonus_coins: bonus,
          active: true,
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(editingId ? "Offer updated." : "Offer added.");
      reset();
      onDone();
    } catch {
      toast.error("Could not save the offer.");
    } finally {
      setBusy(false);
    }
  }

  async function onToggle(offer: Offer) {
    setBusy(true);
    try {
      const res = await saveTopupOffer({
        data: {
          id: offer.id,
          topup_amount: offer.topup_amount,
          bonus_coins: offer.bonus_coins,
          active: !offer.active,
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(offer.active ? "Offer paused." : "Offer activated.");
      onDone();
    } catch {
      toast.error("Could not update the offer.");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(offer: Offer) {
    setBusy(true);
    try {
      const res = await deleteTopupOffer({ data: { id: offer.id } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Offer deleted.");
      if (editingId === offer.id) reset();
      onDone();
    } catch {
      toast.error("Could not delete the offer.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="glass-panel space-y-4 rounded-xl p-4">
      <div>
        <h2 className="font-display text-sm font-bold uppercase tracking-wider">Top-up Offers</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Shown on the top-up page for users to apply. Example: "Top up ₹50 get 5 extra Royal
          Coins".
        </p>
      </div>

      {!ready && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
          Top-up offers could not be loaded. Apply the latest database migration, then reload this
          page.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="offer-amount">Top-up amount (₹)</Label>
          <Input
            id="offer-amount"
            inputMode="numeric"
            value={topupAmount}
            onChange={(e) => setTopupAmount(e.target.value.replace(/[^0-9]/g, ""))}
            placeholder="50"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="offer-bonus">Bonus Royal Coins</Label>
          <Input
            id="offer-bonus"
            inputMode="numeric"
            value={bonusCoins}
            onChange={(e) => setBonusCoins(e.target.value.replace(/[^0-9]/g, ""))}
            placeholder="5"
          />
        </div>
      </div>
      <div className="flex gap-2">
        <Button variant="success" disabled={busy} onClick={onSave}>
          {editingId ? "Save Offer" : "Add Offer"}
        </Button>
        {editingId && (
          <Button variant="outline" disabled={busy} onClick={reset}>
            Cancel
          </Button>
        )}
      </div>

      <div className="space-y-2">
        {offers.length === 0 ? (
          <p className="rounded-lg border bg-muted/40 p-3 text-center text-xs text-muted-foreground">
            No offers yet. Add your first offer above.
          </p>
        ) : (
          offers.map((offer) => (
            <div
              key={offer.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 p-3"
            >
              <div className="min-w-0">
                <p className="font-display text-sm font-bold">{topupOfferLabel(offer)}</p>
                <p
                  className={`text-[11px] font-bold uppercase tracking-wider ${
                    offer.active ? "text-success" : "text-muted-foreground"
                  }`}
                >
                  {offer.active ? "Active" : "Paused"}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setEditingId(offer.id);
                    setTopupAmount(String(offer.topup_amount));
                    setBonusCoins(String(offer.bonus_coins));
                  }}
                >
                  Edit
                </Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => onToggle(offer)}>
                  {offer.active ? "Pause" : "Activate"}
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => onDelete(offer)}
                >
                  Delete
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
