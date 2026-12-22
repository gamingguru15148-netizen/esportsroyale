import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  getAdminOverview,
  reviewDeposit,
  reviewWithdrawal,
  reviewTaskSubmission,
  saveTournament,
  deleteTournament,
  awardEntryCoins,
  saveTask,
  deleteTask,
  adjustUserCoins,
  setUserBanned,
  saveSettings,
  saveLeaderboardReward,
  uploadQrPath,
  saveRedeemCode,
  deleteRedeemCode,

} from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CoinAmount, CoinIcon } from "@/components/CoinIcon";
import { RoyalCoinsRate } from "@/components/RoyalCoinsRate";
import { withRoyalCoinsWording } from "@/lib/royal-coins";
import { useAssetUrl, useTaskProofUrl } from "@/hooks/useAuth";
import { formatDateTime } from "@/lib/format";
import { LogOut } from "lucide-react";
import { BannerManager } from "@/components/admin/BannerManager";
import type { Banner } from "@/lib/banners";

export const Route = createFileRoute("/admin/dashboard")({
  ssr: false,
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Admin Dashboard — Esports Royale" },
      { name: "description", content: "Manage tournaments, tasks, deposits, withdrawals, users and settings." },
      { property: "og:title", content: "Admin Dashboard — Esports Royale" },
      { property: "og:description", content: "Esports Royale administration." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminDashboard,
});

function AdminDashboard() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const overview = useQuery({
    queryKey: ["admin_overview"],
    queryFn: () => getAdminOverview(),
    retry: false,
  });

  useEffect(() => {
    if (overview.isError) navigate({ to: "/admin/login", replace: true });
  }, [overview.isError, navigate]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin_overview"] });

  const usernameOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of overview.data?.profiles ?? []) map.set(p.id, p.username);
    return map;
  }, [overview.data]);

  async function signOut() {
    await supabase.auth.signOut();
    navigate({ to: "/admin/login", replace: true });
  }

  if (overview.isLoading) {
    return <p className="p-8 text-sm text-muted-foreground">Loading admin panel…</p>;
  }
  if (!overview.data) return null;

  const d = overview.data;

  return (
    <div className="relative min-h-screen">
      <div className="pointer-events-none fixed inset-0 bg-royale" />
      <header className="sticky top-0 z-20 border-b border-black bg-muted/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <CoinIcon className="h-7 w-7" />
            <span className="font-display text-sm font-bold tracking-widest">ADMIN PANEL</span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" asChild>
              <Link to="/play">App</Link>
            </Button>
            <Button variant="secondary" size="sm" onClick={signOut}>
              <LogOut className="h-4 w-4" /> Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-5xl px-4 py-6">
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <KPI label="Users" value={d.profiles.length} />
          <KPI label="Pending deposits" value={d.deposits.filter((x) => x.status === "pending").length} />
          <KPI
            label="Pending payouts"
            value={d.withdrawals.filter((x) => x.status === "pending").length}
          />
          <KPI label="Tournaments" value={d.tournaments.length} />
          <KPI
            label="Tasks approved"
            value={d.submissions.filter((x) => x.status === "approved").length}
          />
        </div>


        <Tabs defaultValue="deposits">
          <TabsList className="flex w-full flex-wrap">
            <TabsTrigger value="deposits">Deposits</TabsTrigger>
            <TabsTrigger value="withdrawals">Withdrawals</TabsTrigger>
            <TabsTrigger value="tournaments">Tournaments</TabsTrigger>
            <TabsTrigger value="banners">Banners</TabsTrigger>
            <TabsTrigger value="results">Results</TabsTrigger>
            <TabsTrigger value="tasks">Tasks</TabsTrigger>
            <TabsTrigger value="users">Users</TabsTrigger>
            <TabsTrigger value="codes">Codes</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>

          </TabsList>

          <TabsContent value="deposits" className="mt-4 space-y-2">
            {d.deposits.length === 0 && <Empty text="No deposits yet." />}
            {d.deposits.map((dep) => (
              <Row
                key={dep.id}
                title={
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    {usernameOf.get(dep.user_id) ?? "User"} ·{" "}
                    <CoinAmount value={dep.amount} iconClassName="h-3.5 w-3.5" /> Royal Coins
                  </span>
                }
                subtitle={`UTR ${dep.utr} · ${formatDateTime(dep.created_at)}`}
                status={dep.status}
                onApprove={async () => {
                  const r = await reviewDeposit({ data: { id: dep.id, approve: true } });
                  r.ok ? toast.success("Deposit approved") : toast.error(r.error);
                  refresh();
                }}
                onReject={async () => {
                  const r = await reviewDeposit({ data: { id: dep.id, approve: false } });
                  r.ok ? toast.success("Deposit rejected") : toast.error(r.error);
                  refresh();
                }}
              />
            ))}
          </TabsContent>

          <TabsContent value="withdrawals" className="mt-4 space-y-2">
            {d.withdrawals.length === 0 && <Empty text="No withdrawal requests yet." />}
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
                  r.ok ? toast.success("Marked as paid") : toast.error(r.error);
                  refresh();
                }}
                onReject={async () => {
                  const r = await reviewWithdrawal({ data: { id: w.id, approve: false } });
                  r.ok ? toast.success("Rejected and refunded") : toast.error(r.error);
                  refresh();
                }}
              />
            ))}
          </TabsContent>

          <TabsContent value="tournaments" className="mt-4">
            <TournamentManager tournaments={d.tournaments} onDone={refresh} />
          </TabsContent>

          <TabsContent value="banners" className="mt-4">
            <BannerManager banners={(d.banners ?? []) as Banner[]} onDone={refresh} />
          </TabsContent>

          <TabsContent value="results" className="mt-4 space-y-2">
            <SlotsManager
              entries={d.entries}
              tournaments={d.tournaments}
              usernameOf={usernameOf}
              onDone={refresh}
            />
          </TabsContent>


          <TabsContent value="tasks" className="mt-4 space-y-4">
            <TaskManager tasks={d.tasks} onDone={refresh} />
            <section className="space-y-2">
              <h3 className="font-display text-sm font-bold">Submissions</h3>
              {d.submissions.length === 0 && <Empty text="No submissions yet." />}
              {d.submissions.map((s) => (
                <div key={s.id} className="space-y-1">
                  <Row
                    title={`${usernameOf.get(s.user_id) ?? "User"} · ${
                      d.tasks.find((t) => t.id === s.task_id)?.title ?? "Task"
                    }`}
                    subtitle={`${s.proof ?? "No note"} · ${formatDateTime(s.created_at)}`}
                    status={s.status}
                    onApprove={async () => {
                      const r = await reviewTaskSubmission({ data: { id: s.id, approve: true } });
                      r.ok ? toast.success("Approved") : toast.error(r.error);
                      refresh();
                    }}
                    onReject={async () => {
                      const r = await reviewTaskSubmission({ data: { id: s.id, approve: false } });
                      r.ok ? toast.success("Rejected") : toast.error(r.error);
                      refresh();
                    }}
                  />
                  {s.proof_image_path && <ProofPreview path={s.proof_image_path} />}
                </div>
              ))}

            </section>
          </TabsContent>

          <TabsContent value="users" className="mt-4 space-y-2">
            {d.profiles.map((p) => (
              <UserRow key={p.id} profile={p} onDone={refresh} />
            ))}
          </TabsContent>

          <TabsContent value="codes" className="mt-4">
            <CodeManager codes={d.codes} claims={d.claims} onDone={refresh} />
          </TabsContent>

          <TabsContent value="settings" className="mt-4 space-y-4">

            <SettingsManager settings={d.settings} rewards={d.rewards} onDone={refresh} />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

