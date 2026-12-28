import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { CalendarClock, Clock, Shield, Users } from "lucide-react";
import { CoinIcon } from "@/components/CoinIcon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveTournament } from "@/lib/admin.functions";
import {
  calculateTournamentPrizePool,
  generateTournamentTitle,
  tournamentInputSchema,
  type MatchTypeKey,
  type TeamModeKey,
} from "@/lib/tournament-input";

export type AdminTournament = {
  id: string;
  title: string;
  game: string;
  map: string | null;
  mode: string | null;
  team_mode: string;
  match_type: string;
  survival_payouts: unknown;
  custom_description: string | null;
  entry_fee: number;
  prize_pool: number;
  per_kill: number;
  total_slots: number;
  start_time: string;
  room_id: string | null;
  room_password: string | null;
  release_at: string | null;
  status: string;
  registration_closes_at?: string | null;
  rules?: string | null;
};

const MODES: Array<{ value: TeamModeKey; label: string }> = [
  { value: "solo", label: "Solo" },
  { value: "duo", label: "Duo" },
  { value: "squad", label: "Squad" },
];

const MATCH_TYPES: Array<{ value: MatchTypeKey; label: string }> = [
  { value: "survival", label: "Survival" },
  { value: "per_kill", label: "Per Kill" },
  { value: "custom", label: "Custom" },
];

const RELEASE_OFFSET_MINUTES = 15;

const SELECT_CLASS =
  "h-11 w-full rounded-lg border border-black bg-input px-3 text-sm font-semibold text-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 outline-none focus-visible:ring-2 focus-visible:ring-ring";

const TEXTAREA_CLASS =
  "w-full rounded-lg border border-black bg-input px-3 py-2 text-sm text-foreground shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 outline-none placeholder:text-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-ring";

const OPTION_CLASS = "bg-[#003259] text-white";

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function offsetLocalInput(value: string, minutes: number): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  date.setMinutes(date.getMinutes() - minutes);
  return toLocalInput(date.toISOString());
}

function normalizePayouts(raw: unknown): Array<{ rank: number; prize: number }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => ({
      rank: Number((item as { rank?: unknown })?.rank ?? 0),
      prize: Number((item as { prize?: unknown })?.prize ?? 0),
    }))
    .filter((item) => item.rank > 0)
    .sort((a, b) => a.rank - b.rank);
}

function resizePayouts(current: Array<{ rank: number; prize: number }>, count: number) {
  return Array.from({ length: count }, (_, index) => {
    const rank = index + 1;
    return current.find((payout) => payout.rank === rank) ?? { rank, prize: 0 };
  });
}

type Errors = Record<string, string>;

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs font-medium text-[#ffb4ad]">
      {message}
    </p>
  );
}

function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3 border-t border-white/10 pt-5 first:border-t-0 first:pt-0">
      <div>
        <h3 className="font-display text-sm font-black uppercase tracking-wide text-foreground">
          {title}
        </h3>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

