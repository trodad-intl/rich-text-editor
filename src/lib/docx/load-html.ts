/**
 * Loading a converted Word document — HTML from a server converter or from
 * Mammoth, not a clipboard — into the editor. Shared by the Word-import button
 * and the headless entry's Mammoth fallback.
 */
import { deserializeHtml, type SlateEditor, type Value } from "platejs";
import { openBreakOnlyLines } from "../break-only-lines";
import { inlineFontFaces } from "../font-face";
import { EMPTY_VALUE } from "../html-serializer";
import { inlineInheritedColor } from "../inherited-color";
import { inlineInheritedFontSize } from "../inherited-font-size";
import { inlineLegacyAlignment } from "../legacy-alignment";
import { protectWhitespace } from "../whitespace";
import { inlineWordBorderBoxes } from "../word-border-box";

/**
 * Mammoth emits borderless tables; most imported tables are bordered grids.
 * A 1px border on every cell puts the grid back.
 */
function borderizeTables(html: string): string {
  const wrap = document.createElement("div");
  wrap.innerHTML = html;
  wrap.querySelectorAll("table").forEach((t) => {
    t.setAttribute("border", "1");
    t.style.borderCollapse = "collapse";
    if (!t.style.width) t.style.width = "100%";
  });
  wrap.querySelectorAll("td, th").forEach((c) => {
    const cell = c as HTMLElement;
    cell.style.border = "1px solid #000";
    if (!cell.style.padding) cell.style.padding = "2px 5px";
  });
  return wrap.innerHTML;
}

/**
 * Converted HTML, ready for Plate's deserializer.
 *
 * The clipboard path gets these from LegacyAlignmentPlugin and friends; an
 * uploaded file never goes through `insertData`, and LibreOffice — which
 * converts the legacy .doc — states alignment the pre-CSS way constantly.
 * ...and `protectWhitespace` for the same reason: the converters write a tab as
 * a run of `&nbsp;`, which Plate's deserializer would collapse.
 * `inlineInheritedFontSize` likewise: LibreOffice states a paragraph's size on
 * the paragraph, which is a size no Plate node can carry.
 * `inlineInheritedColor` for the same reason twice over — LibreOffice states
 * colour on the paragraph AND in the pre-CSS `<font color>` that Plate reads
 * off no attribute at all.
 * `inlineWordBorderBoxes` because LibreOffice states a boxed heading as a
 * border on the paragraph, which no Plate node can carry.
 * `inlineFontFaces` too: LibreOffice states a run's font as `<font face>`,
 * which no Plate deserializer reads, so the document drew in whatever family
 * its `<style>` block gave the paragraph.
 */
export function prepareConvertedHtml(html: string): string {
  return protectWhitespace(
    inlineInheritedColor(
      inlineInheritedFontSize(
        borderizeTables(inlineWordBorderBoxes(inlineFontFaces(inlineLegacyAlignment(html))))
      )
    )
  );
}

/** Converted HTML as the document the import replaces the editor's with. */
export function convertedHtmlToValue(editor: SlateEditor, html: string): Value {
  const value = openBreakOnlyLines(deserializeHtml(editor, { element: prepareConvertedHtml(html) }) as Value);
  return value.length ? value : EMPTY_VALUE;
}
