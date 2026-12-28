// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/tanstack/vite";
import type { Plugin } from "vite";

function previewServerShim(): Plugin {
  let root = process.cwd();
  return {
    name: "royal-coins-preview-server-shim",
    apply: "build",
    configResolved(config) {
      root = config.root;
    },
    closeBundle() {
      const serverDir = join(root, "dist/server");
      const entry = [join(serverDir, "index.mjs"), join(root, ".output/server/index.mjs")].find(
        existsSync,
      );
      if (!entry) return;
      let vars = {};
      try {
        vars = JSON.parse(readFileSync(join(dirname(entry), "wrangler.json"), "utf8")).vars ?? {};
      } catch {
        vars = {};
      }
      const specifier = relative(serverDir, entry).split(sep).join("/");
      mkdirSync(serverDir, { recursive: true });
      writeFileSync(
        join(serverDir, "server.js"),
        `import server from "${specifier.startsWith(".") ? specifier : `./${specifier}`}";
const env = ${JSON.stringify(vars)};
const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} };
export default {
  fetch(request) {
    Object.defineProperty(request, "ip", { value: undefined, writable: true, configurable: true });
    return server.fetch(request, env, ctx);
  },
};
`,
      );
    },
  };
}

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: { plugins: [mcpPlugin(), previewServerShim()] },
});
