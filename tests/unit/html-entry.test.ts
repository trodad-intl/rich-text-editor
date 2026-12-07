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
