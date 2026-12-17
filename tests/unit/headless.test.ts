/**
 * The headless entry gives exactly what the editor gives.
 *
 * The browser path runs here under jsdom, the way the rest of the unit suite
 * runs the editor: `htmlToValue` from the main entry, and for a .docx the Word
 * import's own steps — the reader's clipboard pasted into a React editor built
 * from `buildPlugins`. The headless path runs the same input through
 * `@trodad/rich-text-editor/headless` with a linkedom DOM handed in, which is
 * put on the global names only while it converts. The two values must be equal.
 *
 * tests/unit/headless-bundle.test.ts runs the bundled entry with no DOM at all.
 */
import fs from "node:fs";
import path from "node:path";
import { parseHTML } from "linkedom";
import mammoth from "mammoth";
import { createSlateEditor, type Value } from "platejs";
import { createPlateEditor } from "platejs/react";
import { afterEach, describe, expect, it } from "vitest";
import { BASE_KITS } from "@/components/base-kits";
import { htmlToValue as browserHtmlToValue } from "@/convert";
import { loadDocxClipboard } from "@/lib/docx/load-docx";
import { convertedHtmlToValue } from "@/lib/docx/load-html";
import { readDocxAsClipboard } from "@/lib/docx/open-docx";
import { withDOM } from "@/lib/dom-env";
import { assemblePlugins } from "@/plugin-set";
import { buildPlugins } from "@/plugins";
import { docxToValue, htmlToValue, setDOM, type DOMLike } from "@/headless";
import { HTML_SAMPLES, SAMPLE_DOCX } from "./support/headless-samples";
import { buildDocx } from "./support/docx";

const FIXTURES = path.resolve(__dirname, "../fixtures/libreoffice");

const linkedom = () => parseHTML("<!DOCTYPE html><html><head></head><body></body></html>") as unknown as DOMLike;

/** The Word-import button's .docx path, on the editor itself. */
async function browserDocxToValue(bytes: ArrayBuffer | Uint8Array): Promise<Value> {
  const editor = createPlateEditor({ plugins: buildPlugins("clean") });
  loadDocxClipboard(editor, await readDocxAsClipboard(bytes));
  return editor.children as Value;
}

afterEach(() => setDOM(null));

describe("headless htmlToValue matches the editor", () => {
  it.each(Object.entries(HTML_SAMPLES))("%s", (_name, html) => {
    const expected = browserHtmlToValue(html);
    expect(htmlToValue(html, { dom: linkedom() })).toEqual(expected);
  });

  it("an empty document", () => {
    expect(htmlToValue("", { dom: linkedom() })).toEqual(browserHtmlToValue(""));
  });

  it("uses the DOM given to setDOM", () => {
    setDOM(linkedom());
    expect(htmlToValue(HTML_SAMPLES.formatting)).toEqual(browserHtmlToValue(HTML_SAMPLES.formatting));
  });

  it("puts the global DOM back after converting", () => {
    const before = globalThis.document;
    htmlToValue(HTML_SAMPLES.formatting, { dom: linkedom() });
    expect(globalThis.document).toBe(before);
  });
});

describe("headless docxToValue matches the editor's Word import", () => {
  it("formatting, alignment, font size and colour, a table, both kinds of list and a picture", async () => {
    const bytes = await buildDocx(SAMPLE_DOCX);
    const expected = await browserDocxToValue(bytes);
    const actual = await docxToValue(new Uint8Array(bytes), { dom: linkedom() });
    expect(actual).toEqual(expected);

    // And the sample really does carry what it is meant to test.
    const json = JSON.stringify(actual);
    for (const fragment of [
      '"bold":true',
      '"italic":true',
      '"underline":true',
      '"align":"center"',
      '"color":"rgb(192, 0, 0)"',
      '"fontSize":"16pt"',
      '"type":"table"',
      '"type":"ul"',
      '"type":"ol"',
      '"type":"img"',
      "data:image/png;base64,",
    ]) {
      expect(json).toContain(fragment);
    }
  });

  it.each(["report", "tables"])("the LibreOffice fixture %s.docx", async (name) => {
    const bytes = fs.readFileSync(path.join(FIXTURES, `${name}.docx`));
    expect(await docxToValue(new Uint8Array(bytes), { dom: linkedom() })).toEqual(await browserDocxToValue(bytes));
  });

  it("concurrent conversions do not share a DOM", async () => {
    const bytes = new Uint8Array(await buildDocx(SAMPLE_DOCX));
    const [a, b] = await Promise.all([
      docxToValue(bytes, { dom: linkedom() }),
      docxToValue(bytes, { dom: linkedom() }),
    ]);
    expect(a).toEqual(b);
  });

  it("loads Mammoth's HTML the way the Word-import button does", async () => {
    // The fallback's second half, on a file Mammoth can read: what the button
    // does with converted HTML, on the editor and on the headless editor.
    const bytes = Buffer.from(new Uint8Array(await buildDocx(SAMPLE_DOCX)));
    const { value: html } = await mammoth.convertToHtml(
      { buffer: bytes },
      { styleMap: ["b => strong", "i => em", "u => u"] }
    );
    const editor = createPlateEditor({ plugins: buildPlugins("clean") });
    const expected = convertedHtmlToValue(editor, html);
    const headless = withDOM(linkedom(), () =>
      convertedHtmlToValue(createSlateEditor({ plugins: assemblePlugins(BASE_KITS, "clean") as never[] }), html)
    );
    expect(headless).toEqual(expected);
  });

  it("falls back to Mammoth when the reader cannot read the file, as the editor does", async () => {
    // A package with no main document part: the reader rejects it, Mammoth
    // does not get far either, and the conversion rejects.
    const errors: unknown[] = [];
    await expect(
      docxToValue(new Uint8Array([1, 2, 3, 4]), { dom: linkedom(), onFallback: (e) => errors.push(e) })
    ).rejects.toBeTruthy();
    expect(errors).toHaveLength(1);
  });
});
