import { test } from "node:test";
import { ok } from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { SocialLinksManager } from "./SocialLinksManager";
import type { SocialLink } from "@/lib/social-links";

const links: SocialLink[] = [
  {
    id: "00000000-0000-0000-0000-000000000001",
    platform: "whatsapp",
    label: "WhatsApp Channel",
    subtitle: "Instant tournament codes & updates",
    url: "https://whatsapp.com/channel/abc",
    display_order: 0,
    is_active: true,
    created_at: "2026-12-25T00:00:00.000Z",
    updated_at: "2026-12-25T00:00:00.000Z",
  },
  {
    id: "00000000-0000-0000-0000-000000000002",
    platform: "instagram",
    label: "Instagram",
    subtitle: "@skill.arenaa",
    url: "https://instagram.com/skill.arenaa",
    display_order: 1,
    is_active: false,
    created_at: "2026-12-25T00:10:00.000Z",
    updated_at: "2026-12-25T00:10:00.000Z",
  },
];

test("social links manager lists links in order with reorder, edit and delete controls", () => {
  const html = renderToStaticMarkup(
    <SocialLinksManager links={links} isReady onDone={() => undefined} />,
  );
  ok(html.includes("WhatsApp Channel"));
  ok(html.includes("Instagram"));
  ok(html.includes("Hidden"));
  ok(html.includes("2 links shown under Connect With Us on profiles."));
  ok(html.indexOf("WhatsApp Channel") < html.indexOf("Instagram"));
  ok(html.includes('aria-label="Move WhatsApp Channel up"'));
  ok(html.includes('aria-label="Move Instagram down"'));
  ok(html.includes('aria-label="Edit Instagram"'));
  ok(html.includes('aria-label="Delete WhatsApp Channel"'));
  ok(html.includes('aria-label="Move WhatsApp Channel up" disabled=""'));
  ok(html.includes('aria-label="Move Instagram down" disabled=""'));
});

test("social links manager shows the setup notice and empty state", () => {
  const notReady = renderToStaticMarkup(
    <SocialLinksManager links={[]} isReady={false} onDone={() => undefined} />,
  );
  ok(notReady.includes("20261225100000_social_links.sql"));

  const empty = renderToStaticMarkup(
    <SocialLinksManager links={[]} isReady onDone={() => undefined} />,
  );
  ok(empty.includes("Connect your players"));
  ok(empty.includes("Add first link"));
});
