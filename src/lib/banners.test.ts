import { test } from "node:test";
import { deepEqual, equal, ok } from "node:assert/strict";
import {
  bannerInputSchema,
  bannerStatus,
  bannerStoragePathFromUrl,
  filterActiveBanners,
  fromDateTimeLocalValue,
  isBannerLive,
  isExternalCtaLink,
  isValidCtaLink,
  toDateTimeLocalValue,
  type Banner,
} from "./banners";

const now = Date.parse("2026-12-22T12:00:00.000Z");

function makeBanner(overrides: Partial<Banner> = {}): Banner {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    image_url: "https://example.supabase.co/storage/v1/object/public/banners/banner-1.webp",
    title: "Friday Firestorm",
    cta_text: "Join now",
    cta_link: "/play/tournaments",
    display_order: 0,
    is_active: true,
    start_date: null,
    end_date: null,
    created_at: "2026-12-20T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

const baseInput = {
  image_url: "https://example.supabase.co/storage/v1/object/public/banners/banner-1.webp",
  title: "  Friday Firestorm  ",
  cta_text: "Join now",
  cta_link: "/play/tournaments",
  display_order: 2,
  is_active: true,
  start_date: null,
  end_date: null,
};

test("shows active banners inside their inclusive date window", () => {
  equal(isBannerLive(makeBanner(), now), true);
  equal(isBannerLive(makeBanner({ is_active: false }), now), false);
  equal(isBannerLive(makeBanner({ start_date: "2026-12-22T12:00:00.000Z" }), now), true);
  equal(isBannerLive(makeBanner({ start_date: "2026-12-22T12:00:00.001Z" }), now), false);
  equal(isBannerLive(makeBanner({ end_date: "2026-12-22T12:00:00.000Z" }), now), true);
  equal(isBannerLive(makeBanner({ end_date: "2026-12-22T11:59:59.999Z" }), now), false);
});

test("filters inactive and out-of-window banners and sorts by display order", () => {
  const banners = [
    makeBanner({ id: "a", title: "Third", display_order: 3 }),
    makeBanner({ id: "b", title: "Paused", is_active: false, display_order: 0 }),
    makeBanner({
      id: "c",
      title: "Scheduled",
      start_date: "2026-12-23T00:00:00.000Z",
      display_order: 0,
    }),
    makeBanner({
      id: "d",
      title: "Expired",
      end_date: "2026-12-21T00:00:00.000Z",
      display_order: 0,
    }),
    makeBanner({
      id: "e",
      title: "First tie",
      display_order: 1,
      created_at: "2026-12-19T00:00:00.000Z",
    }),
    makeBanner({
      id: "f",
      title: "Second tie",
      display_order: 1,
      created_at: "2026-12-20T00:00:00.000Z",
    }),
  ];
  deepEqual(
    filterActiveBanners(banners, now).map((banner) => banner.id),
    ["e", "f", "a"],
  );
});

test("reports live, scheduled, expired and paused states", () => {
  equal(bannerStatus(makeBanner(), now), "Live");
  equal(bannerStatus(makeBanner({ is_active: false }), now), "Paused");
  equal(bannerStatus(makeBanner({ start_date: "2026-12-23T00:00:00.000Z" }), now), "Scheduled");
  equal(bannerStatus(makeBanner({ end_date: "2026-12-21T00:00:00.000Z" }), now), "Expired");
});

test("allows internal paths and http(s) links only", () => {
  equal(isValidCtaLink("/play/tournaments"), true);
  equal(isValidCtaLink("https://example.com/event"), true);
  equal(isValidCtaLink("http://example.com/event"), true);
  equal(isValidCtaLink("//evil.example"), false);
  equal(isValidCtaLink("javascript:alert(1)"), false);
  equal(isValidCtaLink("play/tournaments"), false);
  equal(isValidCtaLink("https://example.com/has space"), false);
  equal(isExternalCtaLink("https://example.com"), true);
  equal(isExternalCtaLink("/play/tournaments"), false);
});

test("normalises a valid banner payload", () => {
  const parsed = bannerInputSchema.parse(baseInput);
  equal(parsed.title, "Friday Firestorm");
  equal(parsed.display_order, 2);
  equal(parsed.cta_text, "Join now");
});

test("allows a banner without a CTA", () => {
  const parsed = bannerInputSchema.parse({ ...baseInput, cta_text: "", cta_link: null });
  equal(parsed.cta_text, null);
  equal(parsed.cta_link, null);
});

test("rejects a partial CTA, unsafe link, reversed dates and negative order", () => {
  equal(
    bannerInputSchema.safeParse({ ...baseInput, cta_text: "", cta_link: "/play" }).success,
    false,
  );
  equal(
    bannerInputSchema.safeParse({ ...baseInput, cta_link: "javascript:alert(1)" }).success,
    false,
  );
  equal(
    bannerInputSchema.safeParse({
      ...baseInput,
      start_date: "2026-12-23T12:00:00.000Z",
      end_date: "2026-12-22T12:00:00.000Z",
    }).success,
    false,
  );
  equal(bannerInputSchema.safeParse({ ...baseInput, display_order: -1 }).success, false);
  equal(bannerInputSchema.safeParse({ ...baseInput, title: "   " }).success, false);
  equal(
    bannerInputSchema.safeParse({ ...baseInput, image_url: "javascript:alert(1)" }).success,
    false,
  );
  equal(bannerInputSchema.safeParse({ ...baseInput, image_url: "not a url" }).success, false);
});

test("extracts only banner bucket storage paths", () => {
  equal(
    bannerStoragePathFromUrl(
      "https://example.supabase.co/storage/v1/object/public/banners/banner-123.webp",
    ),
    "banner-123.webp",
  );
  equal(bannerStoragePathFromUrl("https://example.com/banner.webp"), null);
  equal(bannerStoragePathFromUrl("not a url"), null);
});

test("round-trips datetime-local values", () => {
  const iso = "2026-12-22T18:30:00.000Z";
  const local = toDateTimeLocalValue(iso);
  equal(local.length, 16);
  equal(fromDateTimeLocalValue(local), iso);
  equal(toDateTimeLocalValue(null), "");
  equal(fromDateTimeLocalValue(""), null);
  ok(!Number.isNaN(Date.parse(local)));
});
