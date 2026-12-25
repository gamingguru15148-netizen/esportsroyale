import { test } from "node:test";
import { deepEqual, equal, ok } from "node:assert/strict";
import {
  filterActiveSocialLinks,
  platformLabel,
  socialLinkErrorMessage,
  socialLinkInputSchema,
  sortSocialLinks,
  type SocialLink,
} from "./social-links";

function link(overrides: Partial<SocialLink> = {}): SocialLink {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    platform: "whatsapp",
    label: "WhatsApp Channel",
    subtitle: null,
    url: "https://whatsapp.com/channel/abc",
    display_order: 0,
    is_active: true,
    created_at: "2026-12-25T00:00:00.000Z",
    updated_at: "2026-12-25T00:00:00.000Z",
    ...overrides,
  };
}

test("social link input accepts a full link and trims fields", () => {
  const parsed = socialLinkInputSchema.safeParse({
    platform: "instagram",
    label: "  Instagram  ",
    subtitle: "  @skill.arenaa  ",
    url: "  https://instagram.com/skill.arenaa  ",
    display_order: 1,
    is_active: true,
  });
  equal(parsed.success, true);
  if (!parsed.success) return;
  equal(parsed.data.label, "Instagram");
  equal(parsed.data.subtitle, "@skill.arenaa");
  equal(parsed.data.url, "https://instagram.com/skill.arenaa");
});

test("social link input turns a blank subtitle into null", () => {
  const parsed = socialLinkInputSchema.safeParse({
    platform: "youtube",
    label: "YouTube",
    subtitle: "   ",
    url: "https://youtube.com/@skillarenaa",
    display_order: 2,
    is_active: false,
  });
  equal(parsed.success, true);
  if (!parsed.success) return;
  equal(parsed.data.subtitle, null);
  equal(parsed.data.is_active, false);
});

test("social link input rejects missing labels, bad links and unsupported platforms", () => {
  const base = {
    platform: "whatsapp",
    label: "Channel",
    subtitle: "",
    url: "https://example.com/channel",
    display_order: 0,
    is_active: true,
  };
  equal(socialLinkInputSchema.safeParse({ ...base, label: "   " }).success, false);
  equal(socialLinkInputSchema.safeParse({ ...base, url: "instagram.com/x" }).success, false);
  equal(socialLinkInputSchema.safeParse({ ...base, url: "javascript:alert(1)" }).success, false);
  equal(
    socialLinkInputSchema.safeParse({ ...base, url: "https://example.com/has space" }).success,
    false,
  );
  equal(socialLinkInputSchema.safeParse({ ...base, platform: "myspace" }).success, false);
  equal(socialLinkInputSchema.safeParse({ ...base, display_order: -1 }).success, false);
});

test("active social links are filtered and sorted by display order then creation time", () => {
  const second = link({
    id: "b",
    label: "Instagram",
    display_order: 1,
    created_at: "2026-12-25T01:00:00.000Z",
  });
  const tieLater = link({
    id: "c",
    label: "YouTube",
    display_order: 0,
    created_at: "2026-12-25T02:00:00.000Z",
  });
  const tieEarlier = link({
    id: "a",
    label: "WhatsApp",
    display_order: 0,
    created_at: "2026-12-25T00:30:00.000Z",
  });
  const hidden = link({ id: "d", label: "Hidden", display_order: -1, is_active: false });

  const result = filterActiveSocialLinks([second, tieLater, hidden, tieEarlier]);
  deepEqual(
    result.map((item) => item.id),
    ["a", "c", "b"],
  );
  deepEqual(
    sortSocialLinks([second, tieLater]).map((item) => item.id),
    ["c", "b"],
  );
});

test("platform labels and permission errors have friendly text", () => {
  equal(platformLabel("instagram"), "Instagram");
  equal(platformLabel("unknown-platform"), "Other");
  ok(/permission/i.test(socialLinkErrorMessage(new Error("Only admins can manage social links."))));
  ok(/connection/i.test(socialLinkErrorMessage(new Error("fetch failed"))));
});
