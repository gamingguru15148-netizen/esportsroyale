import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  CalendarRange,
  Coins,
  ImageOff,
  ImagePlus,
  ListOrdered,
  Loader2,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Trophy,
  Upload,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { bannerObjectPath, optimizeBannerImage } from "@/lib/banner-image";
import { deleteLeague, saveLeague, setLeagueTournaments } from "@/lib/league.functions";
import {
  BANNER_BUCKET,
  bannerStoragePathFromUrl,
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
} from "@/lib/banners";
import {
  leagueErrorMessage,
  leagueInputSchema,
  sortLeagues,
  type League,
  type LeagueInput,
  type LeagueTournament,
} from "@/lib/leagues";
import { formatDateOnly } from "@/lib/format";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface TournamentOption {
  id: string;
  title: string;
  status: string;
  start_time: string;
}

interface LeagueFormState {
  name: string;
  season: string;
  description: string;
  entry_rule: string;
  prize_pool: string;
  start_date: string;
  end_date: string;
  tournament_ids: string[];
}

type FormErrors = Partial<Record<keyof LeagueFormState | "banner", string>>;

function leagueStatus(league: Pick<League, "start_date" | "end_date">, now = Date.now()) {
  if (Date.parse(league.start_date) > now) return "Upcoming";
  if (Date.parse(league.end_date) < now) return "Ended";
  return "Live";
}

const statusTone: Record<ReturnType<typeof leagueStatus>, string> = {
  Live: "border-success/40 bg-success/15 text-success",
  Upcoming: "border-[#65AFFF]/40 bg-[#65AFFF]/15 text-[#9ed3ff]",
  Ended: "border-border bg-muted text-muted-foreground",
};

