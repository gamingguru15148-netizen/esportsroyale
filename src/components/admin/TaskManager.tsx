import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { deleteTask, saveTask } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CoinAmount } from "@/components/CoinIcon";
import { useAssetUrl } from "@/hooks/useAuth";
import { Field } from "@/components/admin/admin-ui";

export function TaskManager({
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
      const { error } = await supabase.storage
        .from("app-assets")
        .upload(path, file, { upsert: true });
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
            placeholder={
              "Install the app from the link\nRegister with your phone number\nUpload a screenshot of your account"
            }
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
        <div
          key={t.id}
          className="glass-panel flex items-center justify-between gap-3 rounded-xl p-3"
        >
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
