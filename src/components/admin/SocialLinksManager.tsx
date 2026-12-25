import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ExternalLink, Pencil, Plus, Share2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SocialPlatformIcon } from "@/components/SocialPlatformIcon";
import { announceSocialLinksChanged } from "@/hooks/useSocialLinks";
import {
  SOCIAL_PLATFORMS,
  platformLabel,
  socialLinkErrorMessage,
  socialLinkInputSchema,
  sortSocialLinks,
  type SocialLink,
  type SocialPlatform,
} from "@/lib/social-links";
import { deleteSocialLink, saveSocialLink, setSocialLinkOrder } from "@/lib/social-links.functions";

interface FormState {
  id: string | null;
  platform: SocialPlatform;
  label: string;
  subtitle: string;
  url: string;
  is_active: boolean;
  display_order: number;
}

type FormErrors = Partial<Record<"platform" | "label" | "subtitle" | "url", string>>;

function emptyForm(nextOrder: number): FormState {
  return {
    id: null,
    platform: "whatsapp",
    label: "",
    subtitle: "",
    url: "",
    is_active: true,
    display_order: nextOrder,
  };
}

function formFromLink(link: SocialLink): FormState {
  return {
    id: link.id,
    platform: link.platform,
    label: link.label,
    subtitle: link.subtitle ?? "",
    url: link.url,
    is_active: link.is_active,
    display_order: link.display_order,
  };
}

