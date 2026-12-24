import { test } from "node:test";
import { ok, match } from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { TaskCard } from "./TaskCard";

test("task card starts collapsed as a button with name and reward only", () => {
  const html = renderToStaticMarkup(
    <TaskCard title="#001 - Joy Rummy" reward={5}>
      <p>Step one</p>
      <p>Step two</p>
    </TaskCard>,
  );
  ok(html.includes('type="button"'));
  ok(html.includes('aria-expanded="false"'));
  match(html, /#001 - Joy Rummy/);
  match(html, />5</);
  ok(!html.includes("Step one"));
  ok(!html.includes("Step two"));
});
