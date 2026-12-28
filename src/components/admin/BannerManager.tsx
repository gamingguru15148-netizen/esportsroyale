import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  ImageOff,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Power,
  Trash2,
  Upload,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { announceBannersChanged } from "@/hooks/useBanners";
import { bannerObjectPath, optimizeBannerImage } from "@/lib/banner-image";
import { deleteBanner, reorderBanners, saveBanner } from "@/lib/banner.functions";
import {
  BANNER_BUCKET,
  BANNER_MIME_TYPES,
  bannerErrorMessage,
  bannerInputSchema,
  bannerStatus,
  bannerStoragePathFromUrl,
  fromDateTimeLocalValue,
  isExternalCtaLink,
  isValidCtaLink,
  toDateTimeLocalValue,
  type Banner,
  type BannerInput,
} from "@/lib/banners";
import { formatDateTime } from "@/lib/format";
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

interface BannerFormState {
  title: string;
  cta_text: string;
  cta_link: string;
  display_order: string;
  is_active: boolean;
  start_date: string;
  end_date: string;
}

type FormErrors = Partial<Record<keyof BannerFormState | "image", string>>;

const statusTone: Record<ReturnType<typeof bannerStatus>, string> = {
  Live: "border-success/40 bg-success/15 text-success",
  Scheduled: "border-primary/40 bg-primary/15 text-primary",
  Expired: "border-destructive/40 bg-destructive/15 text-destructive",
  Paused: "border-white/15 bg-white/5 text-muted-foreground",
};

function sortBanners(banners: Banner[]) {
  return [...banners].sort(
    (a, b) => a.display_order - b.display_order || a.created_at.localeCompare(b.created_at),
  );
}

function Thumb({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-muted text-muted-foreground">
        <ImageOff className="h-5 w-5" aria-hidden="true" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover"
    />
  );
}

