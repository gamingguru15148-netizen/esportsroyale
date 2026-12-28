import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Gift, Plus, Trash2, Ticket } from "lucide-react";
import { CoinIcon } from "@/components/CoinIcon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { saveLuckyDraw } from "@/lib/lucky-draw-admin.functions";
import {
  LUCKY_DRAW_MAX_PRIZES,
  luckyDrawInputSchema,
  luckyDrawIssueMap,
  type LuckyDrawAdminView,
} from "@/lib/lucky-draw";

type PrizeDraft = {
  key: string;
  name: string;
  description: string;
  quantity: string;
};

function newPrize(): PrizeDraft {
  return { key: crypto.randomUUID(), name: "", description: "", quantity: "1" };
}

function parseWholeNumber(raw: string): number {
  if (raw.trim() === "") return Number.NaN;
  return Number(raw);
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block font-display text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
      >
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs font-semibold text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function LuckyDrawForm({
  initial,
  onSaved,
  onCancel,
}: {
  initial: LuckyDrawAdminView | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [entryFee, setEntryFee] = useState(String(initial?.entryFee ?? 10));
  const [totalSlots, setTotalSlots] = useState(String(initial?.totalSlots ?? 50));
  const [prizes, setPrizes] = useState<PrizeDraft[]>(() =>
    initial && initial.prizes.length > 0
      ? initial.prizes.map((prize) => ({
          key: crypto.randomUUID(),
          name: prize.name,
          description: prize.description,
          quantity: String(prize.quantity),
        }))
      : [newPrize()],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function clearErrors() {
    if (Object.keys(errors).length > 0) setErrors({});
    if (formError) setFormError(null);
  }

  function updatePrize(key: string, patch: Partial<PrizeDraft>) {
    clearErrors();
    setPrizes((current) =>
      current.map((prize) => (prize.key === key ? { ...prize, ...patch } : prize)),
    );
  }

  function addPrize() {
    if (prizes.length >= LUCKY_DRAW_MAX_PRIZES) return;
    clearErrors();
    setPrizes((current) => [...current, newPrize()]);
  }

  function removePrize(key: string) {
    if (prizes.length <= 1) return;
    clearErrors();
    setPrizes((current) => current.filter((prize) => prize.key !== key));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFormError(null);

    const parsed = luckyDrawInputSchema.safeParse({
      id: initial?.id ?? null,
      title,
      description,
      entryFee: parseWholeNumber(entryFee),
      totalSlots: parseWholeNumber(totalSlots),
      prizes: prizes.map((prize) => ({
        name: prize.name,
        description: prize.description,
        quantity: parseWholeNumber(prize.quantity),
      })),
    });
    if (!parsed.success) {
      setErrors(luckyDrawIssueMap(parsed.error));
      setFormError("Check the highlighted fields and try again.");
      return;
    }
    if (initial && parsed.data.totalSlots < initial.filledSlots) {
      const message = `Slots cannot be lower than the ${initial.filledSlots} players already joined.`;
      setErrors({ totalSlots: message });
      setFormError(message);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const result = await saveLuckyDraw({ data: parsed.data });
      if (!result.ok) {
        setFormError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success(initial ? "Lucky draw updated" : "Lucky draw created");
      onSaved();
    } catch {
      const message = "Could not save the lucky draw. Please try again.";
      setFormError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  const previewTitle = title.trim() || "Your draw title";
  const previewSlots = Number.isFinite(parseWholeNumber(totalSlots))
    ? parseWholeNumber(totalSlots)
    : 0;
  const previewFee = Number.isFinite(parseWholeNumber(entryFee)) ? parseWholeNumber(entryFee) : 0;
  const filledPrizes = prizes.filter((prize) => prize.name.trim().length > 0);

  return (
    <form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
      <DialogHeader>
        <p className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
          Lucky draw setup
        </p>
        <DialogTitle className="font-display text-xl font-black tracking-tight text-heading">
          {initial ? "Edit lucky draw" : "Create a lucky draw"}
        </DialogTitle>
        <DialogDescription>
          Set the ticket price, number of slots and prize list. Players join instantly with Royal
          Coins until every slot is taken.
        </DialogDescription>
      </DialogHeader>

      {formError && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive"
        >
          {formError}
        </p>
      )}

      <div className="space-y-3">
        <Field id="draw-title" label="Draw title" error={errors.title}>
          <Input
            id="draw-title"
            value={title}
            onChange={(event) => {
              clearErrors();
              setTitle(event.target.value);
            }}
            maxLength={100}
            placeholder="Friday Night Coin Drop"
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? "draw-title-error" : undefined}
            autoFocus
          />
        </Field>

        <Field
          id="draw-description"
          label="Description"
          hint="Shown on the player's ticket card."
          error={errors.description}
        >
          <Textarea
            id="draw-description"
            value={description}
            onChange={(event) => {
              clearErrors();
              setDescription(event.target.value);
            }}
            maxLength={500}
            rows={2}
            placeholder="One winner takes the top prize when entries close."
            className="min-h-20 rounded-lg border border-black bg-input px-3 py-2 text-base text-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 placeholder:text-muted-foreground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
            aria-invalid={Boolean(errors.description)}
            aria-describedby={errors.description ? "draw-description-error" : undefined}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            id="draw-fee"
            label="Entry fee (Royal Coins)"
            hint="Enter 0 to make the draw free."
            error={errors.entryFee}
          >
            <Input
              id="draw-fee"
              type="number"
              inputMode="numeric"
              min={0}
              max={100000}
              step={1}
              value={entryFee}
              onChange={(event) => {
                clearErrors();
                setEntryFee(event.target.value);
              }}
              aria-invalid={Boolean(errors.entryFee)}
              aria-describedby={errors.entryFee ? "draw-fee-error" : "draw-fee-hint"}
            />
          </Field>

          <Field
            id="draw-slots"
            label="Total slots"
            hint={
              initial && initial.filledSlots > 0
                ? `${initial.filledSlots} players already joined, so keep at least that many slots.`
                : "Joining stops automatically when every slot is filled."
            }
            error={errors.totalSlots}
          >
            <Input
              id="draw-slots"
              type="number"
              inputMode="numeric"
              min={Math.max(1, initial?.filledSlots ?? 1)}
              max={100000}
              step={1}
              value={totalSlots}
              onChange={(event) => {
                clearErrors();
                setTotalSlots(event.target.value);
              }}
              aria-invalid={Boolean(errors.totalSlots)}
              aria-describedby={errors.totalSlots ? "draw-slots-error" : "draw-slots-hint"}
            />
          </Field>
        </div>
      </div>

      <fieldset className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <legend className="font-display text-sm font-black uppercase tracking-wide">
            Prizes
          </legend>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="min-h-11"
            disabled={busy || prizes.length >= LUCKY_DRAW_MAX_PRIZES}
            onClick={addPrize}
          >
            <Plus className="h-4 w-4" />
            Add prize
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Add each prize and how many winners can claim it. You will pick winners after entries
          close.
        </p>
        {errors.prizes && <p className="text-xs font-semibold text-destructive">{errors.prizes}</p>}

        <div className="space-y-2">
          {prizes.map((prize, index) => {
            const nameError = errors[`prizes.${index}.name`];
            const quantityError = errors[`prizes.${index}.quantity`];
            const descriptionError = errors[`prizes.${index}.description`];
            const nameId = `prize-${index}-name`;
            const quantityId = `prize-${index}-quantity`;
            const descriptionId = `prize-${index}-description`;
            return (
              <div
                key={prize.key}
                className="space-y-2 rounded-xl border border-black bg-secondary/50 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    <Gift className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    Prize {index + 1}
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="min-h-11 min-w-11"
                    disabled={busy || prizes.length <= 1}
                    aria-label={`Remove prize ${index + 1}`}
                    title={
                      prizes.length <= 1 ? "A lucky draw needs at least one prize." : "Remove prize"
                    }
                    onClick={() => removePrize(prize.key)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_110px]">
                  <Field id={nameId} label="Prize name" error={nameError}>
                    <Input
                      id={nameId}
                      value={prize.name}
                      onChange={(event) => updatePrize(prize.key, { name: event.target.value })}
                      maxLength={100}
                      placeholder="500 Royal Coins"
                      aria-invalid={Boolean(nameError)}
                      aria-describedby={nameError ? `${nameId}-error` : undefined}
                    />
                  </Field>
                  <Field id={quantityId} label="How many" error={quantityError}>
                    <Input
                      id={quantityId}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={1000}
                      step={1}
                      value={prize.quantity}
                      onChange={(event) => updatePrize(prize.key, { quantity: event.target.value })}
                      aria-invalid={Boolean(quantityError)}
                      aria-describedby={quantityError ? `${quantityId}-error` : undefined}
                    />
                  </Field>
                </div>
                <Field id={descriptionId} label="Prize details (optional)" error={descriptionError}>
                  <Input
                    id={descriptionId}
                    value={prize.description}
                    onChange={(event) =>
                      updatePrize(prize.key, { description: event.target.value })
                    }
                    maxLength={200}
                    placeholder="Credited to the winner's wallet"
                    aria-invalid={Boolean(descriptionError)}
                    aria-describedby={descriptionError ? `${descriptionId}-error` : undefined}
                  />
                </Field>
              </div>
            );
          })}
        </div>
      </fieldset>

      <section
        aria-label="Ticket preview"
        className="rounded-xl border-2 border-dashed border-primary/50 bg-secondary/60 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-display text-[10px] font-bold uppercase tracking-[0.16em] text-primary">
            <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
            Ticket preview
          </span>
          <span className="inline-flex items-center gap-1 font-display text-xs font-bold tabular-nums text-gold">
            <CoinIcon className="h-3.5 w-3.5" />
            {previewFee > 0 ? `${previewFee.toLocaleString("en-IN")} to enter` : "Free entry"}
          </span>
        </div>
        <p className="mt-2 break-words font-display text-lg font-black leading-tight text-heading">
          {previewTitle}
        </p>
        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
          {description.trim() || "Add a short line so players know what is up for grabs."}
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <span className="rounded-full border border-black bg-card px-2.5 py-1 font-display text-[11px] font-bold tabular-nums text-foreground">
            {previewSlots > 0 ? `${previewSlots.toLocaleString("en-IN")} slots` : "Set slots"}
          </span>
          {filledPrizes.length > 0 ? (
            filledPrizes.slice(0, 3).map((prize) => (
              <span
                key={prize.key}
                className="max-w-full truncate rounded-full border border-black bg-gold/20 px-2.5 py-1 font-display text-[11px] font-bold text-foreground"
              >
                {prize.name.trim()}
                {Number(prize.quantity) > 1 ? ` ×${prize.quantity}` : ""}
              </span>
            ))
          ) : (
            <span className="text-[11px] font-semibold text-muted-foreground">
              Prizes appear here
            </span>
          )}
          {filledPrizes.length > 3 && (
            <span className="rounded-full border border-black bg-card px-2.5 py-1 font-display text-[11px] font-bold text-muted-foreground">
              +{filledPrizes.length - 3} more
            </span>
          )}
        </div>
      </section>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="secondary"
          className="min-h-11"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button type="submit" variant="glow" className="min-h-11" disabled={busy}>
          {busy ? "Saving…" : initial ? "Save changes" : "Create lucky draw"}
        </Button>
      </div>
    </form>
  );
}
