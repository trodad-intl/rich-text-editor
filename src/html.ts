/**
 * `@trodad/rich-text-editor/html` — the saved document as HTML, safe to call
 * on a server.
 *
 * The main entry is client-only: it is bundled with a "use client" directive,
 * so a React Server Component that imports `valueToHtml` from it receives a
 * client reference and cannot call it, and it pulls in the whole editor. A
 * page that only DISPLAYS a stored document (a public post, a proposal that is
 * printed to PDF) wants the opposite: plain HTML, rendered where the data is,
 * with no editor shipped to the browser.
 *
 * This entry is the serializer alone. It needs no DOM and no React, so it runs
 * in Node, an edge runtime, a worker or the browser, and it produces exactly
 * what the editor saves — wrap the result in `.rte-content` and load
 * `content.css` to draw it with the editor's metrics.
 */
import type { Value } from "platejs";
import { EMPTY_VALUE, plateValueToHtml } from "./lib/html-serializer";

export { EMPTY_VALUE, isPlateValueEmpty } from "./lib/html-serializer";
export type { Value } from "platejs";

/** Inline element types; anything else with children is a block. */
const INLINE_TYPES = new Set(["a"]);

function isBlock(node: unknown): boolean {
  const element = node as { type?: unknown; children?: unknown } | null;
  return (
    Array.isArray(element?.children) &&
    !(typeof element?.type === "string" && INLINE_TYPES.has(element.type))
  );
}

/**
 * Gives stray top-level text and inline nodes a paragraph to live in, the
 * same normalization the editor applies when it opens a value
 * (`toRenderableValue` in lib/document.ts), without needing an editor to ask
 * which types are inline.
 */
function toBlocks(value: unknown[]): Value {
  const out: unknown[] = [];
  let run: unknown[] | null = null;

  for (const node of value) {
    if (isBlock(node)) {
      run = null;
      out.push(node);
      continue;
    }
    if (run) {
      run.push(node);
      continue;
    }
    run = [node];
    out.push({ type: "p", children: run });
  }

  return (out.length ? out : EMPTY_VALUE) as Value;
}

/**
 * A Plate value, or its JSON string as it comes out of a database, to the
 * HTML the editor would save. Empty input or JSON that does not parse to a
 * document gives the empty document's HTML instead of throwing.
 */
export function valueToHtml(value: Value | string | null | undefined): string {
  if (typeof value !== "string") {
    return plateValueToHtml(Array.isArray(value) && value.length > 0 ? value : EMPTY_VALUE);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return plateValueToHtml(EMPTY_VALUE);
  }

  return plateValueToHtml(Array.isArray(parsed) && parsed.length > 0 ? toBlocks(parsed) : EMPTY_VALUE);
}
