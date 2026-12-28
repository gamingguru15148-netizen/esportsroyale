import { test } from "node:test";
import { deepEqual, equal, ok } from "node:assert/strict";
import { liveStreamInputSchema } from "./live-stream";

test("live stream schema requires a valid CTA link when live", () => {
  equal(liveStreamInputSchema.safeParse({ isLive: true, url: "" }).success, false);
  equal(liveStreamInputSchema.safeParse({ isLive: true, url: "youtube.com/live" }).success, false);
  equal(
    liveStreamInputSchema.safeParse({ isLive: true, url: "javascript:alert(1)" }).success,
    false,
  );

  const parsed = liveStreamInputSchema.safeParse({
    isLive: true,
    url: "  https://youtube.com/live/abc  ",
  });
  ok(parsed.success);
  deepEqual(parsed.data, { isLive: true, url: "https://youtube.com/live/abc" });
});

test("live stream schema allows not live without a link and keeps a valid link", () => {
  deepEqual(liveStreamInputSchema.parse({ isLive: false, url: "" }), { isLive: false, url: null });
  deepEqual(liveStreamInputSchema.parse({ isLive: false }), { isLive: false, url: null });
  deepEqual(liveStreamInputSchema.parse({ isLive: false, url: "https://twitch.tv/royale" }), {
    isLive: false,
    url: "https://twitch.tv/royale",
  });
  equal(liveStreamInputSchema.safeParse({ isLive: false, url: "not a link" }).success, false);
});
