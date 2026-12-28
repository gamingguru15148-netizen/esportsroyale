import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Loader2, Swords } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CoinAmount, CoinIcon } from "@/components/CoinIcon";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { createChallenge } from "@/lib/app.functions";
import {
  EMPTY_CHALLENGE_DRAFT,
  FORMAT_OPTIONS,
  HEADSHOT_OPTIONS,
  MIN_ENTRY_FEE,
  MODE_OPTIONS,
  calculateChallengeBreakdown,
  calculateChallengePrize,
  formatName,
  headshotName,
  modeName,
  newIdempotencyKey,
  sanitizeEntryFeeInput,
  validateEntryFee,
  type ChallengeDraft,
  type ChallengeRow,
} from "@/lib/challenge";
import { cn } from "@/lib/utils";

const STEP_COUNT = 4;
const EXIT_MS = 140;

const STEP_COPY = [
  {
    title: "Clash Squad or Lone Wolf?",
    hint: "Pick the mode for this duel.",
  },
  {
    title: "1v1 or 2v2?",
    hint: "Choose how many players fight on each side.",
  },
  {
    title: "Only Headshot?",
    hint: "",
  },
  {
    title: "Entry fee?",
    hint: "Set the stake in Royal Coins. Minimum 5 RC.",
  },
] as const;

const OPTION_BUTTON =
  "relative flex min-h-28 w-full flex-col items-start justify-between gap-2 rounded-[var(--radius)] border p-4 text-left transition-[transform,border-color,background-color,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:border-primary/70 hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card active:translate-y-0 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";

function StepProgress({ current, total }: { current: number; total: number }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          {current > total ? "Review" : `Step ${current} of ${total}`}
        </span>
        <span className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
          Create Challenge
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Challenge setup progress"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={Math.min(current, total)}
        aria-valuetext={current > total ? "Summary" : `Step ${current} of ${total}`}
        className="grid grid-cols-4 gap-1.5"
      >
        {Array.from({ length: total }, (_, index) => (
          <span
            key={index}
            className={cn(
              "h-1.5 rounded-full transition-colors duration-200",
              index < current ? "bg-primary" : "bg-border",
            )}
          />
        ))}
      </div>
    </div>
  );
}

