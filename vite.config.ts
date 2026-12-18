/**
 * Library build: ES modules for apps that have their own bundler.
 *
 * Every dependency stays EXTERNAL — the consuming app resolves React, Plate
 * and friends once, from its own node_modules. The self-contained build for
 * pages without a bundler is vite.standalone.config.ts.
 */
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { isAbsolute, resolve } from "node:path";

/** The entries that render or drive a live editor. */
const CLIENT_ENTRIES = new Set(["index", "mount", "element"]);

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "dist",
    emptyOutDir: false,
    sourcemap: true,
    minify: false,
    lib: {
      entry: {
        index: resolve(__dirname, "src/index.ts"),
        mount: resolve(__dirname, "src/mount.tsx"),
        element: resolve(__dirname, "src/element-define.ts"),
        // Server-safe: the serializer alone, no React, no DOM. See src/html.ts.
        html: resolve(__dirname, "src/html.ts"),
        // fitTablesToPage alone, without the editor. See src/print.ts.
        print: resolve(__dirname, "src/print.ts"),
        // The conversions with no browser and no React. See src/headless.ts.
        headless: resolve(__dirname, "src/headless.ts"),
      },
      formats: ["es"],
    },
    rollupOptions: {
      // Anything that is not a relative or absolute path is a package.
      // (`isAbsolute` as well as "/" so a Windows path such as C:\… counts too.)
      external: (id) => !id.startsWith(".") && !id.startsWith("/") && !isAbsolute(id) && !id.startsWith("\0"),
      output: {
        chunkFileNames: "chunks/[name]-[hash].js",
        // Everything here renders or drives a live editor, so it is client-only
        // under React Server Components (Next.js App Router). Rollup drops
        // module-level directives from the sources, so it is restated here.
        //
        // Only on the entries that render the editor. The `html` entry must
        // stay callable from a server component, and so must every chunk it
        // imports: a shared chunk marked "use client" would turn the
        // serializer into a client reference there. `print` is plain DOM code
        // with nothing to mark, and `headless` renders nothing at all. Chunks need no directive of their own —
        // anything an entry marked "use client" imports is already on the
        // client side.
        banner: (chunk) => (chunk.isEntry && CLIENT_ENTRIES.has(chunk.name) ? '"use client";' : ""),
      },
      onwarn(warning, warn) {
        if (warning.code === "MODULE_LEVEL_DIRECTIVE") return;
        warn(warning);
      },
    },
  },
});