function BannerFormDialog({
  open,
  onOpenChange,
  banner,
  nextOrder,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  banner: Banner | null;
  nextOrder: number;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<BannerFormState>({
    title: "",
    cta_text: "",
    cta_link: "",
    display_order: String(nextOrder),
    is_active: true,
    start_date: "",
    end_date: "",
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [processingImage, setProcessingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  const clearPreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setImagePreview(null);
  };

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError(null);
    setImageBlob(null);
    clearPreview();
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (banner) {
      setForm({
        title: banner.title,
        cta_text: banner.cta_text ?? "",
        cta_link: banner.cta_link ?? "",
        display_order: String(banner.display_order),
        is_active: banner.is_active,
        start_date: toDateTimeLocalValue(banner.start_date),
        end_date: toDateTimeLocalValue(banner.end_date),
      });
    } else {
      setForm({
        title: "",
        cta_text: "",
        cta_link: "",
        display_order: String(nextOrder),
        is_active: true,
        start_date: "",
        end_date: "",
      });
    }
  }, [open, banner, nextOrder]);

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    [],
  );

  const update = <K extends keyof BannerFormState>(key: K, value: BannerFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined, image: current.image }));
    setFormError(null);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setFormError(null);
    setErrors((current) => ({ ...current, image: undefined }));
    setProcessingImage(true);
    try {
      const optimized = await optimizeBannerImage(file);
      clearPreview();
      const url = URL.createObjectURL(optimized);
      previewUrlRef.current = url;
      setImageBlob(optimized);
      setImagePreview(url);
    } catch (error) {
      setErrors((current) => ({
        ...current,
        image: error instanceof Error ? error.message : "Couldn't prepare that image.",
      }));
    } finally {
      setProcessingImage(false);
    }
  };

  const validate = (): { errors: FormErrors; input: BannerInput | null } => {
    const next: FormErrors = {};
    const title = form.title.trim();
    const ctaText = form.cta_text.trim();
    const ctaLink = form.cta_link.trim();
    const order = Number(form.display_order);
    const startDate = fromDateTimeLocalValue(form.start_date);
    const endDate = fromDateTimeLocalValue(form.end_date);

    if (!title) next.title = "Enter a title for this banner.";
    if (Boolean(ctaText) !== Boolean(ctaLink)) {
      if (!ctaText) next.cta_text = "Add button text or clear the link.";
      if (!ctaLink) next.cta_link = "Add a link or clear the button text.";
    }
    if (ctaLink && !isValidCtaLink(ctaLink)) {
      next.cta_link = "Use a path like /play/tournaments or a full https:// link.";
    }
    if (!Number.isInteger(order) || order < 0) {
      next.display_order = "Order must be 0 or higher.";
    } else if (order > 9999) {
      next.display_order = "Order must be 9999 or lower.";
    }
    if (form.start_date && !startDate) next.start_date = "Enter a valid start date.";
    if (form.end_date && !endDate) next.end_date = "Enter a valid end date.";
    if (startDate && endDate && Date.parse(endDate) < Date.parse(startDate)) {
      next.end_date = "End date must be after the start date.";
    }
    if (!imageBlob && !banner?.image_url) {
      next.image = "Upload a banner image.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return { errors: next, input: null };

    const parsed = bannerInputSchema.safeParse({
      id: banner?.id ?? null,
      image_url: banner?.image_url ?? "https://pending-upload.invalid/banner.webp",
      title,
      cta_text: ctaText || null,
      cta_link: ctaLink || null,
      display_order: order,
      is_active: form.is_active,
      start_date: startDate,
      end_date: endDate,
    });
    if (!parsed.success) {
      const fieldErrors: FormErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof BannerFormState;
        if (field && !fieldErrors[field]) fieldErrors[field] = issue.message;
      }
      setErrors(fieldErrors);
      return { errors: fieldErrors, input: null };
    }
    return { errors: {}, input: parsed.data as BannerInput };
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    const checked = validate();
    if (!checked.input) return;

    setSaving(true);
    setFormError(null);
    let uploadedPath: string | null = null;
    let imageUrl = banner?.image_url ?? "";
    try {
      if (imageBlob) {
        uploadedPath = bannerObjectPath();
        const { error: uploadError } = await supabase.storage
          .from(BANNER_BUCKET)
          .upload(uploadedPath, imageBlob, {
            contentType: "image/webp",
            cacheControl: "31536000",
            upsert: false,
          });
        if (uploadError) throw uploadError;
        imageUrl = supabase.storage.from(BANNER_BUCKET).getPublicUrl(uploadedPath).data.publicUrl;
      }

      const result = await saveBanner({
        data: { ...checked.input, image_url: imageUrl },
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

      const oldPath = banner?.image_url ? bannerStoragePathFromUrl(banner.image_url) : null;
      if (uploadedPath && oldPath && oldPath !== uploadedPath) {
        await supabase.storage
          .from(BANNER_BUCKET)
          .remove([oldPath])
          .catch(() => undefined);
      }

      toast.success(banner ? "Banner updated" : "Banner created");
      await announceBannersChanged();
      onSaved();
      onOpenChange(false);
    } catch (error) {
      if (uploadedPath) {
        await supabase.storage
          .from(BANNER_BUCKET)
          .remove([uploadedPath])
          .catch(() => undefined);
      }
      setFormError(bannerErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const previewSrc = imagePreview ?? banner?.image_url ?? null;

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-black tracking-tight">
            {banner ? "Edit banner" : "New banner"}
          </DialogTitle>
          <DialogDescription>
            Artwork is resized to 1600 × 900 and compressed to WebP automatically. Changes go live
            on the Play page as soon as you save.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} noValidate className="space-y-4">
          <div className="space-y-2">
            <label
              htmlFor="banner-image"
              className="font-display text-xs font-bold uppercase tracking-wider text-foreground"
            >
              Banner image
            </label>
            <div className="relative aspect-[20/9] overflow-hidden rounded-xl border border-black bg-muted ring-1 ring-inset ring-[#65AFFF]/25">
              {previewSrc ? (
                <img src={previewSrc} alt="Banner preview" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-1.5 px-4 text-center text-muted-foreground">
                  <ImagePlus className="h-6 w-6" aria-hidden="true" />
                  <span className="text-xs">
                    JPG, PNG or WebP up to 10 MB. Landscape artwork works best.
                  </span>
                </div>
              )}
              {processingImage && (
                <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/65 text-sm text-white">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Optimising image…
                </div>
              )}
            </div>
            <input
              ref={fileInputRef}
              id="banner-image"
              type="file"
              accept={BANNER_MIME_TYPES.join(",")}
              className="sr-only"
              onChange={(event) => void handleFile(event.target.files?.[0])}
              aria-invalid={Boolean(errors.image)}
              aria-describedby={errors.image ? "banner-image-error" : undefined}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={processingImage || saving}
              >
                <Upload aria-hidden="true" />
                {previewSrc ? "Replace image" : "Choose image"}
              </Button>
              {imagePreview && (
                <span className="text-xs text-muted-foreground">
                  New image preview · not saved yet
                </span>
              )}
            </div>
            {errors.image && (
              <p id="banner-image-error" className="text-xs font-medium text-destructive">
                {errors.image}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="banner-title"
              className="font-display text-xs font-bold uppercase tracking-wider"
            >
              Title
            </label>
            <Input
              id="banner-title"
              value={form.title}
              onChange={(event) => update("title", event.target.value)}
              maxLength={120}
              placeholder="Friday Night Firestorm"
              aria-invalid={Boolean(errors.title)}
              aria-describedby={errors.title ? "banner-title-error" : undefined}
            />
            {errors.title && (
              <p id="banner-title-error" className="text-xs font-medium text-destructive">
                {errors.title}
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="banner-cta-text"
                className="font-display text-xs font-bold uppercase tracking-wider"
              >
                CTA text{" "}
                <span className="font-sans font-normal normal-case tracking-normal text-muted-foreground">
                  (optional)
                </span>
              </label>
              <Input
                id="banner-cta-text"
                value={form.cta_text}
                onChange={(event) => update("cta_text", event.target.value)}
                maxLength={40}
                placeholder="Join tournament"
                aria-invalid={Boolean(errors.cta_text)}
                aria-describedby={errors.cta_text ? "banner-cta-text-error" : undefined}
              />
              {errors.cta_text && (
                <p id="banner-cta-text-error" className="text-xs font-medium text-destructive">
                  {errors.cta_text}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="banner-cta-link"
                className="font-display text-xs font-bold uppercase tracking-wider"
              >
                CTA link
              </label>
              <Input
                id="banner-cta-link"
                value={form.cta_link}
                onChange={(event) => update("cta_link", event.target.value)}
                maxLength={500}
                placeholder="/play/tournaments or https://…"
                aria-invalid={Boolean(errors.cta_link)}
                aria-describedby={
                  errors.cta_link ? "banner-cta-link-error" : "banner-cta-link-hint"
                }
              />
              {errors.cta_link ? (
                <p id="banner-cta-link-error" className="text-xs font-medium text-destructive">
                  {errors.cta_link}
                </p>
              ) : (
                <p id="banner-cta-link-hint" className="text-xs text-muted-foreground">
                  Internal paths open in-app; http(s) links open a new tab.
                  {form.cta_link.trim() && isValidCtaLink(form.cta_link) && (
                    <span className="ml-1 text-muted-foreground">
                      {isExternalCtaLink(form.cta_link) ? "External link" : "Internal link"}
                    </span>
                  )}
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-[130px_1fr]">
            <div className="space-y-1.5">
              <label
                htmlFor="banner-order"
                className="font-display text-xs font-bold uppercase tracking-wider"
              >
                Display order
              </label>
              <Input
                id="banner-order"
                type="number"
                inputMode="numeric"
                min={0}
                max={9999}
                value={form.display_order}
                onChange={(event) => update("display_order", event.target.value)}
                aria-invalid={Boolean(errors.display_order)}
                aria-describedby={errors.display_order ? "banner-order-error" : "banner-order-hint"}
                className="tabular-nums"
              />
              {errors.display_order ? (
                <p id="banner-order-error" className="text-xs font-medium text-destructive">
                  {errors.display_order}
                </p>
              ) : (
                <p id="banner-order-hint" className="text-xs text-muted-foreground">
                  Lower numbers show first.
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <span className="font-display text-xs font-bold uppercase tracking-wider">
                Visibility
              </span>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-black bg-muted px-3 ring-1 ring-inset ring-[#65AFFF]/25">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(event) => update("is_active", event.target.checked)}
                  className="h-5 w-5 accent-[var(--primary)]"
                />
                <span className="text-sm">
                  {form.is_active
                    ? "Active — eligible to show on Play"
                    : "Paused — hidden from players"}
                </span>
              </label>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="banner-start"
                className="font-display text-xs font-bold uppercase tracking-wider"
              >
                Start date{" "}
                <span className="font-sans font-normal normal-case tracking-normal text-muted-foreground">
                  (optional)
                </span>
              </label>
              <Input
                id="banner-start"
                type="datetime-local"
                value={form.start_date}
                onChange={(event) => update("start_date", event.target.value)}
                aria-invalid={Boolean(errors.start_date)}
                aria-describedby={errors.start_date ? "banner-start-error" : "banner-date-hint"}
              />
              {errors.start_date && (
                <p id="banner-start-error" className="text-xs font-medium text-destructive">
                  {errors.start_date}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="banner-end"
                className="font-display text-xs font-bold uppercase tracking-wider"
              >
                End date{" "}
                <span className="font-sans font-normal normal-case tracking-normal text-muted-foreground">
                  (optional)
                </span>
              </label>
              <Input
                id="banner-end"
                type="datetime-local"
                value={form.end_date}
                onChange={(event) => update("end_date", event.target.value)}
                aria-invalid={Boolean(errors.end_date)}
                aria-describedby={errors.end_date ? "banner-end-error" : "banner-date-hint"}
              />
              {errors.end_date && (
                <p id="banner-end-error" className="text-xs font-medium text-destructive">
                  {errors.end_date}
                </p>
              )}
            </div>
          </div>
          <p id="banner-date-hint" className="text-xs text-muted-foreground">
            Times use your device timezone. Leave either date blank to run without that limit.
          </p>

          {formError && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive"
            >
              {formError}
            </p>
          )}

          <DialogFooter className="gap-2 pt-1">
            <Button
              type="button"
              variant="cancel"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" variant="glow" disabled={saving || processingImage}>
              {saving && <Loader2 className="animate-spin" aria-hidden="true" />}
              {saving ? "Saving…" : banner ? "Save changes" : "Publish banner"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteBannerDialog({
  banner,
  onOpenChange,
  onDeleted,
}: {
  banner: Banner | null;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (banner) setError(null);
  }, [banner]);

  const handleDelete = async () => {
    if (!banner) return;
    setDeleting(true);
    setError(null);
    try {
      const result = await deleteBanner({ data: { id: banner.id } });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success("Banner deleted");
      await announceBannersChanged();
      onDeleted();
      onOpenChange(false);
    } catch (err) {
      setError(bannerErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={Boolean(banner)} onOpenChange={(open) => !deleting && onOpenChange(open)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-lg font-bold">Delete banner?</DialogTitle>
          <DialogDescription>
            “{banner?.title}” will be removed from the Play page and its uploaded image will be
            deleted. This cannot be undone.
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="cancel"
            onClick={() => onOpenChange(false)}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => void handleDelete()}
            disabled={deleting}
          >
            {deleting ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 aria-hidden="true" />
            )}
            {deleting ? "Deleting…" : "Delete banner"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function BannerManager({ banners, onDone }: { banners: Banner[]; onDone: () => void }) {
  const sorted = useMemo(() => sortBanners(banners), [banners]);
  const nextOrder = sorted.reduce((max, banner) => Math.max(max, banner.display_order), -1) + 1;
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Banner | null>(null);
  const [deleting, setDeleting] = useState<Banner | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (banner: Banner) => {
    setEditing(banner);
    setFormOpen(true);
  };

  const move = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= sorted.length || reordering) return;
    const ids = sorted.map((banner) => banner.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setReordering(true);
    try {
      const result = await reorderBanners({ data: { ids } });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Banner order updated");
      await announceBannersChanged();
      onDone();
    } catch (error) {
      toast.error(bannerErrorMessage(error));
    } finally {
      setReordering(false);
    }
  };

  const toggleActive = async (banner: Banner) => {
    setBusyId(banner.id);
    try {
      const result = await saveBanner({
        data: {
          id: banner.id,
          image_url: banner.image_url,
          title: banner.title,
          cta_text: banner.cta_text,
          cta_link: banner.cta_link,
          display_order: banner.display_order,
          is_active: !banner.is_active,
          start_date: banner.start_date,
          end_date: banner.end_date,
        },
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(banner.is_active ? "Banner paused" : "Banner activated");
      await announceBannersChanged();
      onDone();
    } catch (error) {
      toast.error(bannerErrorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-4" aria-label="Banner Manager">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-black tracking-tight">Banner Manager</h2>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Banners appear on the Play page in display order. Only active banners inside their start
            and end window are shown to players.
          </p>
        </div>
        <Button variant="glow" onClick={openCreate}>
          <Plus aria-hidden="true" /> New banner
        </Button>
      </div>

      {sorted.length === 0 ? (
        <div className="panel flex flex-col items-center gap-3 px-6 py-10 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-black bg-muted text-primary ring-1 ring-inset ring-[#65AFFF]/25">
            <ImagePlus className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="font-display text-base font-bold">No banners yet</p>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              Create your first banner to promote a tournament, reward or event on the Play page.
            </p>
          </div>
          <Button variant="glow" onClick={openCreate}>
            <Plus aria-hidden="true" /> Create first banner
          </Button>
        </div>
      ) : (
        <ul className="space-y-3">
          {sorted.map((banner, index) => {
            const status = bannerStatus(banner);
            const busy = busyId === banner.id;
            return (
              <li key={banner.id} className="panel overflow-hidden">
                <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-stretch sm:p-4">
                  <div className="relative aspect-[20/9] w-full shrink-0 overflow-hidden rounded-lg border border-black bg-muted sm:aspect-auto sm:h-24 sm:w-44">
                    <Thumb src={banner.image_url} alt={`Banner preview: ${banner.title}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-black bg-muted px-1.5 py-0.5 font-display text-[10px] font-bold tabular-nums text-muted-foreground">
                        #{index + 1}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider",
                          statusTone[status],
                        )}
                      >
                        {status === "Scheduled" && (
                          <CalendarClock className="h-3 w-3" aria-hidden="true" />
                        )}
                        {status}
                      </span>
                      <h3 className="min-w-0 truncate font-display text-base font-bold">
                        {banner.title}
                      </h3>
                    </div>
                    <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
                      Order {banner.display_order} ·{" "}
                      {banner.start_date ? formatDateTime(banner.start_date) : "No start"} →{" "}
                      {banner.end_date ? formatDateTime(banner.end_date) : "No end"}
                    </p>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {banner.cta_text && banner.cta_link
                        ? `CTA: ${banner.cta_text} → ${banner.cta_link}`
                        : "No CTA button"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 sm:max-w-[260px] sm:justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openEdit(banner)}
                      disabled={busy || reordering}
                    >
                      <Pencil aria-hidden="true" /> Edit
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-9 w-9"
                      onClick={() => void toggleActive(banner)}
                      disabled={busy || reordering}
                      aria-label={
                        banner.is_active ? `Pause ${banner.title}` : `Activate ${banner.title}`
                      }
                      title={banner.is_active ? "Pause banner" : "Activate banner"}
                    >
                      {busy ? (
                        <Loader2 className="animate-spin" aria-hidden="true" />
                      ) : (
                        <Power aria-hidden="true" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-9 w-9"
                      onClick={() => void move(index, -1)}
                      disabled={index === 0 || reordering || busy}
                      aria-label={`Move ${banner.title} up`}
                      title="Move up"
                    >
                      <ArrowUp aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-9 w-9"
                      onClick={() => void move(index, 1)}
                      disabled={index === sorted.length - 1 || reordering || busy}
                      aria-label={`Move ${banner.title} down`}
                      title="Move down"
                    >
                      <ArrowDown aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 text-destructive hover:text-destructive"
                      onClick={() => setDeleting(banner)}
                      disabled={busy || reordering}
                      aria-label={`Delete ${banner.title}`}
                      title="Delete banner"
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <BannerFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        banner={editing}
        nextOrder={nextOrder}
        onSaved={onDone}
      />
      <DeleteBannerDialog
        banner={deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        onDeleted={onDone}
      />
    </section>
  );
}
