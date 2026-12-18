// @vitest-environment node
//
// `@trodad/rich-text-editor/headless` has to bundle into ONE file that runs in
// an embedded JavaScript engine: no React, no Node built-ins, nothing touched
// on a missing `window` or `document` while it loads. This bundles it the way
// such a host would (esbuild, platform "neutral", ES2020), checks what went
// in, then runs the bundle twice — in Node with no DOM globals, and in QuickJS
// compiled to WebAssembly — and expects the same values as the source entry.
// tests/unit/headless.test.ts shows the source entry gives what the editor gives.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build, type BuildOptions, type Metafile } from "esbuild";
import { parseHTML } from "linkedom";
import { getQuickJS } from "quickjs-emscripten";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { docxToValue, htmlToValue, type DOMLike } from "@/headless";
import { buildDocx } from "./support/docx";
import { HTML_SAMPLES, SAMPLE_DOCX } from "./support/headless-samples";

const ROOT = path.resolve(__dirname, "../..");
const FIXTURES = path.join(ROOT, "tests/fixtures/libreoffice");

/** The bundle settings documented in the README for an embedded engine. */
const BUNDLE: BuildOptions = {
  bundle: true,
  platform: "neutral",
  format: "esm",
  target: "es2020",
  mainFields: ["browser", "module", "main"],
  conditions: ["browser"],
  define: { "process.env.NODE_ENV": '"production"' },
  write: false,
  metafile: true,
  logLevel: "silent",
};

/** QuickJS has no `atob`; the host provides one before the bundle runs. */
const ATOB = `globalThis.atob = function (input) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const s = String(input).replace(/[^A-Za-z0-9+/]/g, "");
  let out = "", buffer = 0, bits = 0;
  for (let i = 0; i < s.length; i++) {
    buffer = (buffer << 6) | chars.indexOf(s[i]);
    bits += 6;
    if (bits >= 8) { bits -= 8; out += String.fromCharCode((buffer >> bits) & 255); }
  }
  return out;
};`;

const NODE_BUILTINS = [
  "assert", "buffer", "child_process", "crypto", "events", "fs", "http", "https", "module", "net", "os",
  "path", "perf_hooks", "process", "stream", "tls", "url", "util", "vm", "worker_threads", "zlib",
];

const linkedom = () => parseHTML("<!DOCTYPE html><html><head></head><body></body></html>") as unknown as DOMLike;

async function bundle(entry: string): Promise<{ code: string; metafile: Metafile }> {
  const result = await build({ ...BUNDLE, entryPoints: [entry], absWorkingDir: ROOT });
  return { code: result.outputFiles![0].text, metafile: result.metafile! };
}

const docxSamples = async () => ({
  sample: new Uint8Array(await buildDocx(SAMPLE_DOCX)),
  report: new Uint8Array(fs.readFileSync(path.join(FIXTURES, "report.docx"))),
  tables: new Uint8Array(fs.readFileSync(path.join(FIXTURES, "tables.docx"))),
});

describe("the headless entry, bundled for an embedded engine", () => {
  let code: string;
  let metafile: Metafile;
  let dir: string;

  beforeAll(async () => {
    ({ code, metafile } = await bundle("src/headless.ts"));
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "rte-headless-"));
  }, 60_000);

  afterAll(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  it("is one file with nothing left to import", () => {
    const [output] = Object.values(metafile.outputs);
    expect(output.imports).toEqual([]);
    expect(code).not.toMatch(/^\s*import\s/m);
    expect(code).not.toMatch(/\bfrom\s*["']node:/);
  });

  it("pulls in no React and no Node built-in", () => {
    const inputs = Object.keys(metafile.inputs);
    expect(inputs.filter((input) => /node_modules\/(react|react-dom)\//.test(input))).toEqual([]);
    expect(inputs.filter((input) => /\/dist\/react\//.test(input))).toEqual([]);
    expect(inputs.filter((input) => /node_modules\/jszip\//.test(input))).toEqual([]);
    for (const name of NODE_BUILTINS) {
      // lodash looks for `util` behind a `module.require` check that is false in
      // a bundle; anything else asking for a built-in is a real dependency.
      const calls = code.match(new RegExp(`(?<![.\\w])require\\(\\s*["'](node:)?${name}["']\\s*\\)`, "g")) ?? [];
      expect(calls, name).toEqual([]);
    }
  });

  it("loads with no DOM globals and installs none", async () => {
    const scope = globalThis as Record<string, unknown>;
    expect(scope.window).toBeUndefined();
    expect(scope.document).toBeUndefined();
    expect(scope.DOMParser).toBeUndefined();

    const file = path.join(dir, "headless.mjs");
    fs.writeFileSync(file, code);
    const bundled = await import(pathToFileURL(file).href);

    expect(scope.window).toBeUndefined();
    expect(scope.document).toBeUndefined();
    expect(scope.DOMParser).toBeUndefined();

    for (const html of Object.values(HTML_SAMPLES)) {
      expect(bundled.htmlToValue(html, { dom: linkedom() })).toEqual(htmlToValue(html, { dom: linkedom() }));
    }
    for (const bytes of Object.values(await docxSamples())) {
      expect(await bundled.docxToValue(bytes, { dom: linkedom() })).toEqual(await docxToValue(bytes, { dom: linkedom() }));
    }
    // And still none once it has converted.
    expect(scope.document).toBeUndefined();
  }, 60_000);

  it("refuses to convert when it has no DOM at all", () => {
    expect(() => htmlToValue("<p>x</p>")).toThrow(/No DOM available/);
  });

  it("runs in QuickJS with linkedom bundled beside it", async () => {
    const { code: program } = await bundle("tests/unit/support/quickjs-entry.ts");

    const QuickJS = await getQuickJS();
    const runtime = QuickJS.newRuntime();
    runtime.setMaxStackSize(0);
    // The runtime is not disposed: QuickJS asserts on objects still alive at
    // that point (the module's own state), which would abort the test run.
    // Its memory goes with the test process.
    const vm = runtime.newContext();

    for (const [name, source, type] of [
      ["atob.js", ATOB, "global"],
      ["bundle.js", program, "module"],
    ] as const) {
      vm.unwrapResult(vm.evalCode(source, name, { type })).dispose();
      runtime.executePendingJobs();
    }

    const call = (fn: string, arg: string) => {
      const handle = vm.getProp(vm.global, fn);
      const input = vm.newString(arg);
      const result = vm.callFunction(handle, vm.undefined, input);
      handle.dispose();
      input.dispose();
      return vm.unwrapResult(result);
    };

    for (const html of Object.values(HTML_SAMPLES)) {
      const out = call("convertHtml", html);
      expect(JSON.parse(vm.getString(out))).toEqual(htmlToValue(html, { dom: linkedom() }));
      out.dispose();
    }

    for (const bytes of Object.values(await docxSamples())) {
      const promise = call("convertDocx", Buffer.from(bytes).toString("base64"));
      const settled = vm.resolvePromise(promise);
      promise.dispose();
      // No timers in the engine: only its job queue is pumped.
      runtime.executePendingJobs();
      const out = vm.unwrapResult(await settled);
      expect(JSON.parse(vm.getString(out))).toEqual(await docxToValue(bytes, { dom: linkedom() }));
      out.dispose();
    }
  }, 120_000);
});
