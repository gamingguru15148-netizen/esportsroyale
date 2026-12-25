import { test } from "node:test";
import { ok } from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { ConnectWithUsList } from "./ConnectWithUsSheet";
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
    is_active: true,
    created_at: "2026-12-25T00:10:00.000Z",
    updated_at: "2026-12-25T00:10:00.000Z",
  },
];

test("connect with us list renders each link as a safe external anchor", () => {
  const html = renderToStaticMarkup(<ConnectWithUsList links={links} />);
  ok(html.includes("WhatsApp Channel"));
  ok(html.includes("Instant tournament codes &amp; updates"));
  ok(html.includes("Instagram"));
  ok(html.includes("@skill.arenaa"));
  ok(html.includes('href="https://whatsapp.com/channel/abc"'));
  ok(html.includes('href="https://instagram.com/skill.arenaa"'));
  ok(html.includes('target="_blank"'));
  ok(html.includes('rel="noopener noreferrer"'));
});

test("connect with us list shows loading, error and empty states", () => {
  const loading = renderToStaticMarkup(<ConnectWithUsList links={[]} isLoading />);
  ok(loading.includes('aria-busy="true"'));
  ok(loading.includes("Loading social links"));

  const error = renderToStaticMarkup(
    <ConnectWithUsList links={[]} isError onRetry={() => undefined} />,
  );
  ok(error.includes("Couldn&#x27;t load our links right now."));
  ok(error.includes("Try again"));

  const empty = renderToStaticMarkup(<ConnectWithUsList links={[]} />);
  ok(empty.includes("No links added yet"));
});
