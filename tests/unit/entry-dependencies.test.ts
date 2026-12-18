// @vitest-environment node
//
// `@trodad/rich-text-editor/html` and `/print` exist so a page that only shows
// or prints a stored document does not take on the editor. They stay that way
// only while nothing they import reaches a package: one import of Plate (it
// came in once through lib/whitespace.ts, for the paste side) put the whole of
// it into every page using the serializer. This walks their imports, the way
// the bundler will, and fails on any package that is not type-only.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../../src");

/** `import … from "x"` and `export … from "x"`, skipping `import type` / `export type`. */
const RUNTIME_IMPORT = /^\s*(?:import|export)\s+(?!type\b)[^;]*?\sfrom\s+["']([^"']+)["']/gm;

function packagesReachedFrom(entry: string): Map<string, string> {
  const seen = new Set<string>();
  const packages = new Map<string, string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = fs.readFileSync(file, "utf8");
    for (const [, spec] of source.matchAll(RUNTIME_IMPORT)) {
      if (!spec.startsWith(".")) {
        packages.set(spec, path.relative(SRC, file));
        continue;
      }
      const base = path.resolve(path.dirname(file), spec);
      const resolved = [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find((f) => fs.existsSync(f));
      if (!resolved) throw new Error(`cannot resolve ${spec} from ${file}`);
      visit(resolved);
    }
  };
  visit(path.join(SRC, entry));
  return packages;
}

describe("light entries import no packages", () => {
  it.each(["html.ts", "print.ts"])("%s", (entry) => {
    expect(Object.fromEntries(packagesReachedFrom(entry))).toEqual({});
  });

  it("the headless entry reaches no React", () => {
    const reached = [...packagesReachedFrom("headless.ts").keys()];
    expect(reached.length).toBeGreaterThan(0);
    expect(
      reached.filter((spec) => /(^|\/)react(-dom)?($|\/)|^@radix-ui\/|^lucide-react$|^sonner$|^use-file-picker$|^react-dnd/.test(spec))
    ).toEqual([]);
  });

  it("the walk does see packages where there are some", () => {
    expect(packagesReachedFrom("lib/whitespace.ts").has("@platejs/docx")).toBe(true);
  });
});