function KPI({ label, value }: { label: string; value: number }) {
  return (
    <div className="glass-panel rounded-xl p-4">
      <p className="font-display text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="font-display text-2xl font-black text-accent tabular-nums">{value.toLocaleString("en-IN")}</p>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="glass-panel rounded-xl p-6 text-center text-sm text-muted-foreground">{text}</p>
  );
}

function Row({
  title,
  subtitle,
  status,
  onApprove,
  onReject,
}: {
  title: React.ReactNode;
  subtitle: React.ReactNode;
  status: string;
  onApprove: () => void;
  onReject: () => void;
}) {
  return (
    <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-xl p-3">
      <div className="min-w-0">
        <p className="truncate font-display text-sm font-bold">{title}</p>
        <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
      </div>
      {status === "pending" ? (
        <div className="flex gap-2">
          <Button size="sm" variant="glow" onClick={onApprove}>
            Approve
          </Button>
          <Button size="sm" variant="outline" onClick={onReject}>
            Reject
          </Button>
        </div>
      ) : (
        <span
          className={`rounded-full border border-black px-2.5 py-1 font-display text-[11px] font-bold uppercase tracking-wider shadow-[var(--shadow-button)] ring-1 ring-inset ring-[#65AFFF]/25 ${
            status === "approved"
              ? "bg-success text-success-foreground"
              : "bg-destructive text-destructive-foreground"
          }`}
        >
          {status}
        </span>
      )}
    </div>
  );
}

