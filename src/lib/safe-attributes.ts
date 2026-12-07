import type { Value } from "platejs";

/**
 * A Plate value made safe to write into HTML attributes.
 *
 * The serializer escapes text, but it writes most element properties — a
 * link's `url`, a picture's `src`, colours, widths, padding, borders — into
 * `href="…"`, `src="…"` and `style="…"` as they are. The editor never produces
 * a value that abuses that. A value can arrive from elsewhere, though: a
 * database row, an API request built by hand, `valueToHtml` on a server. And
 * the HTML is meant to be shown raw, on print pages and public pages, so a
 * `url` of `javascript:…` or a colour of `red" onmouseover="…` would run there.
 *
 * So every string outside text is made inert before serializing: an address
 * keeps only a safe scheme, and any other value loses the characters that
 * could close its attribute or add declarations of its own. Nothing the editor
 * writes contains them, so its own documents come out exactly as before.
 */

/** Strings the serializer escapes itself, or that never reach an attribute. */
const TEXT_KEYS = new Set(["text", "alt", "name"]);

/** Strings that become an address: `href`, `src`. */
const URL_KEYS = new Set(["url", "src", "href"]);

/**
 * Schemes that can only navigate or load, never run script. `file:` is how a
 * Word picture the clipboard did not carry is kept (see
 * tests/unit/word-picture-paste.test.ts): it will not load on a web page, but
 * the reference survives a save instead of the picture being lost.
 */
const SAFE_SCHEMES = new Set(["http", "https", "mailto", "tel", "ftp", "file", "blob", "cid"]);

/**
 * An address with a scheme a page can safely follow or load, or `#`.
 *
 * Browsers ignore whitespace and control characters inside a scheme, so
 * `java\tscript:` is still `javascript:` — compared without them. A relative
 * address has no scheme and is kept. `data:` is kept for pictures only: that
 * is how the editor stores a pasted or uploaded image.
 */
export function safeUrl(raw: string): string {
  const compact = raw.replace(/[\u0000- \u007f]/g, "");
  const scheme = compact.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase();
  const allowed = !scheme || SAFE_SCHEMES.has(scheme) || /^data:image\//i.test(compact);
  if (!allowed) return "#";
  return raw.replace(/["<>]/g, (c) => encodeURIComponent(c));
}

/**
 * A value written into a `style="…"`. None legitimately needs `"`, `<`, `>` or
 * `;`. A double quote becomes a single one, which is how a font-family quotes
 * a family name.
 */
export function safeAttributeValue(raw: string): string {
  return raw.replace(/"/g, "'").replace(/[<>;]/g, "");
}

export function toSafeValue(value: Value): Value {
  const walk = (node: unknown, key?: string): unknown => {
    if (typeof node === "string") {
      if (key && TEXT_KEYS.has(key)) return node;
      if (key && URL_KEYS.has(key)) return safeUrl(node);
      return safeAttributeValue(node);
    }
    if (Array.isArray(node)) return node.map((item) => walk(item));
    if (typeof node === "object" && node !== null) {
      return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, walk(v, k)]));
    }
    return node;
  };

  return walk(value) as Value;
}
