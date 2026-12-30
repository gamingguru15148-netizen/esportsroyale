import { test } from "node:test";
import { deepStrictEqual } from "node:assert/strict";
import { ADMIN_GROUPS } from "./admin-sections";

const EXPECTED_ROUTES = [
  "/admin/banners",
  "/admin/challenges",
  "/admin/codes",
  "/admin/deposits",
  "/admin/leagues",
  "/admin/lucky-draws",
  "/admin/results",
  "/admin/settings",
  "/admin/social-links",
  "/admin/tasks",
  "/admin/tournaments",
  "/admin/users",
  "/admin/withdrawals",
];

test("admin groups include every admin section exactly once", () => {
  const routes = ADMIN_GROUPS.flatMap((group) =>
    group.sections.map((section) => section.to),
  ).sort();
  deepStrictEqual(routes, EXPECTED_ROUTES);
});

test("rewards holds codes, tasks and lucky draws; social links sit in players and system", () => {
  const groupFor = (route: string) =>
    ADMIN_GROUPS.find((group) => group.sections.some((section) => section.to === route))?.id;
  deepStrictEqual(groupFor("/admin/codes"), "rewards");
  deepStrictEqual(groupFor("/admin/tasks"), "rewards");
  deepStrictEqual(groupFor("/admin/lucky-draws"), "rewards");
  deepStrictEqual(groupFor("/admin/deposits"), "wallet");
  deepStrictEqual(groupFor("/admin/withdrawals"), "wallet");
  deepStrictEqual(groupFor("/admin/social-links"), "system");
});

test("pending badges stay on deposits, withdrawals and tasks", () => {
  const badges = Object.fromEntries(
    ADMIN_GROUPS.flatMap((group) => group.sections)
      .filter((section) => section.badge)
      .map((section) => [section.to, section.badge]),
  );
  deepStrictEqual(badges, {
    "/admin/deposits": "deposits",
    "/admin/withdrawals": "withdrawals",
    "/admin/tasks": "tasks",
  });
});
