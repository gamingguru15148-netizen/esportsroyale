import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ImageOff,
  Megaphone,
  Pause,
  Play,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { isExternalCtaLink, type PublicBanner } from "@/lib/banners";

interface BannerCarouselProps {
  banners: PublicBanner[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  className?: string;
}

const controlClass =
  "flex h-11 w-11 items-center justify-center rounded-lg border border-white/15 bg-black/50 text-white backdrop-blur-sm transition-colors hover:bg-black/80 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40";

const ctaClass =
  "mt-2.5 inline-flex min-h-11 items-center gap-2 rounded-lg border border-black bg-primary px-4 font-display text-xs font-extrabold uppercase tracking-wide text-primary-foreground shadow-[var(--shadow-button)] transition-[filter,transform] duration-150 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-black active:translate-y-px sm:mt-3 sm:text-sm";

function BannerCta({ banner }: { banner: PublicBanner }) {
  if (!banner.cta_text || !banner.cta_link) return null;
  const external = isExternalCtaLink(banner.cta_link);
  if (external) {
    return (
      <a href={banner.cta_link} target="_blank" rel="noopener noreferrer" className={ctaClass}>
        {banner.cta_text}
        <ExternalLink className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  }
  return (
    <Link to={banner.cta_link as never} className={ctaClass}>
      {banner.cta_text}
      <ChevronRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}

function BannerSlide({
  banner,
  active,
  priority,
}: {
  banner: PublicBanner;
  active: boolean;
  priority: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const image = imageRef.current;
    if (!image || !image.complete) return;
    if (image.naturalWidth > 0) setLoaded(true);
    else setFailed(true);
  }, [banner.image_url]);

  return (
    <div
      role="group"
      aria-roledescription="slide"
      aria-label={banner.title}
      aria-hidden={!active}
      className={cn(
        "absolute inset-0 transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none",
        active ? "scale-100 opacity-100" : "pointer-events-none scale-[1.015] opacity-0",
      )}
    >
      {!loaded && !failed && (
        <div className="absolute inset-0 bg-muted" aria-hidden="true">
          <Skeleton className="h-full w-full rounded-none bg-white/10" />
        </div>
      )}
      {failed ? (
        <div
          className="flex h-full w-full items-center justify-center bg-gradient-to-br from-muted via-card to-surface text-muted-foreground"
          aria-hidden="true"
        >
          <ImageOff className="h-10 w-10 opacity-60" />
        </div>
      ) : (
        <img
          ref={imageRef}
          src={banner.image_url}
          alt={banner.title}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={cn(
            "h-full w-full select-none object-cover transition-opacity duration-500 motion-reduce:transition-none",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      )}
    </div>
  );
}

function CarouselSkeleton() {
  return (
    <section aria-label="Featured announcements" aria-busy="true">
      <div className="panel relative aspect-[16/10] overflow-hidden sm:aspect-[2.15/1]">
        <Skeleton className="absolute inset-0 rounded-none bg-white/10" />
        <div className="absolute inset-0 flex flex-col justify-between p-3 sm:p-5">
          <Skeleton className="h-7 w-24 rounded-full bg-white/15" />
          <div className="space-y-2.5">
            <Skeleton className="h-6 w-3/4 bg-white/15 sm:h-8" />
            <Skeleton className="h-11 w-36 bg-white/15" />
          </div>
        </div>
      </div>
    </section>
  );
}

export function BannerCarousel({
  banners,
  isLoading = false,
  isError = false,
  onRetry,
  className,
}: BannerCarouselProps) {
  const count = banners.length;
  const [index, setIndex] = useState(0);
  const [hovering, setHovering] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [touchPaused, setTouchPaused] = useState(false);
  const [manualPaused, setManualPaused] = useState(false);
  const touchResumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);

  const safeIndex = count > 0 ? Math.min(index, count - 1) : 0;
  const activeBanner = banners[safeIndex];
  const paused = hovering || focusWithin || touchPaused || manualPaused;

  useEffect(() => {
    if (index >= count) setIndex(0);
  }, [count, index]);

  useEffect(() => {
    if (count <= 1 || paused) return;
    const timer = window.setTimeout(() => setIndex((current) => (current + 1) % count), 4000);
    return () => window.clearTimeout(timer);
  }, [count, paused, index]);

  useEffect(
    () => () => {
      if (touchResumeTimer.current) clearTimeout(touchResumeTimer.current);
    },
    [],
  );

  const goTo = (next: number) => {
    if (count === 0) return;
    setIndex(((next % count) + count) % count);
  };

  const scheduleTouchResume = () => {
    if (touchResumeTimer.current) clearTimeout(touchResumeTimer.current);
    touchResumeTimer.current = setTimeout(() => setTouchPaused(false), 4000);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    dragStart.current = { x: event.clientX, y: event.clientY };
    if (event.pointerType !== "mouse") {
      if (touchResumeTimer.current) clearTimeout(touchResumeTimer.current);
      setTouchPaused(true);
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = dragStart.current;
    dragStart.current = null;
    if (event.pointerType !== "mouse") scheduleTouchResume();
    if (!start || count <= 1) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      goTo(dx < 0 ? safeIndex + 1 : safeIndex - 1);
    }
  };

  if (isLoading) return <CarouselSkeleton />;

  if (isError) {
    return (
      <section
        aria-label="Featured announcements"
        className={cn("panel flex min-h-[176px] flex-col items-center justify-center gap-3 p-6 text-center", className)}
      >
        <AlertTriangle className="h-7 w-7 text-primary" aria-hidden="true" />
        <div>
          <p className="font-display text-base font-bold">Announcements couldn't load</p>
          <p className="mt-1 text-sm text-muted-foreground">Check your connection and try again.</p>
        </div>
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw aria-hidden="true" /> Retry
        </Button>
      </section>
    );
  }

  if (count === 0 || !activeBanner) {
    return (
      <section
        aria-label="Featured announcements"
        className={cn("panel flex min-h-[156px] flex-col items-center justify-center gap-2.5 p-6 text-center", className)}
      >
        <Megaphone className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
        <p className="font-display text-base font-bold">No announcements right now</p>
        <p className="max-w-xs text-sm text-muted-foreground">
          New events and rewards will appear here as soon as they go live.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured announcements"
      className={cn("panel overflow-hidden", className)}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusWithin(false);
      }}
    >
      <div
        className="relative aspect-[16/10] touch-pan-y select-none overflow-hidden sm:aspect-[2.15/1]"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {banners.map((banner, bannerIndex) => (
          <BannerSlide
            key={`${banner.id}:${banner.image_url}`}
            banner={banner}
            active={bannerIndex === safeIndex}
            priority={bannerIndex < 2}
          />
        ))}

        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/10"
          aria-hidden="true"
        />

        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 sm:p-5">
          <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-primary/40 bg-black/55 px-2.5 font-display text-[10px] font-bold uppercase tracking-[0.2em] text-primary backdrop-blur-sm sm:text-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
            Spotlight
          </span>

          {count > 1 && (
            <div className="flex items-center gap-1 rounded-xl border border-white/15 bg-black/35 p-1 backdrop-blur-sm">
              <button
                type="button"
                className={controlClass}
                onClick={() => setManualPaused((value) => !value)}
                aria-label={manualPaused ? "Resume automatic banner rotation" : "Pause automatic banner rotation"}
                aria-pressed={manualPaused}
              >
                {manualPaused ? (
                  <Play className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Pause className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                className={controlClass}
                onClick={() => goTo(safeIndex - 1)}
                aria-label="Previous banner"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                className={controlClass}
                onClick={() => goTo(safeIndex + 1)}
                aria-label="Next banner"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-3 sm:p-5">
          <div key={`${activeBanner.id}:${activeBanner.image_url}`} className="min-w-0 max-w-[78%] sm:max-w-[68%]">
            <h2 className="line-clamp-2 text-balance font-display text-xl font-black uppercase leading-[1.04] tracking-tight text-white [text-shadow:0_2px_12px_rgba(0,0,0,0.65)] sm:text-3xl">
              {activeBanner.title}
            </h2>
            <BannerCta banner={activeBanner} />
          </div>

          {count > 1 && (
            <div className="flex max-w-[140px] shrink-0 items-center justify-end gap-0.5 overflow-x-auto" aria-label="Choose a banner">
              {banners.map((banner, bannerIndex) => (
                <button
                  key={banner.id}
                  type="button"
                  onClick={() => goTo(bannerIndex)}
                  aria-label={`Show banner ${bannerIndex + 1}: ${banner.title}`}
                  aria-current={bannerIndex === safeIndex ? "true" : undefined}
                  className="group flex h-11 w-7 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    className={cn(
                      "block h-1.5 rounded-full transition-[width,background-color] duration-200 motion-reduce:transition-none",
                      bannerIndex === safeIndex
                        ? "w-5 bg-primary"
                        : "w-2.5 bg-white/55 group-hover:bg-white",
                    )}
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
