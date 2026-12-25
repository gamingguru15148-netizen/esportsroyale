import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ExternalLink, ImageOff, Megaphone, Pause, Play, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { isExternalCtaLink, type PublicBanner } from "@/lib/banners";
import { cn } from "@/lib/utils";

const AUTOPLAY_MS = 5000;

const ctaClass =
  "absolute bottom-3 left-3 inline-flex min-h-9 items-center gap-1.5 rounded-lg border-2 border-black bg-primary px-3 py-1.5 font-display text-xs font-black uppercase tracking-wide text-primary-foreground shadow-[var(--shadow-button)] transition-[filter,transform] hover:brightness-110 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-black motion-reduce:transition-none";

function BannerCta({ banner }: { banner: PublicBanner }) {
  if (!banner.cta_text || !banner.cta_link) return null;
  if (isExternalCtaLink(banner.cta_link)) {
    return (
      <a href={banner.cta_link} target="_blank" rel="noopener noreferrer" className={ctaClass}>
        {banner.cta_text}
        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  }
  return (
    <Link to={banner.cta_link as never} className={ctaClass}>
      {banner.cta_text}
    </Link>
  );
}

function BannerSlide({ banner, priority }: { banner: PublicBanner; priority: boolean }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [banner.image_url]);

  return (
    <div className="relative aspect-[2.05/1] w-full overflow-hidden rounded-2xl border border-black bg-muted sm:aspect-[2.15/1]">
      {failed ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-muted text-muted-foreground">
          <ImageOff className="h-7 w-7 opacity-60" aria-hidden="true" />
          <span className="px-4 text-center text-xs">{banner.title}</span>
        </div>
      ) : (
        <img
          src={banner.image_url}
          alt={banner.title}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
          className="h-full w-full select-none object-cover"
        />
      )}
      {banner.cta_text && banner.cta_link && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/70 to-transparent"
          aria-hidden="true"
        />
      )}
      <BannerCta banner={banner} />
    </div>
  );
}

function CarouselSkeleton() {
  return (
    <section aria-label="Featured announcements" aria-busy="true">
      <div className="relative aspect-[2.05/1] w-full overflow-hidden rounded-2xl border border-black bg-muted sm:aspect-[2.15/1]">
        <Skeleton className="h-full w-full rounded-none bg-white/10" />
      </div>
      <div className="mt-3 flex items-center justify-center gap-1.5" aria-hidden="true">
        <span className="h-2 w-2 rounded-full bg-white/20" />
        <span className="h-2 w-5 rounded-full bg-white/20" />
        <span className="h-2 w-2 rounded-full bg-white/20" />
      </div>
    </section>
  );
}

