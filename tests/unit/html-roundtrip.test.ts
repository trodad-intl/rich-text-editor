/**
 * HTML -> Plate -> HTML round-trip.
 *
 * This is the test that decides whether the editor is safe to point at existing
 * content data: legacy HTML saved by another editor is deserialized through Plate's
 * own pipeline (the one that also handles a Word paste) and serialized straight
 * back out. Anything the pair loses would be lost from a real document the first
 * time somebody opened and saved it.
 */
import { describe, expect, it } from "vitest";
import { createPlateEditor } from "platejs/react";
import { deserializeHtml, type Value } from "platejs";
import { buildPlugins } from "@/plugins";
import { plateValueToHtml } from "@/lib/html-serializer";

/**
 * The real path: deserialize, put it INTO an editor (which is what mounting and
 * pasting both do, and what runs normalization), then serialize back out.
 */
function roundTrip(html: string, pasteMode: "clean" | "faithful" = "clean") {
  const editor = createPlateEditor({ plugins: buildPlugins(pasteMode) });
  const value = deserializeHtml(editor, { element: html }) as Value;
  editor.tf.setValue(value);
  editor.tf.normalize({ force: true });
  const out = editor.children as Value;
  return { html: plateValueToHtml(out), value: out };
}

describe("legacy HTML", () => {
  it("keeps inline marks", () => {
    const { html } = roundTrip("<p><strong>Bold</strong> and <em>italic</em> and <u>under</u></p>");
    expect(html).toContain("<strong>Bold</strong>");
    expect(html).toContain("<em>italic</em>");
    expect(html).toContain("<u>under</u>");
  });

  it("keeps colour and font-family", () => {
    const { html } = roundTrip(
      `<p><span style="color: #ff0000; font-family: 'Times New Roman', serif;">Positive</span></p>`
    );
    // The browser's CSSOM normalises #ff0000 to rgb(255, 0, 0) while parsing the
    // style attribute. Equivalent, so either form is accepted.
    expect(html).toMatch(/color: (#ff0000|rgb\(255, 0, 0\))/);
    expect(html).toMatch(/font-family: '?Times New Roman/);
  });

  it("never emits a double quote inside a style attribute", () => {
    // The fontFamily quoting bug: an inner " terminates style="..." early.
    const { html } = roundTrip(`<p><span style='font-family: "Times New Roman", serif;'>X</span></p>`);
    const styles = [...html.matchAll(/style="([^"]*)"/g)].map((m) => m[1]);
    expect(styles.length).toBeGreaterThan(0);
    for (const s of styles) expect(s).not.toContain('"');
  });

  it("keeps alignment", () => {
    const { html } = roundTrip(`<p style="text-align: center;">Centred</p>`);
    expect(html).toContain("text-align: center");
  });

  // Half an inch a level, Word's step, so a tab in an indented line lands on
  // Word's stop. In points because the docx parser reads a level back as the
  // bare number over 36: `96px` would reopen a level deeper than it was saved.
  it("keeps every indent level, at half an inch a level", () => {
    for (let level = 1; level <= 8; level++) {
      const saved = `<p style="margin-left: ${level * 36}pt">Indented</p>`;
      expect(roundTrip(saved).html).toBe(saved);
    }
  });

  it("opens a document saved at the old 40px step at the same level", () => {
    for (const level of [1, 2, 3, 4]) {
      const { html } = roundTrip(`<p style="margin-left: ${level * 40}px">Indented</p>`);
      expect(html).toBe(`<p style="margin-left: ${level * 36}pt">Indented</p>`);
    }
  });

  it("keeps headings and blockquotes", () => {
    const { html } = roundTrip("<h2>Findings</h2><blockquote>Note</blockquote>");
    expect(html).toContain("<h2");
    expect(html).toContain("<blockquote");
  });
});

describe("tables — the part the old serializer damaged", () => {
  const table = `<table border="1" style="border-collapse: collapse; width: 100%;">
    <tr><th>Test</th><th>Result</th></tr>
    <tr><td colspan="2" style="border: 1px solid #000; padding: 2px 5px;">Haemoglobin</td></tr>
  </table>`;

  it("survives with rows, cells and colspan", () => {
    const { html } = roundTrip(table);
    expect(html).toContain("<table");
    expect(html).toContain("<tr>");
    expect(html).toMatch(/<t[dh][^>]*>/);
    expect(html).toContain('colspan="2"');
  });

  it("emits black borders, not the washed-out default", () => {
    // An earlier serializer hardcoded `1px solid #ddd`, silently restyling
    // every bordered table on its first re-save.
    //
    // Written per side rather than as one `border:` shorthand, because each
    // edge carries its own width and style — see cellBorderStyles. The colour
    // is whichever spelling of black the source used; a shorthand comes back
    // out of the CSSOM as `rgb(0, 0, 0)`.
    const { html } = roundTrip(table);
    expect(html).toMatch(/border-(top|right|bottom|left): 1px solid (#000|rgb\(0, 0, 0\))/);
    expect(html).not.toContain("#ddd");
  });

  it("writes column widths into a colgroup when the table carries them", () => {
    const value = [
      {
        type: "table",
        colSizes: [120, 380],
        children: [
          {
            type: "tr",
            children: [
              { type: "td", children: [{ text: "a" }] },
              { type: "td", children: [{ text: "b" }] },
            ],
          },
        ],
      },
    ] as unknown as Value;
    const html = plateValueToHtml(value);
    expect(html).toContain("<colgroup>");
    expect(html).toContain("width: 120px");
    expect(html).toContain("width: 380px");
  });
});

describe("lists", () => {
  it("keeps a flat list", () => {
    const { html } = roundTrip("<ul><li>One</li><li>Two</li></ul>");
    expect(html).toContain("<ul");
    expect((html.match(/<li>/g) || []).length).toBe(2);
  });

  it("keeps a NESTED list inside its parent item", () => {
    // The old serializer flattened these away entirely.
    const { html } = roundTrip("<ul><li>Parent<ul><li>Child</li></ul></li></ul>");
    expect(html).toContain("Child");
    const firstUl = html.indexOf("<ul");
    const secondUl = html.indexOf("<ul", firstUl + 1);
    expect(secondUl).toBeGreaterThan(-1);
  });
});

describe("list markers", () => {
  it("writes a list's marker and start number into the HTML", () => {
    const html = plateValueToHtml([
      { type: "ol", listStyleType: "lower-roman", listStart: 3, children: [{ type: "li", children: [{ type: "lic", children: [{ text: "Three" }] }] }] },
      { type: "ul", listStyleType: "square", children: [{ type: "li", children: [{ type: "lic", children: [{ text: "Dot" }] }] }] },
      { type: "ul", children: [{ type: "li", children: [{ type: "lic", children: [{ text: "Plain" }] }] }] },
    ] as Value);
    expect(html).toContain('<ol start="3" style="list-style-type: lower-roman">');
    expect(html).toContain('<ul style="list-style-type: square">');
    expect(html).toContain("<ul><li>Plain</li></ul>");
  });

  it("keeps every marker the toolbar offers across a save and reopen", () => {
    for (const [tag, style] of [
      ["ol", "decimal"], ["ol", "lower-alpha"], ["ol", "upper-alpha"], ["ol", "lower-roman"], ["ol", "upper-roman"],
      ["ul", "circle"], ["ul", "square"],
    ]) {
      const { value, html } = roundTrip(`<${tag} style="list-style-type: ${style}"><li>One</li><li>Two</li></${tag}>`);
      expect((value[0] as any).listStyleType, style).toBe(style);
      expect(html, style).toContain(`list-style-type: ${style}`);
    }
  });

  it("keeps a numbered list's start number", () => {
    const { value, html } = roundTrip('<ol start="4"><li>Four</li></ol>');
    expect((value[0] as any).listStart).toBe(4);
    expect(html).toContain('<ol start="4">');
  });

  it("drops a marker that is not a plain keyword rather than write it", () => {
    const html = plateValueToHtml([
      { type: "ul", listStyleType: '"><script>x</script>', children: [{ type: "li", children: [{ type: "lic", children: [{ text: "x" }] }] }] },
    ] as Value);
    expect(html).toBe("<ul><li>x</li></ul>");
  });
});

describe("hard breaks", () => {
  it("preserves a shift+enter as <br/> rather than collapsing it", () => {
    const html = plateValueToHtml([
      { type: "p", children: [{ text: "Line one\nLine two" }] },
    ] as unknown as Value);
    expect(html).toContain("<br/>");
    expect(html).toContain("Line one");
    expect(html).toContain("Line two");
  });
});

describe("media nodes are degraded, never dropped", () => {
  it("turns a legacy file node into a link instead of deleting it", () => {
    const html = plateValueToHtml([
      { type: "file", url: "https://x/y.pdf", name: "y.pdf", children: [{ text: "" }] },
    ] as unknown as Value);
    expect(html).toContain("y.pdf");
    expect(html).toContain("href=");
  });
});

describe("paste normalisation modes", () => {
  const word = `<p style="margin: 0cm; line-height: 1.15;"><span style="font-size: 11pt;">Word text</span></p>`;

  it("clean mode keeps Word's pt sizes and a CSS line-height as stated", () => {
    const { html } = roundTrip(word, "clean");
    // The size the document states, in the unit it states it in — the control
    // then names an 11pt run 11, which is the number its author set. It used to
    // be converted to whole px, so 11pt became 15px and was named 15. See
    // lib/font-size.ts.
    expect(html).toContain("font-size: 11pt");
    // What clean mode is still FOR: Word's spacing, which the saved HTML
    // cannot carry, is gone.
    expect(html).not.toContain("margin");
    // A BARE ratio is CSS and is meant as CSS — this fixture carries none of
    // Word's markers. It used to be snapped to the nearest of the five gaps the
    // control offered, which an exact line gap cannot survive; and only a
    // PERCENTAGE from a real Word or LibreOffice clipboard is reinterpreted as
    // their multiplier. See lib/word-line-gap.ts.
    expect(html).toContain("line-height: 1.15");
  });

  it("faithful mode keeps them", () => {
    const { html } = roundTrip(word, "faithful");
    expect(html).toContain("11pt");
  });
});
