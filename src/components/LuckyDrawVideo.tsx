import { ExternalLink, PlayCircle } from "lucide-react";
import { parseLuckyDrawVideo } from "@/lib/lucky-draw";

export function LuckyDrawVideo({
  url,
  title = "Lucky draw result video",
  className = "",
}: {
  url: string;
  title?: string;
  className?: string;
}) {
  const video = parseLuckyDrawVideo(url);
  if (!video) return null;

  if (video.kind === "youtube") {
    return (
      <div
        className={`overflow-hidden rounded-lg border-2 border-black bg-black shadow-[var(--shadow-card)] ${className}`}
      >
        <iframe
          src={video.embedUrl}
          title={title}
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          className="aspect-video w-full"
        />
      </div>
    );
  }

  if (video.kind === "video") {
    return (
      <div
        className={`overflow-hidden rounded-lg border-2 border-black bg-black shadow-[var(--shadow-card)] ${className}`}
      >
        <video controls preload="metadata" playsInline className="aspect-video w-full bg-black">
          <source src={video.src} />
          <a
            href={video.watchUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 p-4 text-sm font-semibold text-primary underline"
          >
            <PlayCircle className="h-4 w-4" /> Open the result video
          </a>
        </video>
      </div>
    );
  }

  return (
    <a
      href={video.watchUrl}
      target="_blank"
      rel="noreferrer"
      className={`flex min-h-12 items-center justify-between gap-3 rounded-lg border-2 border-black bg-secondary px-4 py-3 text-sm font-bold text-secondary-foreground transition-[filter,transform] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-px motion-reduce:transition-none ${className}`}
    >
      <span className="inline-flex items-center gap-2">
        <PlayCircle className="h-5 w-5 text-primary" aria-hidden="true" />
        Watch the result video
      </span>
      <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
    </a>
  );
}