type Tournament = {
  id: string;
  title: string;
  game: string;
  map: string | null;
  mode: string | null;
  entry_fee: number;
  prize_pool: number;
  per_kill: number;
  total_slots: number;
  start_time: string;
  room_id: string | null;
  room_password: string | null;
  release_at: string | null;
  status: string;
};

const emptyTournament = {
  title: "",
  game: "Free Fire",
  map: "",
  mode: "BR" as "BR" | "CS" | "LW",
  entry_fee: 10,
  prize_pool: 100,
  per_kill: 2,
  total_slots: 100,
  start_time: "",
  room_id: "",
  room_password: "",
  release_at: "",
  status: "upcoming" as const,
};

function TournamentManager({
  tournaments,
  onDone,
}: {
  tournaments: Tournament[];
  onDone: () => void;
}) {
  const [form, setForm] = useState<typeof emptyTournament & { id?: string }>(emptyTournament);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!form.title || !form.start_time) {
      toast.error("Title and start time are required.");
      return;
    }
    setBusy(true);
    try {
      const res = await saveTournament({
        data: {
          id: form.id ?? null,
          title: form.title,
          game: form.game,
          map: form.map || null,
          mode: form.mode || null,
          entry_fee: Number(form.entry_fee),
          prize_pool: Number(form.prize_pool),
          per_kill: Number(form.per_kill),
          total_slots: Number(form.total_slots),
          start_time: new Date(form.start_time).toISOString(),
          room_id: form.room_id || null,
          room_password: form.room_password || null,
          release_at: form.release_at ? new Date(form.release_at).toISOString() : null,
          status: form.status,
        },
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Tournament saved");
      setForm(emptyTournament);
      onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="glass-panel space-y-3 rounded-xl p-4">
        <h3 className="font-display text-sm font-bold">
          {form.id ? "Edit tournament" : "New tournament"}
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title" value={form.title} onChange={(v) => setForm({ ...form, title: v })} />
          <Field label="Map" value={form.map} onChange={(v) => setForm({ ...form, map: v })} />
          <div className="space-y-2">
            <Label>Mode</Label>
            <select
              value={form.mode}
              onChange={(e) => setForm({ ...form, mode: e.target.value as typeof form.mode })}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="BR">BR — Battle Royale</option>
              <option value="CS">CS — Clash Squad</option>
              <option value="LW">LW — Lone Wolf</option>
            </select>
          </div>

          <Field
            label="Entry fee (Royal Coins)"
            value={String(form.entry_fee)}
            onChange={(v) => setForm({ ...form, entry_fee: Number(v || 0) })}
          />
          <Field
            label="Prize pool (Royal Coins)"
            value={String(form.prize_pool)}
            onChange={(v) => setForm({ ...form, prize_pool: Number(v || 0) })}
          />
          <Field
            label="Per kill (Royal Coins)"
            value={String(form.per_kill)}
            onChange={(v) => setForm({ ...form, per_kill: Number(v || 0) })}
          />
          <Field
            label="Total slots"
            value={String(form.total_slots)}
            onChange={(v) => setForm({ ...form, total_slots: Number(v || 0) })}
          />
          <div className="space-y-2">
            <Label>Start time</Label>
            <Input
              type="datetime-local"
              value={form.start_time}
              onChange={(e) => setForm({ ...form, start_time: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label>Status</Label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as typeof form.status })}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="upcoming">upcoming</option>
              <option value="live">live</option>
              <option value="completed">completed</option>
              <option value="cancelled">cancelled</option>
            </select>
          </div>
          <Field label="Room ID" value={form.room_id} onChange={(v) => setForm({ ...form, room_id: v })} />
          <Field
            label="Room password"
            value={form.room_password}
            onChange={(v) => setForm({ ...form, room_password: v })}
          />
          <div className="space-y-2">
            <Label htmlFor="room-release">Room release time</Label>
            <Input id="room-release" type="datetime-local" value={form.release_at}
              onChange={(e) => setForm({ ...form, release_at: e.target.value })} />
            <p className="text-xs text-muted-foreground">Defaults to 15 minutes before the match starts.</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="glow" disabled={busy} onClick={save}>
            {form.id ? "Update" : "Create"}
          </Button>
          {form.id && (
            <Button variant="outline" onClick={() => setForm(emptyTournament)}>
              Cancel
            </Button>
          )}
        </div>
      </div>

      {tournaments.map((t) => (
        <div key={t.id} className="glass-panel flex items-center justify-between gap-3 rounded-xl p-3">
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-bold">
              {t.title} <span className="text-xs text-muted-foreground">({t.status})</span>
            </p>
            <p className="text-xs text-muted-foreground">
              Free Fire · {formatDateTime(t.start_time)} · {t.total_slots} slots
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                setForm({
                  id: t.id,
                  title: t.title,
                  game: t.game,
                  map: t.map ?? "",
                  mode: (t.mode === "CS" || t.mode === "LW" ? t.mode : "BR") as "BR" | "CS" | "LW",
                  entry_fee: t.entry_fee,
                  prize_pool: t.prize_pool,
                  per_kill: t.per_kill,
                  total_slots: t.total_slots,
                  start_time: localDateTime(t.start_time),
                  room_id: t.room_id ?? "",
                  room_password: t.room_password ?? "",
                  release_at: t.release_at ? localDateTime(t.release_at) : "",
                  status: t.status as typeof emptyTournament.status,
                })
              }
            >
              Edit
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await deleteTournament({ data: { id: t.id } });
                toast.success("Deleted");
                onDone();
              }}
            >
              Delete
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

function SlotsManager({
  entries,
  tournaments,
  usernameOf,
  onDone,
}: {
  entries: Array<{
    id: string;
    user_id: string;
    tournament_id: string;
    ingame_name: string;
    game_uid?: string | null;
    placement: number | null;
    kills: number;
    coins_won: number;
    result_recorded: boolean;
    joined_at: string;
  }>;
  tournaments: Tournament[];
  usernameOf: Map<string, string>;
  onDone: () => void;
}) {
  const [selected, setSelected] = useState(tournaments[0]?.id ?? "");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const list = entries
    .filter((e) => e.tournament_id === selected)
    .sort((a, b) => a.joined_at.localeCompare(b.joined_at));
  const tournament = tournaments.find((t) => t.id === selected);

  return (
    <div className="space-y-3">
      <div className="glass-panel rounded-xl p-4">
        <Label>Tournament</Label>
        <select
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className="mt-2 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
        >
          {tournaments.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title} — {formatDateTime(t.start_time)}
            </option>
          ))}
        </select>
        <p className="mt-2 text-xs text-muted-foreground">
          Slots filled: {list.length}
          {tournament ? ` / ${tournament.total_slots}` : ""}
        </p>
      </div>

      {list.length === 0 && <Empty text="No players joined this tournament yet." />}
      {list.map((e, i) => {
        const dr = draft[e.id] ?? "";
        return (
          <div key={e.id} className="glass-panel space-y-3 rounded-xl p-3">
            <div className="flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-secondary text-xs font-bold">
                {i + 1}
              </span>
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold">
                  {e.ingame_name}{" "}
                  <span className="text-xs text-muted-foreground">
                    UID {e.game_uid ?? "—"}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {usernameOf.get(e.user_id) ?? "User"} · joined {formatDateTime(e.joined_at)}
                </p>
                {e.coins_won > 0 && (
                  <p className="inline-flex items-center gap-1 text-xs text-primary">
                    Rewarded <CoinAmount value={e.coins_won} iconClassName="h-3.5 w-3.5" /> Royal Coins
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <Input
                className="w-32"
                placeholder="Reward Royal Coins"
                inputMode="numeric"
                value={dr}
                onChange={(ev) =>
                  setDraft({ ...draft, [e.id]: ev.target.value.replace(/[^0-9]/g, "") })
                }
              />
              <Button
                size="sm"
                variant="glow"
                disabled={busy === e.id || !dr}
                onClick={async () => {
                  setBusy(e.id);
                  try {
                    const res = await awardEntryCoins({
                      data: { entryId: e.id, coins: Number(dr) },
                    });
                    if (!res.ok) {
                      toast.error(res.error);
                      return;
                    }
                    toast.success("Reward added");
                    setDraft({ ...draft, [e.id]: "" });
                    onDone();
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                {busy === e.id ? "Saving…" : "Add reward"}
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}


function ProofPreview({ path }: { path: string }) {
  const { data: url } = useTaskProofUrl(path);
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="ml-1 inline-block">
      <img src={url} alt="Submitted proof screenshot" className="h-20 w-20 rounded-md object-cover" />
    </a>
  );
}

function TaskManager({
  tasks,
  onDone,
}: {
  tasks: Array<{
    id: string;
    title: string;
    description: string | null;
    steps: string | null;
    example_image_path: string | null;
    reward_coins: number;
    link: string | null;
    active: boolean;
  }>;
  onDone: () => void;
}) {
  const emptyForm = {
    id: "",
    title: "",
    steps: "",
    example_image_path: "",
    reward_coins: 5,
    link: "",
    active: true,
  };
  const [form, setForm] = useState(emptyForm);
  const [uploading, setUploading] = useState(false);
  const { data: exampleUrl } = useAssetUrl(form.example_image_path || null);

  async function uploadExample(file: File) {
    setUploading(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
      const path = `task-examples/${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("app-assets").upload(path, file, { upsert: true });
      if (error) {
        toast.error("Upload failed");
        return;
      }
      setForm((f) => ({ ...f, example_image_path: path }));
      toast.success("Example image uploaded");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="glass-panel space-y-3 rounded-xl p-4">
        <h3 className="font-display text-sm font-bold">{form.id ? "Edit task" : "New task"}</h3>
        <Field label="Title" value={form.title} onChange={(v) => setForm({ ...form, title: v })} />
        <div className="space-y-2">
          <Label>Steps (one step per line)</Label>
          <Textarea
            rows={5}
            placeholder={"Install the app from the link\nRegister with your phone number\nUpload a screenshot of your account"}
            value={form.steps}
            onChange={(e) => setForm({ ...form, steps: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label>Example submission image</Label>
          <Input
            type="file"
            accept="image/*"
            disabled={uploading}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) uploadExample(f);
            }}
          />
          {exampleUrl && (
            <img
              src={exampleUrl}
              alt="Example submission preview"
              className="h-24 w-24 rounded-lg object-cover"
            />
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Reward (Royal Coins)"
            value={String(form.reward_coins)}
            onChange={(v) => setForm({ ...form, reward_coins: Number(v || 0) })}
          />
          <Field label="Link" value={form.link} onChange={(v) => setForm({ ...form, link: v })} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.active}
            onChange={(e) => setForm({ ...form, active: e.target.checked })}
          />
          Active
        </label>
        <Button
          variant="glow"
          onClick={async () => {
            const res = await saveTask({
              data: {
                id: form.id || null,
                title: form.title,
                description: null,
                steps: form.steps || null,
                example_image_path: form.example_image_path || null,
                reward_coins: Number(form.reward_coins),
                link: form.link || null,
                active: form.active,
              },
            });
            if (!res.ok) {
              toast.error(res.error);
              return;
            }
            toast.success("Task saved");
            setForm(emptyForm);
            onDone();
          }}
        >
          {form.id ? "Update task" : "Create task"}
        </Button>
      </div>

      {tasks.map((t) => (
        <div key={t.id} className="glass-panel flex items-center justify-between gap-3 rounded-xl p-3">
          <div className="min-w-0">
            <p className="truncate font-display text-sm font-bold">{t.title}</p>
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <CoinAmount value={t.reward_coins} iconClassName="h-3.5 w-3.5" /> Royal Coins ·{" "}
              {t.active ? "active" : "inactive"}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                setForm({
                  id: t.id,
                  title: t.title,
                  steps: t.steps ?? t.description ?? "",
                  example_image_path: t.example_image_path ?? "",
                  reward_coins: t.reward_coins,
                  link: t.link ?? "",
                  active: t.active,
                })
              }
            >
              Edit
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await deleteTask({ data: { id: t.id } });
                toast.success("Deleted");
                onDone();
              }}
            >
              Delete
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}


function UserRow({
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
            res.ok ? toast.success("Royal Coins updated") : toast.error(res.error);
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

function SettingsManager({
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
  });
  const [reward, setReward] = useState({ board: "players", rank: 1, reward_coins: 100 });

  async function onQr(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const path = `upi-qr-${Date.now()}.${file.name.split(".").pop() ?? "png"}`;
    const { error } = await supabase.storage.from("app-assets").upload(path, file, { upsert: true });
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
        <Field label="UPI ID" value={form.upi_id} onChange={(v) => setForm({ ...form, upi_id: v })} />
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
              },
            });
            res.ok ? toast.success("Settings saved") : toast.error(res.error);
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
              res.ok ? toast.success("Reward saved") : toast.error(res.error);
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

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Input value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function localDateTime(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function CodeManager({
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
            onChange={(v) => setForm({ ...form, max_claims: Number(v.replace(/[^0-9]/g, "") || 0) })}
          />
          <Field
            label="Min total deposit in Rs (0 = no condition)"
            value={String(form.min_deposit)}
            onChange={(v) => setForm({ ...form, min_deposit: Number(v.replace(/[^0-9]/g, "") || 0) })}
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
