import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { announceLiveStreamChanged } from "@/hooks/useLiveStream";
import { liveStreamErrorMessage, liveStreamInputSchema } from "@/lib/live-stream";
import { saveLiveStream } from "@/lib/live-stream.functions";

export function LiveStreamManager({
  isLive,
  url,
  isReady,
  onDone,
}: {
  isLive: boolean;
  url: string | null;
  isReady: boolean;
  onDone: () => void;
}) {
  const [live, setLive] = useState(isLive);
  const [link, setLink] = useState(url ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const parsed = liveStreamInputSchema.safeParse({ isLive: live, url: link });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the live stream settings.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      const res = await saveLiveStream({ data: parsed.data });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success("Live stream settings saved.");
      void announceLiveStreamChanged();
      await onDone();
    } catch (err) {
      setError(liveStreamErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={handleSave}
      className="glass-panel space-y-4 rounded-xl border border-white/10 p-4"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
          <Radio className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h2 className="font-display text-base font-black tracking-tight">Live Stream</h2>
          <p className="text-sm text-muted-foreground">
            Controls the join live / not live button beside Leaderboard on the Play page. Live
            players open the CTA link in a new tab.
          </p>
        </div>
      </div>

      {!isReady && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          Live stream storage is not set up on this database yet. Apply the latest migration
          (20261226120000_live_stream.sql) and reload this page.
        </div>
      )}

      <div className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-muted/40 px-3 py-2.5">
        <div>
          <Label htmlFor="live-stream-active" className="cursor-pointer">
            Live now
          </Label>
          <p className="text-xs text-muted-foreground">
            {live ? "Players see a join live button on Play." : "Players see the not live state."}
          </p>
        </div>
        <Switch
          id="live-stream-active"
          checked={live}
          onCheckedChange={setLive}
          disabled={!isReady}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="live-stream-url">Live video link (CTA)</Label>
        <Input
          id="live-stream-url"
          type="url"
          inputMode="url"
          value={link}
          onChange={(event) => setLink(event.target.value)}
          placeholder="https://youtube.com/live/..."
          maxLength={2048}
          disabled={!isReady}
          aria-invalid={Boolean(error)}
        />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>

      <div className="flex justify-end">
        <Button type="submit" variant="glow" className="min-h-11" disabled={saving || !isReady}>
          {saving ? "Saving…" : "Save live stream"}
        </Button>
      </div>
    </form>
  );
}
