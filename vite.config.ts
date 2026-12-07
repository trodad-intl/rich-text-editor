/**
 * Library build: ES modules for apps that have their own bundler.
 *
 * Every dependency stays EXTERNAL — the consuming app resolves React, Plate
 * and friends once, from its own node_modules. The self-contained build for
 * pages without a bundler is vite.standalone.config.ts.
 */
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { resolve } from "node:path";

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
      },
      formats: ["es"],
    },
    rollupOptions: {
      // Anything that is not a relative or absolute path is a package.
      external: (id) => !id.startsWith(".") && !id.startsWith("/") && !id.startsWith("\0"),
      output: {
        chunkFileNames: "chunks/[name]-[hash].js",
        // Everything here renders or drives a live editor, so it is client-only
        // under React Server Components (Next.js App Router). Rollup drops
        // module-level directives from the sources, so it is restated here.
        //
        // Only on the client ENTRIES. The `html` entry must stay callable from
        // a server component, and so must every chunk it imports: a shared
        // chunk marked "use client" would turn the serializer into a client
        // reference there. Chunks need no directive of their own — anything an
        // entry marked "use client" imports is already on the client side.
        banner: (chunk) => (chunk.isEntry && chunk.name !== "html" ? '"use client";' : ""),
      },
      onwarn(warning, warn) {
        if (warning.code === "MODULE_LEVEL_DIRECTIVE") return;
        warn(warning);
      },
    },
  },
});
