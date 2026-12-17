/**
 * `@trodad/rich-text-editor/headless` — the editor's document conversions with
 * no browser, no React and no mounted editor.
 *
 *   htmlToValue(html)    HTML → Plate value, as the editor opens it (the same
 *                        pipeline as the main entry's `htmlToValue`).
 *   docxToValue(bytes)   .docx → Plate value, as the editor's Word import
 *                        loads it: the file read as an office clipboard and
 *                        pasted through `insertData`, with Mammoth as the
 *                        fallback when that reader fails.
 *
 * The conversions run on a headless Slate editor built from the SAME plugin
 * list as the editor (src/plugin-set.ts), with the React-free kits of
 * components/base-kits.ts in place of the editor's: the same plugins and
 * settings, minus components, shortcuts and UI.
 *
 * Parsing HTML needs a DOM. In a browser the page's is used; anywhere else pass
 * one — linkedom's `parseHTML("")`, a happy-dom or jsdom window — as `{ dom }`,
 * or once with `setDOM`. It is put on the global DOM names only while a
 * conversion runs (see lib/dom-env.ts).
 *
 * This module touches no global at import time and imports nothing from
 * React or Node, so it bundles into a single file for an embedded engine:
 *
 *   esbuild entry.js --bundle --platform=neutral --format=esm --target=es2020 \
 *     --main-fields=browser,module,main --conditions=browser \
 *     --define:process.env.NODE_ENV='"production"' --outfile=out.js
 *
 * See the README ("Converting without a browser") for what the host engine
 * has to provide.
 */
import { createEditor, createSlateEditor, type SlateEditor, type Value } from "platejs";
import { BASE_KITS } from "./components/base-kits";
import { deserializeDocument } from "./lib/document";
import { loadDocxClipboard } from "./lib/docx/load-docx";
import { convertedHtmlToValue } from "./lib/docx/load-html";
import { readDocxPackage } from "./lib/docx/read-docx";
import { unzipDocx } from "./lib/docx/unzip";
import { setDOM, withDOM, withDOMAsync, type DOMLike } from "./lib/dom-env";
import { assemblePlugins, type PasteMode } from "./plugin-set";

export { setDOM, type DOMLike };
export type { PasteMode } from "./plugin-set";
export type { Value } from "platejs";

export interface HeadlessOptions {
  /**
   * The DOM implementation to parse with. Defaults to the one given to
   * `setDOM`, then to the global DOM.
   */
  dom?: DOMLike;
}

export interface DocxToValueOptions extends HeadlessOptions {
  /** How the paste treats the document. Default "clean", the editor's default. */
  pasteMode?: PasteMode;
  /**
   * Called when the .docx reader fails and the document is converted with
   * Mammoth instead, which keeps its structure but drops colours, sizes and
   * alignment — the editor says the same with "formatting reduced".
   */
  onFallback?: (error: unknown) => void;
}

let editors = 0;

/**
 * A headless editor with the editor's plugin list.
 *
 * Plate generates an editor's id and key, and the node ids it stamps on the
 * initial value, with `crypto.getRandomValues`, which an embedded engine may
 * not have. So the id and key are counted instead, and node ids are off: the
 * editor stamps them only on the value it starts with, which a conversion
 * replaces, so no id reaches the converted value either way.
 */
function headlessEditor(pasteMode: PasteMode): SlateEditor {
  const id = `headless-${++editors}`;
  const editor = createEditor();
  (editor as unknown as { meta: { key?: string } }).meta.key = id;
  return createSlateEditor({ editor, id, nodeId: false, plugins: assemblePlugins(BASE_KITS, pasteMode) as never[] });
}

let converter: SlateEditor | null = null;

/**
 * HTML → Plate value, as the editor would open it: the same passes and the
 * same deserializer as the main entry's `htmlToValue`, in "faithful" mode as
 * there.
 */
export function htmlToValue(html: string, options: HeadlessOptions = {}): Value {
  return withDOM(options.dom, () => {
    // Deserializing reads the plugins and never changes the editor, so one
    // serves every call.
    converter ??= headlessEditor("faithful");
    return deserializeDocument(converter, html);
  });
}

/**
 * .docx → Plate value, as the editor's Word import loads it.
 *
 * The file is read as the clipboard an office suite puts on a copy of the
 * document (lib/docx/read-docx.ts) and pasted into an emptied headless editor
 * through `insertData`, exactly as the Word-import button does. Only if that
 * reader fails is the file converted with Mammoth, as in the editor when no
 * server converter is configured. Rejects when both fail.
 *
 * Legacy binary .doc files are not supported: the editor sends those to a
 * server converter.
 */
export function docxToValue(bytes: Uint8Array | ArrayBuffer, options: DocxToValueOptions = {}): Promise<Value> {
  const { dom, pasteMode = "clean", onFallback } = options;
  return withDOMAsync(dom, async () => {
    const editor = headlessEditor(pasteMode);

    let clipboard;
    try {
      clipboard = await readDocxPackage(unzipDocx(bytes));
    } catch (error) {
      onFallback?.(error);
      const html = await convertWithMammoth(bytes);
      if (!html || !html.trim()) throw new Error("The file appears to be empty.");
      return convertedHtmlToValue(editor, html);
    }

    loadDocxClipboard(editor, clipboard);
    return editor.children as Value;
  });
}

/**
 * Mammoth, the editor's fallback. Its browser build, because the Node one
 * reads files with `fs`; loaded only when it is needed.
 */
async function convertWithMammoth(bytes: Uint8Array | ArrayBuffer): Promise<string> {
  const imported = await import("mammoth/mammoth.browser.js");
  const mammoth = imported.default ?? imported;
  const view = ArrayBuffer.isView(bytes)
    ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    : new Uint8Array(bytes);
  const arrayBuffer = view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength);
  const result = await mammoth.convertToHtml({ arrayBuffer }, { styleMap: ["b => strong", "i => em", "u => u"] });
  return result.value || "";
}
