import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ImagePlus, Minus, Plus, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Profile } from "@/hooks/useAuth";
import {
  AVATAR_BUCKET,
  AVATAR_MAX_BYTES,
  AVATAR_OUTPUT_SIZE,
  avatarObjectPath,
  friendlyAvatarError,
  isOwnAvatarPath,
  validateAvatarFile,
} from "@/lib/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const VIEWPORT = 280;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

type LoadedImage = {
  element: HTMLImageElement;
  url: string;
  width: number;
  height: number;
};

type Offset = { x: number; y: number };

function clampOffset(offset: Offset, zoom: number, width: number, height: number): Offset {
  const baseScale = Math.max(VIEWPORT / width, VIEWPORT / height) * zoom;
  const maxX = Math.max(0, (width * baseScale - VIEWPORT) / 2);
  const maxY = Math.max(0, (height * baseScale - VIEWPORT) / 2);
  return {
    x: Math.min(maxX, Math.max(-maxX, offset.x)),
    y: Math.min(maxY, Math.max(-maxY, offset.y)),
  };
}

async function renderAvatarBlob(image: LoadedImage, zoom: number, offset: Offset): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = AVATAR_OUTPUT_SIZE;
  canvas.height = AVATAR_OUTPUT_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported");
  const ratio = AVATAR_OUTPUT_SIZE / VIEWPORT;
  const clamped = clampOffset(offset, zoom, image.width, image.height);
  const baseScale = Math.max(VIEWPORT / image.width, VIEWPORT / image.height) * zoom;
  const drawW = image.width * baseScale;
  const drawH = image.height * baseScale;
  const x = ((VIEWPORT - drawW) / 2 + clamped.x) * ratio;
  const y = ((VIEWPORT - drawH) / 2 + clamped.y) * ratio;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#003259";
  ctx.fillRect(0, 0, AVATAR_OUTPUT_SIZE, AVATAR_OUTPUT_SIZE);
  ctx.drawImage(image.element, x, y, drawW * ratio, drawH * ratio);

  const webp = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", 0.86),
  );
  if (webp && webp.type === "image/webp" && webp.size > 0) return webp;
  const jpeg = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.88),
  );
  if (jpeg && jpeg.size > 0) return jpeg;
  throw new Error("Couldn't prepare your image.");
}

type AvatarUploadDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string | null;
  currentAvatarUrl: string | null | undefined;
};

