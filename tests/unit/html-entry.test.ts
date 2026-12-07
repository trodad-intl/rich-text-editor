// @vitest-environment node
//
// `@trodad/rich-text-editor/html` is for servers: a React Server Component or
// an API route renders a stored document with it. So this file runs in plain
// Node — no `document`, no `window` — and checks the output is what the
// editor itself saves.
import { describe, expect, it } from "vitest";
import { EMPTY_VALUE, isPlateValueEmpty, valueToHtml } from "@/html";
import { plateValueToHtml } from "@/lib/html-serializer";

const TABLE_VALUE = [
  {
    type: "table",
    colSizes: [120, 300],
    children: [
      {
        type: "tr",
        children: [
          {
            type: "td",
            background: "#eeeeee",
            borders: {
              top: { size: 1, style: "solid", color: "#000000" },
              bottom: { size: 1, style: "solid", color: "#000000" },
              left: { size: 1, style: "solid", color: "#000000" },
              right: { size: 1, style: "solid", color: "#000000" },
            },
            children: [{ type: "p", align: "center", children: [{ text: "Item", bold: true }] }],
          },
          {
            type: "td",
            borders: {
              top: { size: 0 },
              bottom: { size: 0 },
              left: { size: 0 },
              right: { size: 0 },
            },
            children: [{ type: "p", children: [{ text: "Value" }] }],
          },
        ],
      },
      {
        type: "tr",
        children: [{ type: "td", colSpan: 2, children: [{ type: "p", children: [{ text: "Span" }] }] }],
      },
    ],
  },
];

describe("@trodad/rich-text-editor/html", () => {
  it("runs without a DOM", () => {
    expect(typeof document).toBe("undefined");
    expect(typeof window).toBe("undefined");
  });

  it("gives what the editor saves, for a Plate value and for its JSON string", () => {
    const saved = plateValueToHtml(TABLE_VALUE as any);
    expect(valueToHtml(TABLE_VALUE as any)).toBe(saved);
    expect(valueToHtml(JSON.stringify(TABLE_VALUE))).toBe(saved);
  });

  it("keeps a table's column widths, borders, background and spans", () => {
    const html = valueToHtml(JSON.stringify(TABLE_VALUE));
    expect(html).toContain("<table");
    expect(html).toMatch(/<col[^>]*120px/);
    expect(html).toMatch(/<col[^>]*300px/);
    expect(html).toMatch(/background(-color)?:\s*#eeeeee/);
    expect(html).toMatch(/border[^;"]*:\s*1px solid #000000/);
    expect(html).toContain('colspan="2"');
  });

  it("wraps stray top-level text and links in a paragraph, as the editor does on open", () => {
    const html = valueToHtml(
      JSON.stringify([{ text: "loose " }, { type: "a", url: "https://example.com", children: [{ text: "link" }] }])
    );
    expect(html).toMatch(/^<p[^>]*>loose <a [^>]*href="https:\/\/example.com"[^>]*>link<\/a><\/p>$/);
  });

  it("gives the empty document for empty or unreadable input instead of throwing", () => {
    const empty = plateValueToHtml(EMPTY_VALUE);
    expect(valueToHtml("")).toBe(empty);
    expect(valueToHtml("{not json")).toBe(empty);
    expect(valueToHtml('{"type":"p"}')).toBe(empty);
    expect(valueToHtml("[]")).toBe(empty);
    expect(valueToHtml(null)).toBe(empty);
    expect(valueToHtml(undefined)).toBe(empty);
  });

  it("re-exports isPlateValueEmpty for deciding whether there is anything to show", () => {
    expect(isPlateValueEmpty(EMPTY_VALUE)).toBe(true);
    expect(isPlateValueEmpty(TABLE_VALUE as any)).toBe(false);
  });
});

describe("attribute values are made inert", () => {
  const link = (url: string) =>
    valueToHtml([{ type: "p", children: [{ type: "a", url, children: [{ text: "x" }] }] }] as any);

  it("keeps ordinary addresses", () => {
    expect(link("https://example.com/a?b=1&c=2")).toContain('href="https://example.com/a?b=1&c=2"');
    expect(link("mailto:a@example.com")).toContain('href="mailto:a@example.com"');
    expect(link("/relative/page")).toContain('href="/relative/page"');
    const img = valueToHtml([{ type: "img", url: "data:image/png;base64,iVBORw0KGgo=", children: [{ text: "" }] }] as any);
    expect(img).toContain('src="data:image/png;base64,iVBORw0KGgo="');
  });

  it("drops script addresses, however they are disguised", () => {
    for (const url of ["javascript:alert(1)", " JavaScript:alert(1)", "java\tscript:alert(1)", "vbscript:x", "data:text/html,<b>x</b>"]) {
      const html = link(url);
      expect(html).toContain('href="#"');
      expect(html.toLowerCase()).not.toMatch(/script:|data:text/);
    }
  });

  it("does not let an address or a style value close its attribute", () => {
    const html = valueToHtml([
      {
        type: "p",
        children: [
          { type: "a", url: 'https://x.test/" onmouseover="alert(1)', children: [{ text: "x" }] },
          { text: "y", color: 'red" onmouseover="alert(1)' },
        ],
      },
      { type: "img", url: 'https://x.test/a.png" onerror="alert(1)', children: [{ text: "" }] },
      {
        type: "table",
        children: [
          {
            type: "tr",
            children: [
              {
                type: "td",
                background: 'red"><img src=x onerror=alert(1)>',
                children: [{ type: "p", children: [{ text: "z" }] }],
              },
            ],
          },
        ],
      },
    ] as any);
    expect(html).not.toMatch(/"\s*on[a-z]+=/i);
    expect(html).not.toMatch(/<img src=x/i);
  });

  it("does not let a style value append declarations of its own", () => {
    const html = valueToHtml([{ type: "p", children: [{ text: "x", color: "red; position: fixed; inset: 0" }] }] as any);
    expect(html).not.toContain("position: fixed;");
  });

  it("leaves a document the editor wrote exactly as it was", () => {
    expect(valueToHtml(TABLE_VALUE as any)).toContain("1px solid #000000");
    expect(valueToHtml([{ type: "p", children: [{ text: "Hi", fontFamily: "'Arial Narrow', Arial, sans-serif" }] }] as any)).toContain(
      "font-family: 'Arial Narrow', Arial, sans-serif"
    );
  });
});

describe("addresses the editor keeps on purpose", () => {
  it("keeps a Word picture's file: reference", () => {
    const html = valueToHtml([{ type: "img", url: "file:///C:/Temp/clip_image001.png", children: [{ text: "" }] }] as any);
    expect(html).toContain('src="file:///C:/Temp/clip_image001.png"');
  });
});