export function CreateChallengeWizard({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (challenge: ChallengeRow) => void;
}) {
  const reduceMotion = usePrefersReducedMotion();
  const contentRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);

  const [step, setStep] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [enterKey, setEnterKey] = useState(0);
  const [draft, setDraft] = useState<ChallengeDraft>(EMPTY_CHALLENGE_DRAFT);
  const [entryInput, setEntryInput] = useState("");
  const [feeError, setFeeError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => newIdempotencyKey());

  const reset = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    setStep(0);
    setLeaving(false);
    setEnterKey(0);
    setDraft(EMPTY_CHALLENGE_DRAFT);
    setEntryInput("");
    setFeeError("");
    setSubmitError("");
    setSubmitting(false);
    setIdempotencyKey(newIdempotencyKey());
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleOpenChange = (next: boolean) => {
    if (submitting && !next) return;
    if (!next) reset();
    onOpenChange(next);
  };

  const goTo = (next: number) => {
    if (leaving || timerRef.current !== null) return;
    setSubmitError("");
    if (reduceMotion) {
      setStep(next);
      setEnterKey((key) => key + 1);
      return;
    }
    setLeaving(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setStep(next);
      setLeaving(false);
      setEnterKey((key) => key + 1);
    }, EXIT_MS);
  };

  const chooseOption = <K extends "mode" | "format" | "headshotOnly">(
    key: K,
    value: NonNullable<ChallengeDraft[K]>,
  ) => {
    if (leaving || timerRef.current !== null) return;
    setDraft((current) => ({ ...current, [key]: value }));
    if (step < STEP_COUNT - 1) goTo(step + 1);
  };

  const handleBack = () => {
    if (step > 0) goTo(step - 1);
  };

  const handleReview = () => {
    if (leaving || submitting || timerRef.current !== null) return;
    const result = validateEntryFee(entryInput);
    if (!result.ok) {
      setFeeError(result.error);
      return;
    }
    setFeeError("");
    setDraft((current) => ({ ...current, entryFee: result.value }));
    goTo(STEP_COUNT);
  };

  const handleConfirm = async () => {
    if (submitting) return;
    const { mode, format, headshotOnly, entryFee } = draft;
    if (
      !mode ||
      !format ||
      headshotOnly === null ||
      entryFee === null ||
      entryFee < MIN_ENTRY_FEE
    ) {
      setSubmitError("Complete all four steps before posting your challenge.");
      return;
    }
    setSubmitting(true);
    setSubmitError("");
    try {
      const result = await createChallenge({
        data: { mode, format, headshotOnly, entryFee, idempotencyKey },
      });
      if (!result.ok) {
        setSubmitError(result.error);
        setSubmitting(false);
        return;
      }
      if (result.duplicate) {
        toast.success("This challenge was already created — no extra Royal Coins were charged.");
      } else {
        toast.success(
          `Challenge is live in the lobby. ${result.challenge.prize.toLocaleString("en-IN")} Royal Coins prize pool, ${entryFee.toLocaleString("en-IN")} Royal Coins entry fee deducted.`,
        );
      }
      onCreated?.(result.challenge as ChallengeRow);
      reset();
      onOpenChange(false);
    } catch {
      setSubmitError("Could not post your challenge. Check your connection and try again.");
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      const target = contentRef.current?.querySelector<HTMLElement>("[data-step-focus]");
      target?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, step, enterKey]);

  const isSummary = step === STEP_COUNT;
  const currentCopy = isSummary ? null : STEP_COPY[step];
  const breakdown =
    draft.entryFee !== null && draft.format !== null
      ? calculateChallengeBreakdown(draft.entryFee, draft.format)
      : null;
  const prize = breakdown?.prize ?? 0;
  const parsedFee = validateEntryFee(entryInput);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        ref={contentRef}
        className="challenge-wizard max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-lg gap-0 overflow-y-auto rounded-[var(--radius)] border border-border bg-card p-0 text-foreground shadow-[var(--shadow-card)] ring-0 sm:w-full"
      >
        <div className="flex items-start justify-between gap-4 border-b border-border py-5 pl-5 pr-12 sm:pl-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/15 text-primary">
              <Swords className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <DialogTitle className="font-display text-lg font-bold text-foreground">
                New Challenge
              </DialogTitle>
            </div>
          </div>
        </div>

        <div className="space-y-5 px-5 py-5 sm:px-6 sm:py-6">
          <StepProgress current={isSummary ? STEP_COUNT + 1 : step + 1} total={STEP_COUNT} />

          <p className="sr-only" aria-live="polite">
            {isSummary
              ? "Summary. Review your challenge."
              : `Step ${step + 1} of ${STEP_COUNT}. ${currentCopy?.title}`}
          </p>

          <div
            key={`${step}-${enterKey}`}
            className={cn("space-y-5", leaving ? "step-exit" : "step-enter")}
          >
            {isSummary ? (
              <>
                <div className="space-y-1.5">
                  <h2 className="font-display text-2xl font-extrabold tracking-tight text-white">
                    Ready to post?
                  </h2>
                  <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
                    Check the terms below. Nothing is created until you press Confirm.
                  </DialogDescription>
                </div>

                <dl className="divide-y divide-border overflow-hidden rounded-[var(--radius)] border border-border bg-secondary/40">
                  <div className="flex items-center justify-between gap-4 px-4 py-3">
                    <dt className="text-sm text-muted-foreground">Mode</dt>
                    <dd className="font-display text-sm font-bold text-foreground">
                      {draft.mode ? modeName(draft.mode) : "—"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 px-4 py-3">
                    <dt className="text-sm text-muted-foreground">Format</dt>
                    <dd className="font-display text-sm font-bold text-foreground">
                      {draft.format ? formatName(draft.format) : "—"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 px-4 py-3">
                    <dt className="text-sm text-muted-foreground">Headshot setting</dt>
                    <dd className="font-display text-sm font-bold text-foreground">
                      {draft.headshotOnly === null ? "—" : draft.headshotOnly ? "Yes" : "No"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 px-4 py-3">
                    <dt className="text-sm text-muted-foreground">Entry fee</dt>
                    <dd>
                      <CoinAmount
                        value={draft.entryFee ?? 0}
                        className="text-base text-foreground"
                      />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 px-4 py-3">
                    <dt className="text-sm text-muted-foreground">
                      Total entry fees ({breakdown?.playerCount ?? 0} players)
                    </dt>
                    <dd>
                      <CoinAmount
                        value={breakdown?.totalEntryFees ?? 0}
                        className="text-base text-foreground"
                      />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 px-4 py-3">
                    <dt className="text-sm text-muted-foreground">Commission (10%)</dt>
                    <dd>
                      <CoinAmount
                        value={breakdown?.commission ?? 0}
                        className="text-base text-muted-foreground"
                      />
                    </dd>
                  </div>
                </dl>

                <div className="flex items-center justify-between gap-4 rounded-[var(--radius)] border border-primary/40 bg-primary/10 px-4 py-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                      Calculated prize
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Prize pool: total entry fees minus 10% commission
                    </p>
                  </div>
                  <CoinAmount
                    value={prize}
                    className="text-2xl text-primary sm:text-3xl"
                    iconClassName="h-7 w-7"
                  />
                </div>

                <p className="text-xs leading-relaxed text-muted-foreground">
                  Confirming deducts your entry fee of{" "}
                  {(draft.entryFee ?? 0).toLocaleString("en-IN")} Royal Coins from your wallet.
                  Final amounts are calculated and verified on the server.
                </p>

                {submitError ? (
                  <p
                    role="alert"
                    className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
                  >
                    {submitError}
                  </p>
                ) : null}

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button
                    type="button"
                    variant="cancel"
                    className="h-12 ring-border/60"
                    onClick={() => handleOpenChange(false)}
                    disabled={submitting}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    className="h-12 border-primary ring-primary/40"
                    data-step-focus
                    onClick={handleConfirm}
                    disabled={submitting}
                    aria-busy={submitting}
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Posting…
                      </>
                    ) : (
                      <>
                        Confirm
                        <CoinIcon className="h-4 w-4" />
                      </>
                    )}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <h2
                    id="challenge-step-title"
                    className="font-display text-2xl font-extrabold tracking-tight text-white"
                  >
                    {currentCopy?.title}
                  </h2>
                  {currentCopy?.hint ? (
                    <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
                      {currentCopy.hint}
                    </DialogDescription>
                  ) : null}
                </div>

                {step === 0 ? (
                  <div
                    role="group"
                    aria-labelledby="challenge-step-title"
                    className="grid grid-cols-2 gap-3"
                  >
                    {MODE_OPTIONS.map((option, index) => {
                      const selected = draft.mode === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={selected}
                          data-step-focus={index === 0 ? "" : undefined}
                          className={cn(
                            OPTION_BUTTON,
                            selected
                              ? "border-primary bg-primary/15 shadow-[0_0_0_1px_var(--primary)]"
                              : "border-border bg-secondary/40",
                          )}
                          onClick={() => chooseOption("mode", option.value)}
                        >
                          {selected ? (
                            <Check
                              className="absolute right-3 top-3 h-4 w-4 text-primary"
                              aria-hidden="true"
                            />
                          ) : null}
                          <span className="font-display text-3xl font-extrabold tracking-tight text-foreground">
                            {option.label}
                          </span>
                          <span className="space-y-0.5">
                            <span className="block text-sm font-semibold text-foreground">
                              {option.name}
                            </span>
                            <span className="block text-xs leading-snug text-muted-foreground">
                              {option.hint}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                {step === 1 ? (
                  <div
                    role="group"
                    aria-labelledby="challenge-step-title"
                    className="grid grid-cols-2 gap-3"
                  >
                    {FORMAT_OPTIONS.map((option, index) => {
                      const selected = draft.format === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={selected}
                          data-step-focus={index === 0 ? "" : undefined}
                          className={cn(
                            OPTION_BUTTON,
                            selected
                              ? "border-primary bg-primary/15 shadow-[0_0_0_1px_var(--primary)]"
                              : "border-border bg-secondary/40",
                          )}
                          onClick={() => chooseOption("format", option.value)}
                        >
                          {selected ? (
                            <Check
                              className="absolute right-3 top-3 h-4 w-4 text-primary"
                              aria-hidden="true"
                            />
                          ) : null}
                          <span className="font-display text-3xl font-extrabold tracking-tight text-foreground">
                            {option.label}
                          </span>
                          <span className="text-sm font-semibold text-foreground">
                            {option.hint}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                {step === 2 ? (
                  <div
                    role="group"
                    aria-labelledby="challenge-step-title"
                    className="grid grid-cols-2 gap-3"
                  >
                    {HEADSHOT_OPTIONS.map((option, index) => {
                      const selected = draft.headshotOnly === option.value;
                      return (
                        <button
                          key={option.label}
                          type="button"
                          aria-pressed={selected}
                          data-step-focus={index === 0 ? "" : undefined}
                          className={cn(
                            OPTION_BUTTON,
                            "items-center justify-center",
                            selected
                              ? "border-primary bg-primary/15 shadow-[0_0_0_1px_var(--primary)]"
                              : "border-border bg-secondary/40",
                          )}
                          onClick={() => chooseOption("headshotOnly", option.value)}
                        >
                          {selected ? (
                            <Check
                              className="absolute right-3 top-3 h-4 w-4 text-primary"
                              aria-hidden="true"
                            />
                          ) : null}
                          <span className="font-display text-3xl font-extrabold tracking-tight text-foreground">
                            {option.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                {step === 3 ? (
                  <form
                    className="space-y-4"
                    noValidate
                    onSubmit={(event) => {
                      event.preventDefault();
                      handleReview();
                    }}
                  >
                    <div className="space-y-2">
                      <label
                        htmlFor="challenge-entry-fee"
                        className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground"
                      >
                        Entry fee in Royal Coins
                      </label>
                      <div className="relative">
                        <CoinIcon
                          className="pointer-events-none absolute left-4 top-1/2 h-6 w-6 -translate-y-1/2"
                          title=""
                        />
                        <input
                          id="challenge-entry-fee"
                          name="entryFee"
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          autoComplete="off"
                          enterKeyHint="next"
                          placeholder="5"
                          data-step-focus
                          value={entryInput}
                          aria-invalid={feeError ? true : undefined}
                          aria-describedby="challenge-fee-help challenge-fee-error"
                          onChange={(event) => {
                            const next = sanitizeEntryFeeInput(event.target.value);
                            setEntryInput(next);
                            if (feeError) setFeeError("");
                          }}
                          className={cn(
                            "h-14 w-full rounded-[var(--radius)] border bg-input pl-12 pr-4 font-display text-2xl font-bold tabular-nums text-foreground outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
                            feeError
                              ? "border-destructive"
                              : "border-border focus-visible:border-primary",
                          )}
                        />
                      </div>
                      <p id="challenge-fee-help" className="text-xs text-muted-foreground">
                        Minimum {MIN_ENTRY_FEE} Royal Coins. Numbers only.
                        {parsedFee.ok ? (
                          <>
                            {" "}
                            Winner takes{" "}
                            <CoinAmount
                              value={calculateChallengePrize(
                                parsedFee.value,
                                draft.format ?? "1v1",
                              )}
                              className="inline-flex text-primary"
                              iconClassName="h-3.5 w-3.5"
                            />
                            .
                          </>
                        ) : null}
                      </p>
                      {feeError ? (
                        <p
                          id="challenge-fee-error"
                          role="alert"
                          className="text-sm font-medium text-destructive"
                        >
                          {feeError}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-12 px-3"
                        onClick={handleBack}
                        disabled={submitting}
                      >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        Back
                      </Button>
                      <Button
                        type="submit"
                        className="h-12 border-primary ring-primary/40"
                        disabled={submitting}
                      >
                        Review challenge
                      </Button>
                    </div>
                  </form>
                ) : step > 0 ? (
                  <div className="flex items-center justify-between">
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-12 px-3"
                      onClick={handleBack}
                      disabled={leaving || submitting}
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      Back
                    </Button>
                    <span className="text-xs text-muted-foreground">
                      Select an answer to continue
                    </span>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