export function AvatarUploadDialog({
  open,
  onOpenChange,
  userId,
  currentAvatarUrl,
}: AvatarUploadDialogProps) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 });
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origin: Offset;
  } | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const reset = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setImage(null);
    setZoom(MIN_ZOOM);
    setOffset({ x: 0, y: 0 });
    setFileError(null);
    setUploadError(null);
    setDragging(false);
    dragRef.current = null;
  }, []);

  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const check = validateAvatarFile(file);
    if (!check.ok) {
      setFileError(check.message);
      setUploadError(null);
      return;
    }
    setFileError(null);
    setUploadError(null);
    const url = URL.createObjectURL(file);
    const element = new Image();
    element.onload = () => {
      if (!element.naturalWidth || !element.naturalHeight) {
        URL.revokeObjectURL(url);
        setFileError("We couldn't read that image. Try a different file.");
        return;
      }
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = url;
      setImage({ element, url, width: element.naturalWidth, height: element.naturalHeight });
      setZoom(MIN_ZOOM);
      setOffset({ x: 0, y: 0 });
    };
    element.onerror = () => {
      URL.revokeObjectURL(url);
      setFileError("We couldn't read that image. Try a different file.");
    };
    element.src = url;
  }

  function handleZoom(next: number) {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    setZoom(clamped);
    if (image) setOffset((prev) => clampOffset(prev, clamped, image.width, image.height));
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!image || busy) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: offset,
    };
    setDragging(true);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || !image || drag.pointerId !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const scale = VIEWPORT / Math.max(1, rect.width);
    const next = {
      x: drag.origin.x + (event.clientX - drag.startX) * scale,
      y: drag.origin.y + (event.clientY - drag.startY) * scale,
    };
    setOffset(clampOffset(next, zoom, image.width, image.height));
  }

  function handlePointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
  }

  async function handleConfirm() {
    if (!image || !userId || busy) return;
    setBusy(true);
    setUploadError(null);
    let uploadedPath: string | null = null;
    try {
      const blob = await renderAvatarBlob(image, zoom, offset);
      if (blob.size > AVATAR_MAX_BYTES) {
        setUploadError("That image is larger than 2 MB. Choose a smaller file.");
        return;
      }
      const previous = currentAvatarUrl ?? null;
      const path = avatarObjectPath(userId, Date.now(), blob.type);
      const { error: uploadError } = await supabase.storage.from(AVATAR_BUCKET).upload(path, blob, {
        contentType: blob.type,
        cacheControl: "3600",
        upsert: false,
      });
      if (uploadError) throw uploadError;
      uploadedPath = path;

      const { error: profileError } = await supabase
        .from("profiles")
        .update({ avatar_url: path })
        .eq("id", userId);
      if (profileError) throw profileError;

      queryClient.setQueryData<Profile | null>(["profile", userId], (old) =>
        old ? { ...old, avatar_url: path } : old,
      );
      void queryClient.invalidateQueries({ queryKey: ["profile", userId] });

      if (isOwnAvatarPath(previous, userId) && previous !== path) {
        try {
          await supabase.storage.from(AVATAR_BUCKET).remove([previous!]);
        } catch {
          // Old avatar cleanup is best-effort; the new photo is already saved.
        }
      }

      toast.success("Profile photo updated.");
      reset();
      onOpenChange(false);
    } catch (err) {
      if (uploadedPath && isOwnAvatarPath(uploadedPath, userId)) {
        try {
          await supabase.storage.from(AVATAR_BUCKET).remove([uploadedPath]);
        } catch {
          // Ignore cleanup failure and keep the friendly upload error.
        }
      }
      setUploadError(friendlyAvatarError(err));
    } finally {
      setBusy(false);
    }
  }

  const baseScale = image ? Math.max(VIEWPORT / image.width, VIEWPORT / image.height) * zoom : 1;
  const drawW = image ? image.width * baseScale : VIEWPORT;
  const drawH = image ? image.height * baseScale : VIEWPORT;
  const drawLeft =
    (VIEWPORT - drawW) / 2 + (image ? clampOffset(offset, zoom, image.width, image.height).x : 0);
  const drawTop =
    (VIEWPORT - drawH) / 2 + (image ? clampOffset(offset, zoom, image.width, image.height).y : 0);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && busy) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-[360px] p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle>Profile Picture</DialogTitle>
          <DialogDescription>
            Choose a square photo. JPG, PNG or WebP up to 2 MB. Drag to reposition and zoom to crop.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={handleFileChange}
          disabled={busy}
          aria-label="Choose a profile image"
        />

        {!image ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={busy}
              className="flex min-h-44 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#65AFFF]/50 bg-muted/70 px-4 py-6 text-center transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <ImagePlus className="h-8 w-8 text-accent" aria-hidden="true" />
              <span className="font-display text-sm font-bold uppercase tracking-wider">
                Choose Photo
              </span>
              <span className="text-xs text-muted-foreground">JPG, PNG or WebP · max 2 MB</span>
            </button>
            {fileError && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/60 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {fileError}
              </p>
            )}
            <Button variant="cancel" className="w-full" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-center font-display text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
              Preview
            </p>
            <div
              className={`relative mx-auto overflow-hidden rounded-xl border border-black bg-muted ring-1 ring-inset ring-[#65AFFF]/40 ${
                dragging ? "cursor-grabbing" : "cursor-grab"
              }`}
              style={{ width: VIEWPORT, height: VIEWPORT, maxWidth: "100%", touchAction: "none" }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              role="img"
              aria-label="Square crop preview of your profile picture"
            >
              <img
                src={image.url}
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none select-none"
                style={{ width: drawW, height: drawH, left: drawLeft, top: drawTop }}
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-display text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Zoom
                </span>
                <span className="font-display text-xs font-bold tabular-nums text-foreground">
                  {zoom.toFixed(1)}×
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => handleZoom(zoom - 0.25)}
                  disabled={busy || zoom <= MIN_ZOOM}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-black bg-surface text-foreground ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-card disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <input
                  type="range"
                  min={MIN_ZOOM}
                  max={MAX_ZOOM}
                  step={0.05}
                  value={zoom}
                  onChange={(event) => handleZoom(Number(event.target.value))}
                  disabled={busy}
                  aria-label="Zoom"
                  className="h-11 w-full cursor-pointer accent-[#FFD000]"
                />
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => handleZoom(zoom + 0.25)}
                  disabled={busy || zoom >= MAX_ZOOM}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-black bg-surface text-foreground ring-1 ring-inset ring-[#65AFFF]/25 transition-colors hover:bg-card disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            {(fileError || uploadError) && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/60 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {uploadError ?? fileError}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  setFileError(null);
                  setUploadError(null);
                  inputRef.current?.click();
                }}
                disabled={busy}
              >
                Change
              </Button>
              <Button
                variant="cancel"
                className="w-full"
                onClick={() => {
                  reset();
                  onOpenChange(false);
                }}
                disabled={busy}
              >
                Cancel
              </Button>
            </div>
            <Button className="w-full" onClick={handleConfirm} disabled={busy || !userId}>
              <Upload aria-hidden="true" />
              {busy ? "Uploading…" : "Confirm & Save"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
