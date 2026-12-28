import { test } from "node:test";
import { deepEqual, equal } from "node:assert/strict";
import {
  AVATAR_MAX_BYTES,
  avatarInitial,
  avatarObjectPath,
  friendlyAvatarError,
  isOwnAvatarPath,
  validateAvatarFile,
} from "./avatar";

test("accepts JPG, PNG and WebP up to 2 MB", () => {
  for (const type of ["image/jpeg", "image/png", "image/webp"]) {
    deepEqual(validateAvatarFile({ type, size: 1024 }), { ok: true, mime: type });
  }
  deepEqual(validateAvatarFile({ type: "image/webp", size: AVATAR_MAX_BYTES }), {
    ok: true,
    mime: "image/webp",
  });
});

test("rejects unsupported, empty and oversized avatar files", () => {
  const gif = validateAvatarFile({ type: "image/gif", size: 1000 });
  equal(gif.ok, false);
  if (!gif.ok) equal(gif.message, "Please choose a JPG, PNG or WebP image.");

  const empty = validateAvatarFile({ type: "image/png", size: 0 });
  equal(empty.ok, false);

  const huge = validateAvatarFile({ type: "image/jpeg", size: AVATAR_MAX_BYTES + 1 });
  equal(huge.ok, false);
  if (!huge.ok) equal(huge.message, "That image is larger than 2 MB. Choose a smaller file.");
});

test("avatar fallback initial uses first letter and defaults to P", () => {
  equal(avatarInitial("royale"), "R");
  equal(avatarInitial("  ace"), "A");
  equal(avatarInitial(""), "P");
  equal(avatarInitial(null), "P");
});

test("avatar paths stay inside the user's own storage folder", () => {
  const path = avatarObjectPath("user-1", 123, "image/webp");
  equal(path, "user-1/avatar-123.webp");
  equal(isOwnAvatarPath(path, "user-1"), true);
  equal(isOwnAvatarPath(path, "user-2"), false);
  equal(isOwnAvatarPath("user-2/avatar-123.webp", "user-1"), false);
  equal(avatarObjectPath("user-1", 123, "image/jpeg"), "user-1/avatar-123.jpg");
});

test("upload errors map to friendly messages", () => {
  equal(
    friendlyAvatarError(new Error("new row violates row-level security policy")),
    "We couldn't verify your account. Log in again and retry the upload.",
  );
  equal(
    friendlyAvatarError(new Error("The object exceeded the maximum allowed size")),
    "That image is larger than 2 MB. Choose a smaller file.",
  );
  equal(
    friendlyAvatarError(new Error("Failed to fetch")),
    "Check your internet connection and try again.",
  );
  equal(
    friendlyAvatarError(new Error("something odd")),
    "Couldn't upload your photo right now. Please try again.",
  );
});
