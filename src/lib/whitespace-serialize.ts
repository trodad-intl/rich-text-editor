/**
 * Writing whitespace out: the half of lib/whitespace.ts the serializer needs.
 *
 * Kept in its own module so the serializer's module graph stays free of the
 * paste side — `protectWhitespace` needs @platejs/docx, and with it Plate,
 * which the server-safe `@trodad/rich-text-editor/html` entry must not pull
 * into a page that only displays a document. lib/whitespace.ts explains the
 * rules and re-exports everything here.
 */

/** U+00A0 — a space that is not whitespace as far as layout is concerned. */
export const NBSP = "\u00A0";

/** What keeps a run of whitespace intact, in the editor and in the stored HTML. */
export const PRE = "white-space: pre";

/**
 * The text of one leaf as HTML that keeps its spacing.
 *
 * `escaped` must already be HTML-escaped — this only ever adds markup of its
 * own, and the characters it looks at (space, tab, U+00A0) survive escaping
 * untouched, so the two steps cannot interfere.
 *
 * A space is written as `&nbsp;` exactly when HTML would otherwise lose it:
 * when the previous character is a space that was kept as one, or when it sits
 * against the start or the end of the block, where a collapsible space is
 * dropped outright. Every other space stays a space — that is not tidiness, it
 * is the only place a line is allowed to WRAP, and a paragraph of prose whose
 * spaces were all made non-breaking would run off the side of the page.
 *
 * `atBlockStart` / `atBlockEnd` say whether this leaf is the first / last child
 * of its block. A leaf that follows another one starts mid-line, where a space
 * is safe: `<strong>Status</strong> : Pending` must not gain an `&nbsp;`.
 *
 * `afterSpace` says the leaf before this one ended in a space written as a
 * plain space — so this one's first space would be swallowed by it. A run of
 * spaces split across leaves (`Total ` + a bold ` ` + ` Due`) was three plain
 * spaces in a row on the page, and printed as one.
 */
export function serializeWhitespace(
  escaped: string,
  {
    atBlockStart = true,
    atBlockEnd = true,
    afterSpace = false,
  }: { atBlockStart?: boolean; atBlockEnd?: boolean; afterSpace?: boolean } = {}
): string {
  if (!/[ \t\u00A0]/.test(escaped)) return escaped;

  let out = "";
  /** Would a space written here be swallowed by the one before it? */
  let afterKeptSpace = afterSpace;

  for (let i = 0; i < escaped.length; i++) {
    const char = escaped[i];

    if (char === "\t") {
      // The whole run in one span, the way Chrome writes it: a tab's width is
      // the distance to the next tab stop, so two of them inside one preserved
      // run is not the same as two preserved runs of one.
      let end = i;
      while (end < escaped.length && escaped[end] === "\t") end++;
      out += `<span style="${PRE}">${escaped.slice(i, end)}</span>`;
      i = end - 1;
      afterKeptSpace = false;
      continue;
    }

    if (char === NBSP) {
      out += "&nbsp;";
      afterKeptSpace = false;
      continue;
    }

    if (char === " ") {
      const atEdge = (atBlockStart && i === 0) || (atBlockEnd && i === escaped.length - 1);
      if (afterKeptSpace || atEdge) {
        out += "&nbsp;";
        afterKeptSpace = false;
      } else {
        out += " ";
        afterKeptSpace = true;
      }
      continue;
    }

    out += char;
    afterKeptSpace = false;
  }

  return out;
}