export function LeagueManager({
  leagues,
  leagueTournaments,
  tournaments,
  leaguesReady,
  onDone,
}: {
  leagues: League[];
  leagueTournaments: LeagueTournament[];
  tournaments: TournamentOption[];
  leaguesReady: boolean;
  onDone: () => void;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<League | null>(null);
  const [deleting, setDeleting] = useState<League | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [busyLeague, setBusyLeague] = useState<string | null>(null);

  const sortedLeagues = useMemo(() => sortLeagues(leagues), [leagues]);
  const tournamentById = useMemo(() => new Map(tournaments.map((t) => [t.id, t])), [tournaments]);
  const orderedByLeague = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const row of [...leagueTournaments].sort((a, b) => a.position - b.position)) {
      const list = map.get(row.league_id) ?? [];
      list.push(row.tournament_id);
      map.set(row.league_id, list);
    }
    return map;
  }, [leagueTournaments]);

  const refreshAfter = async () => {
    await Promise.resolve(onDone());
  };

  const updateTournaments = async (league: League, nextIds: string[]) => {
    setBusyLeague(league.id);
    try {
      const result = await setLeagueTournaments({
        data: { league_id: league.id, tournament_ids: nextIds },
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Tournament order updated");
      await refreshAfter();
    } catch (error) {
      toast.error(leagueErrorMessage(error));
    } finally {
      setBusyLeague(null);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      const result = await deleteLeague({ data: { id: deleting.id } });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("League deleted");
      setDeleting(null);
      await refreshAfter();
    } catch (error) {
      toast.error(leagueErrorMessage(error));
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {sortedLeagues.length === 0
            ? "No leagues created yet."
            : `${sortedLeagues.length} ${sortedLeagues.length === 1 ? "league" : "leagues"} across ${tournaments.length} tournaments available.`}
        </p>
        <Button
          type="button"
          variant="glow"
          className="min-h-11"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
          disabled={!leaguesReady}
        >
          <Plus className="h-4 w-4" />
          New league
        </Button>
      </div>

      {!leaguesReady && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
          League storage is not set up on this database yet. Apply the latest migration
          (20261224100000_league_management.sql) and reload this page.
        </div>
      )}

      {leaguesReady && sortedLeagues.length === 0 && (
        <div className="glass-panel flex flex-col items-center gap-3 rounded-xl px-6 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#ffd000]/15 text-[#ffd000]">
            <Trophy className="h-7 w-7" />
          </div>
          <h3 className="font-display text-lg font-black tracking-tight">Start the first season</h3>
          <p className="max-w-md text-sm text-muted-foreground">
            Create a league with its dates, entry rule and prize pool, then attach tournaments in
            the order players should play them.
          </p>
          <Button type="button" variant="glow" onClick={() => setFormOpen(true)}>
            <Plus className="h-4 w-4" />
            Create league
          </Button>
        </div>
      )}

      <div className="grid gap-4">
        {sortedLeagues.map((league) => {
          const status = leagueStatus(league);
          const attachedIds = orderedByLeague.get(league.id) ?? [];
          const unattached = tournaments.filter((t) => !attachedIds.includes(t.id));
          const busy = busyLeague === league.id;
          return (
            <article key={league.id} className="glass-panel overflow-hidden rounded-xl">
              <div className="flex flex-col sm:flex-row">
                <div className="relative aspect-[20/9] w-full shrink-0 overflow-hidden rounded-t-xl border-b border-black bg-muted sm:aspect-auto sm:w-56 sm:rounded-l-xl sm:rounded-tr-none sm:border-b-0 sm:border-r">
                  {league.banner_image_url ? (
                    <img
                      src={league.banner_image_url}
                      alt={`${league.name} banner`}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full min-h-28 items-center justify-center text-muted-foreground">
                      <ImageOff className="h-7 w-7" />
                    </div>
                  )}
                  <span
                    className={cn(
                      "absolute left-2 top-2 rounded-full border px-2.5 py-0.5 font-display text-[11px] font-bold uppercase tracking-wider backdrop-blur-sm",
                      statusTone[status],
                    )}
                  >
                    {status}
                  </span>
                </div>

                <div className="min-w-0 flex-1 p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-[#65AFFF]">
                        {league.season}
                      </p>
                      <h3 className="mt-0.5 font-display text-lg font-black leading-tight tracking-tight">
                        {league.name}
                      </h3>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-11"
                        onClick={() => {
                          setEditing(league);
                          setFormOpen(true);
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-11 text-destructive hover:text-destructive"
                        onClick={() => setDeleting(league)}
                      >
                        <Trash2 className="h-4 w-4" />
                        <span className="sr-only sm:not-sr-only">Delete</span>
                      </Button>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <CalendarRange className="h-4 w-4" />
                      {formatDateOnly(league.start_date)} – {formatDateOnly(league.end_date)}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-[#ffd000]">
                      <Coins className="h-4 w-4" />
                      {league.prize_pool.toLocaleString("en-IN")} Royal Coins
                    </span>
                  </div>

                  {league.description && (
                    <p className="mt-2.5 max-w-[70ch] text-sm leading-relaxed text-muted-foreground">
                      {league.description}
                    </p>
                  )}

                  <div className="mt-3 flex items-start gap-2 rounded-lg border border-black bg-muted/60 px-3 py-2 ring-1 ring-inset ring-[#65AFFF]/20">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#4ade80]" />
                    <p className="text-xs leading-relaxed">
                      <span className="font-display font-bold uppercase tracking-wider">
                        Entry rule:{" "}
                      </span>
                      {league.entry_rule}
                    </p>
                  </div>

                  <div className="mt-4 space-y-2">
                    <p className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider">
                      <ListOrdered className="h-4 w-4" />
                      Tournaments
                      {attachedIds.length > 0 && (
                        <span className="font-sans font-normal normal-case tracking-normal text-muted-foreground">
                          ({attachedIds.length}, played in this order)
                        </span>
                      )}
                    </p>

                    {attachedIds.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">
                        No tournaments attached yet. Add one below.
                      </p>
                    ) : (
                      <ol className="space-y-1.5">
                        {attachedIds.map((tournamentId, index) => {
                          const tournament = tournamentById.get(tournamentId);
                          return (
                            <li
                              key={tournamentId}
                              className="flex items-center gap-2 rounded-lg border border-black bg-muted/60 px-2.5 py-1.5 ring-1 ring-inset ring-[#65AFFF]/20"
                            >
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ffd000]/15 font-display text-xs font-black tabular-nums text-[#ffd000]">
                                {index + 1}
                              </span>
                              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                                {tournament?.title ?? "Tournament no longer exists"}
                                {tournament && (
                                  <span className="ml-1.5 text-xs text-muted-foreground">
                                    · {tournament.status}
                                  </span>
                                )}
                              </span>
                              <div className="flex shrink-0 items-center">
                                <button
                                  type="button"
                                  aria-label={`Move ${tournament?.title ?? "tournament"} up`}
                                  className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                                  disabled={busy || index === 0}
                                  onClick={() => {
                                    const next = [...attachedIds];
                                    [next[index - 1], next[index]] = [next[index], next[index - 1]];
                                    void updateTournaments(league, next);
                                  }}
                                >
                                  <ArrowUp className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Move ${tournament?.title ?? "tournament"} down`}
                                  className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                                  disabled={busy || index === attachedIds.length - 1}
                                  onClick={() => {
                                    const next = [...attachedIds];
                                    [next[index + 1], next[index]] = [next[index], next[index + 1]];
                                    void updateTournaments(league, next);
                                  }}
                                >
                                  <ArrowDown className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Remove ${tournament?.title ?? "tournament"} from league`}
                                  className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:pointer-events-none disabled:opacity-30"
                                  disabled={busy}
                                  onClick={() =>
                                    void updateTournaments(
                                      league,
                                      attachedIds.filter((id) => id !== tournamentId),
                                    )
                                  }
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    )}

                    <TournamentPicker
                      key={`${league.id}-${attachedIds.join(",")}`}
                      options={unattached}
                      busy={busy}
                      onAdd={(id) => updateTournaments(league, [...attachedIds, id])}
                    />
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <LeagueFormDialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditing(null);
        }}
        league={editing}
        initialTournamentIds={editing ? (orderedByLeague.get(editing.id) ?? []) : []}
        tournaments={tournaments}
        onSaved={refreshAfter}
      />

      <Dialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !deleteBusy && !open && setDeleting(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-black tracking-tight">
              Delete {deleting?.name}?
            </DialogTitle>
            <DialogDescription>
              This removes the league and its tournament order. The tournaments themselves stay
              untouched. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={deleteBusy}
              onClick={() => setDeleting(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={deleteBusy}
              onClick={() => void handleDelete()}
            >
              {deleteBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete league
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TournamentPicker({
  options,
  busy,
  onAdd,
}: {
  options: TournamentOption[];
  busy: boolean;
  onAdd: (id: string) => Promise<void> | void;
}) {
  const [selected, setSelected] = useState("");
  const [adding, setAdding] = useState(false);

  if (options.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        Every existing tournament is already part of this league.
      </p>
    );
  }

  const handleAdd = async () => {
    if (!selected) return;
    setAdding(true);
    try {
      await onAdd(selected);
      setSelected("");
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <label htmlFor="league-add-tournament" className="sr-only">
        Choose a tournament to add
      </label>
      <select
        id="league-add-tournament"
        value={selected}
        onChange={(event) => setSelected(event.target.value)}
        disabled={busy || adding}
        className="min-h-11 flex-1 rounded-md border border-black bg-muted px-3 text-sm ring-1 ring-inset ring-[#65AFFF]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] disabled:opacity-50"
      >
        <option value="">Choose a tournament…</option>
        {options.map((t) => (
          <option key={t.id} value={t.id}>
            {t.title} · {formatDateOnly(t.start_time)}
          </option>
        ))}
      </select>
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        disabled={!selected || busy || adding}
        onClick={() => void handleAdd()}
      >
        {busy || adding ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Plus className="h-4 w-4" />
        )}
        Add tournament
      </Button>
    </div>
  );
}

function LeagueFormDialog({
  open,
  onOpenChange,
  league,
  initialTournamentIds,
  tournaments,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  league: League | null;
  initialTournamentIds: string[];
  tournaments: TournamentOption[];
  onSaved: () => Promise<void> | void;
}) {
  const initialIdsKey = initialTournamentIds.join(",");
  const [form, setForm] = useState<LeagueFormState>({
    name: "",
    season: "",
    description: "",
    entry_rule: "",
    prize_pool: "0",
    start_date: "",
    end_date: "",
    tournament_ids: [],
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [bannerBlob, setBannerBlob] = useState<Blob | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [processingBanner, setProcessingBanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pickTournament, setPickTournament] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  const clearPreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setBannerPreview(null);
  };

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError(null);
    setBannerBlob(null);
    setPickTournament("");
    clearPreview();
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (league) {
      setForm({
        name: league.name,
        season: league.season,
        description: league.description ?? "",
        entry_rule: league.entry_rule,
        prize_pool: String(league.prize_pool),
        start_date: toDateTimeLocalValue(league.start_date),
        end_date: toDateTimeLocalValue(league.end_date),
        tournament_ids: initialTournamentIds,
      });
    } else {
      setForm({
        name: "",
        season: "",
        description: "",
        entry_rule: "",
        prize_pool: "0",
        start_date: "",
        end_date: "",
        tournament_ids: [],
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, league, initialIdsKey]);

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  const update = <K extends keyof LeagueFormState>(key: K, value: LeagueFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setFormError(null);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setFormError(null);
    setErrors((current) => ({ ...current, banner: undefined }));
    setProcessingBanner(true);
    try {
      const optimized = await optimizeBannerImage(file);
      clearPreview();
      const url = URL.createObjectURL(optimized);
      previewUrlRef.current = url;
      setBannerBlob(optimized);
      setBannerPreview(url);
    } catch (error) {
      setErrors((current) => ({
        ...current,
        banner: error instanceof Error ? error.message : "Couldn't prepare that image.",
      }));
    } finally {
      setProcessingBanner(false);
    }
  };

  const tournamentById = useMemo(() => new Map(tournaments.map((t) => [t.id, t])), [tournaments]);
  const orderedIds = form.tournament_ids;
  const addable = tournaments.filter((t) => !orderedIds.includes(t.id));

  const validate = (): { errors: FormErrors; input: LeagueInput | null } => {
    const next: FormErrors = {};
    const prizeRaw = form.prize_pool.trim();
    const prize = prizeRaw === "" ? Number.NaN : Number(prizeRaw);
    const startDate = fromDateTimeLocalValue(form.start_date);
    const endDate = fromDateTimeLocalValue(form.end_date);
    const bannerUrl = bannerBlob
      ? "https://pending-upload.invalid/league.webp"
      : (league?.banner_image_url ?? null);

    if (!startDate) next.start_date = "Choose a start date.";
    if (!endDate) next.end_date = "Choose an end date.";
    if (!prizeRaw) next.prize_pool = "Enter a prize pool amount.";

    const parsed = leagueInputSchema.safeParse({
      id: league?.id ?? null,
      name: form.name,
      season: form.season,
      banner_image_url: bannerUrl,
      description: form.description,
      entry_rule: form.entry_rule,
      prize_pool: prize,
      start_date: startDate ?? "",
      end_date: endDate ?? "",
      tournament_ids: orderedIds,
    });

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof LeagueFormState;
        if (field && !next[field]) next[field] = issue.message;
      }
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsed.success) return { errors: next, input: null };
    return { errors: {}, input: parsed.data as LeagueInput };
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    const checked = validate();
    if (!checked.input) return;

    setSaving(true);
    setFormError(null);
    let uploadedPath: string | null = null;
    try {
      let bannerUrl = league?.banner_image_url ?? null;
      if (bannerBlob) {
        uploadedPath = `leagues/${bannerObjectPath()}`;
        const { error: uploadError } = await supabase.storage
          .from(BANNER_BUCKET)
          .upload(uploadedPath, bannerBlob, {
            contentType: "image/webp",
            cacheControl: "31536000",
            upsert: false,
          });
        if (uploadError) throw uploadError;
        bannerUrl = supabase.storage.from(BANNER_BUCKET).getPublicUrl(uploadedPath).data.publicUrl;
      }

      const result = await saveLeague({
        data: { ...checked.input, banner_image_url: bannerUrl },
      });
      if (!result.ok) {
        if (uploadedPath) {
          await supabase.storage
            .from(BANNER_BUCKET)
            .remove([uploadedPath])
            .catch(() => undefined);
        }
        setFormError(result.error);
        return;
      }

      const oldPath = league?.banner_image_url
        ? bannerStoragePathFromUrl(league.banner_image_url)
        : null;
      if (uploadedPath && oldPath && oldPath !== uploadedPath) {
        await supabase.storage
          .from(BANNER_BUCKET)
          .remove([oldPath])
          .catch(() => undefined);
      }

      toast.success(league ? "League updated" : "League created");
      await onSaved();
      onOpenChange(false);
    } catch (error) {
      if (uploadedPath) {
        await supabase.storage
          .from(BANNER_BUCKET)
          .remove([uploadedPath])
          .catch(() => undefined);
      }
      setFormError(leagueErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const previewSrc = bannerPreview ?? league?.banner_image_url ?? null;

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-black tracking-tight">
            {league ? "Edit league" : "New league"}
          </DialogTitle>
          <DialogDescription>
            League details are saved together with the ordered tournament list in one transaction.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} noValidate className="space-y-4">
          <div className="space-y-2">
            <label
              htmlFor="league-banner"
              className="font-display text-xs font-bold uppercase tracking-wider text-foreground"
            >
              Banner image{" "}
              <span className="font-sans font-normal normal-case tracking-normal text-muted-foreground">
                (optional)
              </span>
            </label>
            <div className="relative aspect-[20/9] overflow-hidden rounded-xl border border-black bg-muted ring-1 ring-inset ring-[#65AFFF]/25">
              {previewSrc ? (
                <img
                  src={previewSrc}
                  alt="League banner preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-muted-foreground">
                  {processingBanner ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : (
                    <ImagePlus className="h-7 w-7" />
                  )}
                </div>
              )}
              <input
                ref={fileInputRef}
                id="league-banner"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(event) => void handleFile(event.target.files?.[0])}
              />
              <div className="absolute right-3 top-3 flex gap-2">
                <Button type="button" size="sm" variant="secondary" className="min-h-9" asChild>
                  <label htmlFor="league-banner" className="cursor-pointer">
                    <Upload className="h-4 w-4" />
                    {previewSrc ? "Replace" : "Upload"}
                  </label>
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Resized to 1600 × 720 and compressed to WebP automatically. JPG, PNG or WebP up to 10
              MB.
            </p>
            {errors.banner && (
              <p className="text-xs font-medium text-destructive">{errors.banner}</p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
            <div className="space-y-1.5">
              <label
                htmlFor="league-name"
                className="font-display text-xs font-bold uppercase tracking-wider"
              >
                League name
              </label>
              <Input
                id="league-name"
                value={form.name}
                onChange={(event) => update("name", event.target.value)}
                maxLength={120}
                placeholder="Esports Royale Championship"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? "league-name-error" : undefined}
              />
              {errors.name && (
                <p id="league-name-error" className="text-xs font-medium text-destructive">
                  {errors.name}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="league-season"
                className="font-display text-xs font-bold uppercase tracking-wider"
              >
                Season
              </label>
              <Input
                id="league-season"
                value={form.season}
                onChange={(event) => update("season", event.target.value)}
                maxLength={60}
                placeholder="Season 4"
                aria-invalid={Boolean(errors.season)}
                aria-describedby={errors.season ? "league-season-error" : undefined}
              />
              {errors.season && (
                <p id="league-season-error" className="text-xs font-medium text-destructive">
                  {errors.season}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="league-description"
              className="font-display text-xs font-bold uppercase tracking-wider"
            >
              Description{" "}
              <span className="font-sans font-normal normal-case tracking-normal text-muted-foreground">
                (optional)
              </span>
            </label>
            <textarea
              id="league-description"
              value={form.description}
              onChange={(event) => update("description", event.target.value)}
              maxLength={2000}
              rows={3}
              placeholder="What players are competing for across this season."
              className="w-full rounded-md border border-black bg-muted px-3 py-2 text-sm ring-1 ring-inset ring-[#65AFFF]/25 placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              aria-invalid={Boolean(errors.description)}
            />
            {errors.description && (
              <p className="text-xs font-medium text-destructive">{errors.description}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="league-entry-rule"
              className="font-display text-xs font-bold uppercase tracking-wider"
            >
              Entry rule
            </label>
            <textarea
              id="league-entry-rule"
              value={form.entry_rule}
              onChange={(event) => update("entry_rule", event.target.value)}
              maxLength={500}
              rows={2}
              placeholder="Open to players with 500+ Royal Coins who finish at least one league tournament."
              className="w-full rounded-md border border-black bg-muted px-3 py-2 text-sm ring-1 ring-inset ring-[#65AFFF]/25 placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              aria-invalid={Boolean(errors.entry_rule)}
              aria-describedby={errors.entry_rule ? "league-entry-rule-error" : undefined}
            />
            {errors.entry_rule && (
              <p id="league-entry-rule-error" className="text-xs font-medium text-destructive">
                {errors.entry_rule}
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label
                htmlFor="league-prize"
                className="font-display text-xs font-bold uppercase tracking-wider"
              >
                Prize pool
              </label>
              <Input
                id="league-prize"
                type="number"
                inputMode="numeric"
                min={0}
                max={100000000}
                step={1}
                value={form.prize_pool}
                onChange={(event) => update("prize_pool", event.target.value)}
                className="tabular-nums"
                aria-invalid={Boolean(errors.prize_pool)}
                aria-describedby={errors.prize_pool ? "league-prize-error" : "league-prize-hint"}
              />
              {errors.prize_pool ? (
                <p id="league-prize-error" className="text-xs font-medium text-destructive">
                  {errors.prize_pool}
                </p>
              ) : (
                <p id="league-prize-hint" className="text-xs text-muted-foreground">
                  Royal Coins
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="league-start"
                className="font-display text-xs font-bold uppercase tracking-wider"
              >
                Start date
              </label>
              <Input
                id="league-start"
                type="datetime-local"
                value={form.start_date}
                onChange={(event) => update("start_date", event.target.value)}
                aria-invalid={Boolean(errors.start_date)}
                aria-describedby={errors.start_date ? "league-start-error" : undefined}
              />
              {errors.start_date && (
                <p id="league-start-error" className="text-xs font-medium text-destructive">
                  {errors.start_date}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="league-end"
                className="font-display text-xs font-bold uppercase tracking-wider"
              >
                End date
              </label>
              <Input
                id="league-end"
                type="datetime-local"
                value={form.end_date}
                onChange={(event) => update("end_date", event.target.value)}
                aria-invalid={Boolean(errors.end_date)}
                aria-describedby={errors.end_date ? "league-end-error" : undefined}
              />
              {errors.end_date && (
                <p id="league-end-error" className="text-xs font-medium text-destructive">
                  {errors.end_date}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-black bg-muted/50 p-3 ring-1 ring-inset ring-[#65AFFF]/20">
            <div>
              <p className="font-display text-xs font-bold uppercase tracking-wider">
                Associated tournaments
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Pick existing tournaments and arrange the order they are played in.
              </p>
            </div>

            {orderedIds.length > 0 && (
              <ol className="space-y-1.5">
                {orderedIds.map((id, index) => (
                  <li
                    key={id}
                    className="flex items-center gap-2 rounded-lg border border-black bg-background/60 px-2.5 py-1.5"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#ffd000]/15 font-display text-xs font-black tabular-nums text-[#ffd000]">
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {tournamentById.get(id)?.title ?? "Tournament"}
                    </span>
                    <button
                      type="button"
                      aria-label="Move tournament up"
                      className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                      disabled={index === 0}
                      onClick={() => {
                        const next = [...orderedIds];
                        [next[index - 1], next[index]] = [next[index], next[index - 1]];
                        update("tournament_ids", next);
                      }}
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Move tournament down"
                      className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                      disabled={index === orderedIds.length - 1}
                      onClick={() => {
                        const next = [...orderedIds];
                        [next[index + 1], next[index]] = [next[index], next[index + 1]];
                        update("tournament_ids", next);
                      }}
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Remove tournament"
                      className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      onClick={() =>
                        update(
                          "tournament_ids",
                          orderedIds.filter((item) => item !== id),
                        )
                      }
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ol>
            )}

            {addable.length > 0 ? (
              <div className="flex flex-col gap-2 sm:flex-row">
                <label htmlFor="league-form-add-tournament" className="sr-only">
                  Choose a tournament
                </label>
                <select
                  id="league-form-add-tournament"
                  value={pickTournament}
                  onChange={(event) => setPickTournament(event.target.value)}
                  className="min-h-11 flex-1 rounded-md border border-black bg-muted px-3 text-sm ring-1 ring-inset ring-[#65AFFF]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                >
                  <option value="">Choose a tournament…</option>
                  {addable.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} · {formatDateOnly(t.start_time)}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={!pickTournament}
                  onClick={() => {
                    if (!pickTournament || orderedIds.includes(pickTournament)) return;
                    update("tournament_ids", [...orderedIds, pickTournament]);
                    setPickTournament("");
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Add
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                {tournaments.length === 0
                  ? "No tournaments exist yet. Create a tournament first."
                  : "All existing tournaments are already in this league."}
              </p>
            )}
            {errors.tournament_ids && (
              <p className="text-xs font-medium text-destructive">{errors.tournament_ids}</p>
            )}
          </div>

          {formError && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {formError}
            </p>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="glow"
              className="min-h-11"
              disabled={saving || processingBanner}
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {league ? "Save changes" : "Create league"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