export function SocialLinksManager({
  links,
  isReady,
  onDone,
}: {
  links: SocialLink[];
  isReady: boolean;
  onDone: () => void;
}) {
  const sorted = useMemo(() => sortSocialLinks(links), [links]);
  const nextOrder = useMemo(
    () => sorted.reduce((max, link) => Math.max(max, link.display_order), -1) + 1,
    [sorted],
  );
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(() => emptyForm(nextOrder));
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<SocialLink | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [moveBusy, setMoveBusy] = useState(false);

  const openCreate = () => {
    setForm(emptyForm(nextOrder));
    setErrors({});
    setFormError("");
    setFormOpen(true);
  };

  const openEdit = (link: SocialLink) => {
    setForm(formFromLink(link));
    setErrors({});
    setFormError("");
    setFormOpen(true);
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const parsed = socialLinkInputSchema.safeParse({
      id: form.id,
      platform: form.platform,
      label: form.label,
      subtitle: form.subtitle,
      url: form.url,
      display_order: form.display_order,
      is_active: form.is_active,
    });
    if (!parsed.success) {
      const nextErrors: FormErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "platform" || field === "label" || field === "subtitle" || field === "url") {
          if (!nextErrors[field]) nextErrors[field] = issue.message;
        }
      }
      setErrors(nextErrors);
      setFormError("");
      return;
    }
    setSaving(true);
    setErrors({});
    setFormError("");
    try {
      const res = await saveSocialLink({ data: parsed.data });
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      toast.success(form.id ? "Link updated." : "Link added.");
      setFormOpen(false);
      void announceSocialLinksChanged();
      await onDone();
    } catch (error) {
      setFormError(socialLinkErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting || deleteBusy) return;
    setDeleteBusy(true);
    try {
      const res = await deleteSocialLink({ data: { id: deleting.id } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Link removed.");
      setDeleting(null);
      void announceSocialLinksChanged();
      await onDone();
    } catch (error) {
      toast.error(socialLinkErrorMessage(error));
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (moveBusy || target < 0 || target >= sorted.length) return;
    const next = [...sorted];
    [next[index], next[target]] = [next[target], next[index]];
    setMoveBusy(true);
    try {
      const res = await setSocialLinkOrder({ data: { ids: next.map((link) => link.id) } });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      void announceSocialLinksChanged();
      await onDone();
    } catch (error) {
      toast.error(socialLinkErrorMessage(error));
    } finally {
      setMoveBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {sorted.length === 0
            ? "No social links added yet."
            : `${sorted.length} ${sorted.length === 1 ? "link" : "links"} shown under Connect With Us on profiles.`}
        </p>
        <Button
          type="button"
          variant="glow"
          className="min-h-11"
          onClick={openCreate}
          disabled={!isReady}
        >
          <Plus className="h-4 w-4" />
          Add link
        </Button>
      </div>

      {!isReady && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
          Social link storage is not set up on this database yet. Apply the latest migration
          (20261225100000_social_links.sql) and reload this page.
        </div>
      )}

      {isReady && sorted.length === 0 && (
        <div className="glass-panel flex flex-col items-center gap-3 rounded-xl px-6 py-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-accent/15 text-accent">
            <Share2 className="h-7 w-7" />
          </div>
          <h3 className="font-display text-lg font-black tracking-tight">Connect your players</h3>
          <p className="max-w-md text-sm text-muted-foreground">
            Add your WhatsApp channel, Instagram handle or other official links. They appear in the
            Connect With Us sheet on every player's profile.
          </p>
          <Button type="button" variant="glow" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add first link
          </Button>
        </div>
      )}

      {isReady && sorted.length > 0 && (
        <ul className="glass-panel divide-y divide-white/10 overflow-hidden rounded-xl">
          {sorted.map((link, index) => (
            <li
              key={link.id}
              className="flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap sm:p-4"
            >
              <SocialPlatformIcon platform={link.platform} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-display text-sm font-bold">{link.label}</p>
                  <span className="rounded-full border border-white/10 bg-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {platformLabel(link.platform)}
                  </span>
                  {!link.is_active && (
                    <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-destructive">
                      Hidden
                    </span>
                  )}
                </div>
                {link.subtitle && (
                  <p className="truncate text-xs text-muted-foreground">{link.subtitle}</p>
                )}
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate text-xs text-[#65AFFF] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="truncate">{link.url}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Move ${link.label} up`}
                  disabled={moveBusy || index === 0}
                  onClick={() => void handleMove(index, -1)}
                >
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Move ${link.label} down`}
                  disabled={moveBusy || index === sorted.length - 1}
                  onClick={() => void handleMove(index, 1)}
                >
                  <ArrowDown className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Edit ${link.label}`}
                  onClick={() => openEdit(link)}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  aria-label={`Delete ${link.label}`}
                  onClick={() => setDeleting(link)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90svh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit link" : "Add social link"}</DialogTitle>
            <DialogDescription>
              Shown in the Connect With Us sheet on profiles. Links open in a new tab.
            </DialogDescription>
          </DialogHeader>
          <form noValidate onSubmit={handleSave} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="social-platform">Platform</Label>
              <Select
                value={form.platform}
                onValueChange={(value) => setForm({ ...form, platform: value as SocialPlatform })}
              >
                <SelectTrigger id="social-platform">
                  <SelectValue placeholder="Choose a platform" />
                </SelectTrigger>
                <SelectContent>
                  {SOCIAL_PLATFORMS.map((platform) => (
                    <SelectItem key={platform.value} value={platform.value}>
                      {platform.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.platform && (
                <p role="alert" className="text-sm text-destructive">
                  {errors.platform}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="social-label">Label</Label>
              <Input
                id="social-label"
                value={form.label}
                onChange={(event) => setForm({ ...form, label: event.target.value })}
                placeholder="WhatsApp Channel"
                maxLength={60}
                aria-invalid={Boolean(errors.label)}
              />
              {errors.label && (
                <p role="alert" className="text-sm text-destructive">
                  {errors.label}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="social-subtitle">Subtitle (optional)</Label>
              <Input
                id="social-subtitle"
                value={form.subtitle}
                onChange={(event) => setForm({ ...form, subtitle: event.target.value })}
                placeholder="Instant tournament codes & updates"
                maxLength={120}
                aria-invalid={Boolean(errors.subtitle)}
              />
              {errors.subtitle && (
                <p role="alert" className="text-sm text-destructive">
                  {errors.subtitle}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="social-url">Link</Label>
              <Input
                id="social-url"
                type="url"
                inputMode="url"
                value={form.url}
                onChange={(event) => setForm({ ...form, url: event.target.value })}
                placeholder="https://instagram.com/yourhandle"
                maxLength={2048}
                aria-invalid={Boolean(errors.url)}
              />
              {errors.url && (
                <p role="alert" className="text-sm text-destructive">
                  {errors.url}
                </p>
              )}
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-muted/40 px-3 py-2.5">
              <div>
                <Label htmlFor="social-active" className="cursor-pointer">
                  Show on profile
                </Label>
                <p className="text-xs text-muted-foreground">Turn off to hide without deleting.</p>
              </div>
              <Switch
                id="social-active"
                checked={form.is_active}
                onCheckedChange={(checked) => setForm({ ...form, is_active: checked })}
              />
            </div>
            {formError && (
              <p role="alert" className="text-sm text-destructive">
                {formError}
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : form.id ? "Save changes" : "Add link"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => (!open ? setDeleting(null) : null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this link?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting
                ? `"${deleting.label}" will disappear from every player's Connect With Us sheet.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteBusy}
              onClick={(event) => {
                event.preventDefault();
                void handleDelete();
              }}
            >
              {deleteBusy ? "Removing…" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