export function BannerCarousel({
  banners,
  isLoading = false,
  isError = false,
  onRetry,
}: {
  banners: PublicBanner[];
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
}) {
  const count = banners.length;
  const scrollerRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<(HTMLLIElement | null)[]>([]);
  const activeRef = useRef(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [interacting, setInteracting] = useState(false);

  const setActive = useCallback((index: number) => {
    activeRef.current = index;
    setActiveIndex(index);
  }, []);

  const goTo = useCallback(
    (index: number, smooth = true) => {
      const scroller = scrollerRef.current;
      const slide = slideRefs.current[index];
      if (!scroller || !slide) return;
      const scrollerRect = scroller.getBoundingClientRect();
      const slideRect = slide.getBoundingClientRect();
      const delta =
        slideRect.left + slideRect.width / 2 - (scrollerRect.left + scrollerRect.width / 2);
      scroller.scrollTo({
        left: Math.max(0, scroller.scrollLeft + delta),
        behavior: smooth ? "smooth" : "auto",
      });
      setActive(index);
    },
    [setActive],
  );

  useEffect(() => {
    if (activeRef.current >= count) goTo(0, false);
  }, [count, goTo]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || count < 2) return;
    let frame = 0;
    const handleScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const rect = scroller.getBoundingClientRect();
        const center = rect.left + rect.width / 2;
        let best = 0;
        let bestDistance = Number.POSITIVE_INFINITY;
        slideRefs.current.forEach((slide, index) => {
          if (!slide) return;
          const slideRect = slide.getBoundingClientRect();
          const distance = Math.abs(slideRect.left + slideRect.width / 2 - center);
          if (distance < bestDistance) {
            bestDistance = distance;
            best = index;
          }
        });
        if (best !== activeRef.current) setActive(best);
      });
    };
    scroller.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", handleScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [count, setActive]);

  useEffect(() => {
    if (count < 2 || userPaused || interacting) return;
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      goTo((activeRef.current + 1) % count);
    }, AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [count, userPaused, interacting, goTo]);

  if (isLoading) return <CarouselSkeleton />;

  if (isError) {
    return (
      <section
        aria-label="Featured announcements"
        className="glass-panel flex flex-col items-center gap-3 rounded-2xl px-6 py-8 text-center"
      >
        <Megaphone className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
        <div>
          <p className="font-display text-sm font-bold">Announcements couldn't load</p>
          <p className="mt-1 text-xs text-muted-foreground">Check your connection and try again.</p>
        </div>
        {onRetry && (
          <Button type="button" size="sm" variant="outline" onClick={onRetry}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </Button>
        )}
      </section>
    );
  }

  if (count === 0) {
    return (
      <section
        aria-label="Featured announcements"
        className="glass-panel flex items-center gap-3 rounded-2xl px-4 py-4"
      >
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary"
          aria-hidden="true"
        >
          <Megaphone className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="font-display text-sm font-bold">No announcements right now</p>
          <p className="text-xs text-muted-foreground">New events and promos will appear here.</p>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Featured announcements" aria-roledescription="carousel">
      <div
        ref={scrollerRef}
        role="group"
        tabIndex={count > 1 ? 0 : -1}
        aria-label="Announcement banners"
        className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-[4%] pb-1 [scrollbar-width:none] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-scrollbar]:hidden"
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setInteracting(true);
        }}
        onPointerLeave={() => setInteracting(false)}
        onPointerDown={() => setInteracting(true)}
        onPointerUp={() => setInteracting(false)}
        onPointerCancel={() => setInteracting(false)}
        onFocusCapture={() => setInteracting(true)}
        onBlurCapture={() => setInteracting(false)}
        onKeyDown={(event) => {
          if (count < 2) return;
          if (event.key === "ArrowRight") {
            event.preventDefault();
            goTo((activeIndex + 1) % count);
          } else if (event.key === "ArrowLeft") {
            event.preventDefault();
            goTo((activeIndex - 1 + count) % count);
          }
        }}
      >
        <ul className="contents">
          {banners.map((banner, index) => (
            <li
              key={banner.id}
              ref={(element) => {
                slideRefs.current[index] = element;
              }}
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${count}: ${banner.title}`}
              className="relative w-[92%] shrink-0 snap-center"
            >
              <BannerSlide banner={banner} priority={index === 0} />
            </li>
          ))}
        </ul>
      </div>

      {count > 1 && (
        <div className="relative mt-2 flex items-center justify-center">
          <div className="flex items-center" role="tablist" aria-label="Choose announcement">
            {banners.map((banner, index) => {
              const isActive = index === activeIndex;
              return (
                <button
                  key={banner.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={`Show banner ${index + 1} of ${count}: ${banner.title}`}
                  onClick={() => goTo(index)}
                  className="flex h-8 min-w-6 items-center justify-center rounded-full px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    className={cn(
                      "block h-2 rounded-full transition-all duration-300 motion-reduce:transition-none",
                      isActive ? "w-5 bg-primary" : "w-2 bg-white/30",
                    )}
                  />
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setUserPaused((paused) => !paused)}
            aria-label={userPaused ? "Play slideshow" : "Pause slideshow"}
            aria-pressed={userPaused}
            className="absolute right-0 flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
          >
            {userPaused ? (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      )}
    </section>
  );
}
