import { test } from "node:test";
import { equal, ok } from "node:assert/strict";
import {
  depositScreenshotError,
  depositScreenshotPath,
  isValidDepositScreenshotPath,
  MAX_DEPOSIT_SCREENSHOT_BYTES,
} from "./deposit-screenshots";

const USER = "11111111-2222-3333-4444-555555555555";

test("accepts PNG, JPG and WEBP screenshots under 5 MB", () => {
  equal(depositScreenshotError({ type: "image/png", size: 1024 }), null);
  equal(depositScreenshotError({ type: "image/jpeg", size: 1024 }), null);
  equal(depositScreenshotError({ type: "image/webp", size: MAX_DEPOSIT_SCREENSHOT_BYTES }), null);
});

test("rejects non-image files, empty files and files over 5 MB", () => {
  ok(depositScreenshotError({ type: "application/pdf", size: 1024 })?.includes("PNG, JPG or WEBP"));
  ok(depositScreenshotError({ type: "image/png", size: 0 })?.includes("empty"));
  ok(
    depositScreenshotError({ type: "image/png", size: MAX_DEPOSIT_SCREENSHOT_BYTES + 1 })?.includes(
      "5 MB",
    ),
  );
});

test("builds a per-user storage path that validates", () => {
  const path = depositScreenshotPath(USER, { type: "image/png" }, "abc123");
  equal(path, `${USER}/${path.split("/")[1]}`);
  ok(path.endsWith(".png"));
  equal(isValidDepositScreenshotPath(path), true);
  equal(isValidDepositScreenshotPath(path, USER), true);
  equal(isValidDepositScreenshotPath(path, "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"), false);
  equal(isValidDepositScreenshotPath("../other/file.png", USER), false);
  equal(isValidDepositScreenshotPath(`${USER}/file.svg`), false);
});