export function TournamentForm({
  initial,
  onSaved,
  onCancel,
}: {
  initial?: AdminTournament | null;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const editing = Boolean(initial?.id);
  const [teamMode, setTeamMode] = useState<TeamModeKey>(
    (initial?.team_mode as TeamModeKey) || "solo",
  );
  const [matchType, setMatchType] = useState<MatchTypeKey>(
    (initial?.match_type as MatchTypeKey) || "survival",
  );
  const [name, setName] = useState(initial?.title ?? "");
  const [payouts, setPayouts] = useState(() => {
    const existing = normalizePayouts(initial?.survival_payouts);
    return existing.length > 0 ? existing : resizePayouts([], 3);
  });
  const [perKill, setPerKill] = useState(String(initial?.per_kill ?? ""));
  const [customDescription, setCustomDescription] = useState(initial?.custom_description ?? "");
  const [entryFee, setEntryFee] = useState(String(initial?.entry_fee ?? ""));
  const [slots, setSlots] = useState(String(initial?.total_slots ?? ""));
  const [startTime, setStartTime] = useState(() => toLocalInput(initial?.start_time));
  const [closeTime, setCloseTime] = useState(() => {
    if (initial?.registration_closes_at) return toLocalInput(initial.registration_closes_at);
    return offsetLocalInput(toLocalInput(initial?.start_time), RELEASE_OFFSET_MINUTES);
  });
  const [closeTouched, setCloseTouched] = useState(Boolean(initial?.registration_closes_at));
  const [releaseTime, setReleaseTime] = useState(() => {
    if (initial?.release_at) return toLocalInput(initial.release_at);
    return offsetLocalInput(toLocalInput(initial?.start_time), RELEASE_OFFSET_MINUTES);
  });
  const [releaseTouched, setReleaseTouched] = useState(Boolean(initial?.release_at));
  const [roomId, setRoomId] = useState(initial?.room_id ?? "");
  const [roomPassword, setRoomPassword] = useState(initial?.room_password ?? "");
  const [rules, setRules] = useState(initial?.rules ?? "");
  const [status, setStatus] = useState(initial?.status || "upcoming");
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const generatedName = useMemo(
    () =>
      generateTournamentTitle({
        team_mode: teamMode,
        match_type: matchType,
        custom_description: customDescription,
      }),
    [teamMode, matchType, customDescription],
  );

  const prizePool = useMemo(
    () =>
      calculateTournamentPrizePool({
        match_type: matchType,
        survival_payouts: payouts,
        per_kill: Number(perKill) || 0,
        total_slots: Number(slots) || 0,
      }),
    [matchType, payouts, perKill, slots],
  );

  function handleStartChange(value: string) {
    setStartTime(value);
    if (!closeTouched) setCloseTime(offsetLocalInput(value, RELEASE_OFFSET_MINUTES));
    if (!releaseTouched) setReleaseTime(offsetLocalInput(value, RELEASE_OFFSET_MINUTES));
  }

  function clearError(key: string) {
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function changePayoutCount(count: number) {
    setPayouts((current) => resizePayouts(current, count));
    clearError("survival_payouts");
  }

  function setPayoutPrize(rank: number, value: string) {
    setPayouts((current) =>
      current.map((payout) =>
        payout.rank === rank ? { ...payout, prize: Number(value) || 0 } : payout,
      ),
    );
    clearError("survival_payouts");
  }

  async function submit() {
    const startIso = fromLocalInput(startTime);
    const closeIso = fromLocalInput(closeTime);
    const releaseIso = fromLocalInput(releaseTime);

    const candidate = {
      id: initial?.id ?? null,
      title: name.trim(),
      game: initial?.game || "Free Fire",
      map: initial?.map || null,
      mode: (initial?.mode as "BR" | "CS" | "LW" | null) || "BR",
      team_mode: teamMode,
      match_type: matchType,
      survival_payouts: matchType === "survival" ? payouts : [],
      custom_description: matchType === "custom" ? customDescription : null,
      entry_fee: Number(entryFee),
      per_kill: matchType === "per_kill" ? Number(perKill) : 0,
      total_slots: Number(slots),
      start_time: startIso ?? "",
      registration_closes_at: closeIso,
      room_id: roomId.trim() || null,
      room_password: roomPassword.trim() || null,
      release_at: releaseIso,
      status,
      rules: rules.trim() || null,
    };

    const parsed = tournamentInputSchema.safeParse(candidate);
    const nextErrors: Errors = {};
    if (!startIso) nextErrors.start_time = "Pick the match start time.";
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path.join(".") || "form";
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
    }
    if (
      matchType === "survival" &&
      payouts.some((p) => p.prize <= 0) &&
      !nextErrors["survival_payouts"]
    ) {
      nextErrors["survival_payouts"] = "Every Survival rank needs a prize above zero.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      toast.error("Check the highlighted fields before saving.");
      return;
    }

    setBusy(true);
    try {
      const res = await saveTournament({ data: candidate });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(editing ? "Tournament updated" : "Tournament created");
      if (!editing) {
        setName("");
        setCustomDescription("");
        setEntryFee("");
        setSlots("");
        setStartTime("");
        setCloseTime("");
        setCloseTouched(false);
        setReleaseTime("");
        setReleaseTouched(false);
        setRoomId("");
        setRoomPassword("");
        setRules("");
        setPayouts(resizePayouts([], 3));
        setPerKill("");
        setErrors({});
      }
      onSaved();
    } catch {
      toast.error("Could not save the tournament. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const rankCount = payouts.length;
  const rankOptions = [3, 6, 8].includes(rankCount) ? [3, 6, 8] : [rankCount, 3, 6, 8];

  return (
    <section aria-labelledby="tournament-form-title" className="tournament-form space-y-5">
      <header className="space-y-1 border-b border-white/10 pb-4 pr-8">
        <span className="font-display text-[11px] font-bold tracking-[0.18em] text-primary">
          ROYAL COINS LEAGUE · ADMIN
        </span>
        <h2
          id="tournament-form-title"
          className="font-display text-xl font-black tracking-tight text-foreground"
        >
          {editing ? `Edit ${initial?.title}` : "Set up a tournament"}
        </h2>
        <p className="text-sm text-muted-foreground">
          Fill in the format, prizes and schedule — the card preview updates as you type.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-5">
          <FormSection title="Format">
            <fieldset className="space-y-2">
              <legend className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                Mode
              </legend>
              <div role="group" aria-label="Mode" className="grid grid-cols-3 gap-2">
                {MODES.map((mode) => {
                  const active = teamMode === mode.value;
                  return (
                    <button
                      key={mode.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTeamMode(mode.value)}
                      className={`min-h-11 rounded-lg border px-3 font-display text-sm font-bold transition-[filter,background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-px ${
                        active
                          ? "border-black bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                          : "border-black bg-secondary text-secondary-foreground shadow-[var(--shadow-button)] hover:brightness-110"
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                Match type
              </legend>
              <div role="group" aria-label="Match type" className="grid grid-cols-3 gap-2">
                {MATCH_TYPES.map((type) => {
                  const active = matchType === type.value;
                  return (
                    <button
                      key={type.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setMatchType(type.value)}
                      className={`min-h-11 rounded-lg border px-3 font-display text-sm font-bold transition-[filter,background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-px ${
                        active
                          ? "border-black bg-primary text-primary-foreground shadow-[var(--shadow-button)]"
                          : "border-black bg-secondary text-secondary-foreground shadow-[var(--shadow-button)] hover:brightness-110"
                      }`}
                    >
                      {type.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {matchType === "survival" && (
              <div className="step-enter space-y-3 rounded-lg border border-border bg-card/70 p-3 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label
                    htmlFor="survival-ranks"
                    className="flex items-center gap-2 text-xs font-bold text-foreground"
                  >
                    <Shield className="h-4 w-4 text-primary" /> Top ranks paid
                  </Label>
                  <select
                    id="survival-ranks"
                    value={rankCount}
                    onChange={(e) => changePayoutCount(Number(e.target.value))}
                    className={`${SELECT_CLASS} sm:w-36`}
                  >
                    {rankOptions.map((count) => (
                      <option key={count} value={count} className={OPTION_CLASS}>
                        Top {count}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {payouts.map((payout) => (
                    <div key={payout.rank} className="space-y-1.5">
                      <Label
                        htmlFor={`prize-rank-${payout.rank}`}
                        className="text-[11px] font-bold text-muted-foreground"
                      >
                        Rank #{payout.rank} prize
                      </Label>
                      <div className="relative">
                        <CoinIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
                        <Input
                          id={`prize-rank-${payout.rank}`}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          value={payout.prize || ""}
                          onChange={(e) => setPayoutPrize(payout.rank, e.target.value)}
                          className="h-11 pl-9 tabular-nums"
                          aria-invalid={Boolean(errors["survival_payouts"])}
                          placeholder="0"
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <FieldError id="survival-payouts-error" message={errors["survival_payouts"]} />
              </div>
            )}

            {matchType === "per_kill" && (
              <div className="step-enter space-y-2 rounded-lg border border-border bg-card/70 p-3 sm:p-4">
                <Label htmlFor="per-kill" className="text-xs font-bold text-foreground">
                  Price per kill
                </Label>
                <div className="relative sm:max-w-xs">
                  <CoinIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
                  <Input
                    id="per-kill"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={perKill}
                    onChange={(e) => {
                      setPerKill(e.target.value);
                      clearError("per_kill");
                    }}
                    placeholder="e.g. 15"
                    className="h-11 pl-9 tabular-nums"
                    aria-invalid={Boolean(errors.per_kill)}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Royal Coins awarded for each elimination.
                </p>
                <FieldError id="per-kill-error" message={errors.per_kill} />
              </div>
            )}

            {matchType === "custom" && (
              <div className="step-enter space-y-2 rounded-lg border border-border bg-card/70 p-3 sm:p-4">
                <Label htmlFor="custom-description" className="text-xs font-bold text-foreground">
                  Custom match description
                </Label>
                <textarea
                  id="custom-description"
                  value={customDescription}
                  maxLength={500}
                  rows={3}
                  placeholder="e.g. No revive, pistol only, 20 minutes"
                  onChange={(e) => {
                    setCustomDescription(e.target.value);
                    clearError("custom_description");
                  }}
                  className={TEXTAREA_CLASS}
                  aria-invalid={Boolean(errors.custom_description)}
                />
                <p className="text-xs text-muted-foreground">
                  Shown on the tournament card and used to build the name.
                </p>
                <FieldError id="custom-description-error" message={errors.custom_description} />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="tournament-name" className="text-xs font-bold text-foreground">
                Tournament name{" "}
                <span className="font-normal normal-case tracking-normal text-muted-foreground">
                  (optional)
                </span>
              </Label>
              <Input
                id="tournament-name"
                value={name}
                maxLength={80}
                placeholder={generatedName}
                onChange={(e) => setName(e.target.value)}
                className="h-11"
              />
              <p className="text-xs text-muted-foreground">
                Leave empty to use{" "}
                <span className="font-semibold text-primary">{generatedName}</span>
              </p>
            </div>
          </FormSection>

          <FormSection title="Entry & capacity">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="entry-fee" className="text-xs font-bold text-foreground">
                  Entry fee
                </Label>
                <div className="relative">
                  <CoinIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
                  <Input
                    id="entry-fee"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={entryFee}
                    onChange={(e) => {
                      setEntryFee(e.target.value);
                      clearError("entry_fee");
                    }}
                    placeholder="e.g. 150"
                    className="h-11 pl-9 tabular-nums"
                    aria-invalid={Boolean(errors.entry_fee)}
                  />
                </div>
                <FieldError id="entry-fee-error" message={errors.entry_fee} />
              </div>
              <div className="space-y-1.5">
                <Label
                  htmlFor="total-slots"
                  className="flex items-center gap-2 text-xs font-bold text-foreground"
                >
                  <Users className="h-4 w-4 text-primary" /> Slots
                </Label>
                <Input
                  id="total-slots"
                  type="number"
                  inputMode="numeric"
                  min={2}
                  value={slots}
                  onChange={(e) => {
                    setSlots(e.target.value);
                    clearError("total_slots");
                  }}
                  placeholder="e.g. 40"
                  className="h-11 tabular-nums"
                  aria-invalid={Boolean(errors.total_slots)}
                />
                <FieldError id="total-slots-error" message={errors.total_slots} />
              </div>
            </div>
          </FormSection>

          <FormSection title="Schedule">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label
                  htmlFor="start-time"
                  className="flex items-center gap-2 text-xs font-bold text-foreground"
                >
                  <CalendarClock className="h-4 w-4 text-primary" /> Start time
                </Label>
                <Input
                  id="start-time"
                  type="datetime-local"
                  value={startTime}
                  onChange={(e) => {
                    handleStartChange(e.target.value);
                    clearError("start_time");
                  }}
                  className="h-11 tabular-nums"
                  aria-invalid={Boolean(errors.start_time)}
                />
                <FieldError id="start-time-error" message={errors.start_time} />
              </div>
              <div className="space-y-1.5">
                <Label
                  htmlFor="close-time"
                  className="flex items-center gap-2 text-xs font-bold text-foreground"
                >
                  <Clock className="h-4 w-4 text-primary" /> Registration closes
                </Label>
                <Input
                  id="close-time"
                  type="datetime-local"
                  value={closeTime}
                  onChange={(e) => {
                    setCloseTime(e.target.value);
                    setCloseTouched(true);
                    clearError("registration_closes_at");
                  }}
                  className="h-11 tabular-nums"
                  aria-invalid={Boolean(errors.registration_closes_at)}
                />
                <FieldError id="close-time-error" message={errors.registration_closes_at} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="room-release" className="text-xs font-bold text-foreground">
                  Room details release time
                </Label>
                <Input
                  id="room-release"
                  type="datetime-local"
                  value={releaseTime}
                  onChange={(e) => {
                    setReleaseTime(e.target.value);
                    setReleaseTouched(true);
                  }}
                  className="h-11 tabular-nums sm:max-w-xs"
                  aria-invalid={Boolean(errors.release_at)}
                />
                <p className="text-xs text-muted-foreground">
                  Defaults to 15 minutes before the start time. Change it any time before saving.
                </p>
                <FieldError id="room-release-error" message={errors.release_at} />
              </div>
            </div>
          </FormSection>

          <FormSection
            title="Room & rules"
            description="Shared with players when room details release."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="room-id" className="text-xs font-bold text-foreground">
                  Room ID
                </Label>
                <Input
                  id="room-id"
                  value={roomId}
                  maxLength={40}
                  onChange={(e) => setRoomId(e.target.value)}
                  placeholder="e.g. 8842190"
                  className="h-11"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="room-password" className="text-xs font-bold text-foreground">
                  Room password
                </Label>
                <Input
                  id="room-password"
                  value={roomPassword}
                  maxLength={40}
                  onChange={(e) => setRoomPassword(e.target.value)}
                  placeholder="e.g. royal22"
                  className="h-11"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="tournament-rules" className="text-xs font-bold text-foreground">
                  Rules
                </Label>
                <textarea
                  id="tournament-rules"
                  value={rules}
                  maxLength={2000}
                  rows={3}
                  placeholder="No emulators, no teaming, screenshots required for disputes"
                  onChange={(e) => setRules(e.target.value)}
                  className={TEXTAREA_CLASS}
                  aria-invalid={Boolean(errors.rules)}
                />
                <FieldError id="tournament-rules-error" message={errors.rules} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tournament-status" className="text-xs font-bold text-foreground">
                  Status
                </Label>
                <select
                  id="tournament-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className={SELECT_CLASS}
                >
                  <option value="upcoming" className={OPTION_CLASS}>
                    Upcoming
                  </option>
                  <option value="live" className={OPTION_CLASS}>
                    Live
                  </option>
                  <option value="completed" className={OPTION_CLASS}>
                    Completed
                  </option>
                  <option value="cancelled" className={OPTION_CLASS}>
                    Cancelled
                  </option>
                </select>
              </div>
            </div>
          </FormSection>

          <div className="flex flex-wrap gap-2 border-t border-white/10 pt-4">
            <Button
              type="button"
              variant="glow"
              className="min-h-11 px-5 font-bold"
              disabled={busy}
              onClick={() => void submit()}
            >
              {busy ? "Saving…" : editing ? "Update tournament" : "Create tournament"}
            </Button>
            {onCancel && (
              <Button
                type="button"
                variant="cancel"
                className="min-h-11 border-destructive/50 text-foreground"
                disabled={busy}
                onClick={onCancel}
              >
                Cancel
              </Button>
            )}
          </div>
        </div>

        <aside
          aria-label="Card preview"
          className="h-fit space-y-4 rounded-xl border border-black bg-card p-4 shadow-[var(--shadow-card)] ring-1 ring-inset ring-[#65AFFF]/25 lg:sticky lg:top-4"
        >
          <div>
            <p className="font-display text-[10px] font-bold tracking-[0.16em] text-primary">
              LIVE CARD PREVIEW
            </p>
            <p className="mt-1 break-words font-display text-lg font-extrabold leading-tight text-foreground">
              {name.trim() || generatedName}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
              <span className="rounded-full border border-border bg-secondary px-2.5 py-1 text-secondary-foreground">
                {MODES.find((m) => m.value === teamMode)?.label}
              </span>
              <span className="rounded-full border border-black bg-primary/20 px-2.5 py-1 text-foreground">
                {MATCH_TYPES.find((t) => t.value === matchType)?.label}
              </span>
            </div>
          </div>

          <dl className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Prize pool</dt>
              <dd className="inline-flex items-center gap-1.5 font-display text-base font-extrabold tabular-nums text-primary">
                <CoinIcon className="h-4 w-4" />
                {prizePool.toLocaleString("en-IN")}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Entry fee</dt>
              <dd className="inline-flex items-center gap-1.5 font-display font-bold tabular-nums text-foreground">
                <CoinIcon className="h-4 w-4" />
                {(Number(entryFee) || 0).toLocaleString("en-IN")}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Slots</dt>
              <dd className="font-display font-bold tabular-nums text-foreground">
                {Number(slots) || 0}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-2">
              <dt className="text-muted-foreground">Room release</dt>
              <dd className="text-right text-xs font-semibold text-foreground">
                {releaseTime ? releaseTime.replace("T", " · ") : "15 min before start"}
              </dd>
            </div>
          </dl>

          {matchType === "survival" && rankCount > 0 && (
            <div className="space-y-1 border-t border-white/10 pt-3 text-xs">
              <p className="font-bold text-foreground">Top {rankCount} payouts</p>
              {payouts.slice(0, 4).map((payout) => (
                <div
                  key={payout.rank}
                  className="flex justify-between tabular-nums text-muted-foreground"
                >
                  <span>#{payout.rank}</span>
                  <span className="inline-flex items-center gap-1 text-foreground">
                    <CoinIcon className="h-3 w-3" />
                    {(payout.prize || 0).toLocaleString("en-IN")}
                  </span>
                </div>
              ))}
              {rankCount > 4 && (
                <p className="text-muted-foreground">+{rankCount - 4} more ranks</p>
              )}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
