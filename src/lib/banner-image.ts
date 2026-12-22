import {
  BANNER_MAX_UPLOAD_BYTES,
  BANNER_MIME_TYPES,
  BANNER_OUTPUT_HEIGHT,
  BANNER_OUTPUT_WIDTH,
} from "./banners";

export function validateBannerFile(file: File): string | null {
  if (!(BANNER_MIME_TYPES as readonly string[]).includes(file.type)) {
    return "Use a JPG, PNG or WebP image.";
  }
  if (file.size === 0) return "That file is empty. Choose another image.";
  if (file.size > BANNER_MAX_UPLOAD_BYTES) return "Image is too large. Choose one under 10 MB.";
  return null;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Couldn't read that image."));
    };
    image.src = url;
  });
}

export async function optimizeBannerImage(file: File): Promise<Blob> {
  const problem = validateBannerFile(file);
  if (problem) throw new Error(problem);

  const image = await loadImage(file);
  if (!image.naturalWidth || !image.naturalHeight) throw new Error("Couldn't read that image.");

  const canvas = document.createElement("canvas");
  canvas.width = BANNER_OUTPUT_WIDTH;
  canvas.height = BANNER_OUTPUT_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image processing isn't supported in this browser.");

  const targetRatio = BANNER_OUTPUT_WIDTH / BANNER_OUTPUT_HEIGHT;
  const sourceRatio = image.naturalWidth / image.naturalHeight;
  let sx = 0;
  let sy = 0;
  let sw = image.naturalWidth;
  let sh = image.naturalHeight;
  if (sourceRatio > targetRatio) {
    sw = Math.round(image.naturalHeight * targetRatio);
    sx = Math.round((image.naturalWidth - sw) / 2);
  } else {
    sh = Math.round(image.naturalWidth / targetRatio);
    sy = Math.round((image.naturalHeight - sh) / 2);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", 0.84),
  );
  if (!blob) throw new Error("Couldn't prepare that image. Try another file.");
  return blob;
}

export function bannerObjectPath() {
  const random = Math.random().toString(36).slice(2, 10);
  return `banner-${Date.now()}-${random}.webp`;
}
