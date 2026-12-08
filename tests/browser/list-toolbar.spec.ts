/**
 * The bulleted and numbered list buttons, and their marker dropdowns.
 *
 * The editor's lists are classic `ul`/`ol` > `li` > `lic` trees, with the marker
 * on the list element as `listStyleType`. The buttons used to call the INDENT
 * list's toggle (`@platejs/list`), whose plugin the editor does not register:
 * a selected paragraph came back indented, with no marker -- a Tab, not a list.
 */
import { expect, test, type Page } from "@playwright/test";
import { EDITOR, openEditor } from "./support/harness";

type Node = { type?: string; text?: string; children?: Node[]; [key: string]: unknown };

const value = (page: Page) =>
  page.evaluate((sel) => (window as any).TrodadRichTextEditor.getValue(sel) as Node[], EDITOR);

/** Every node of the document, depth first. */
const walk = (nodes: Node[]): Node[] => nodes.flatMap((n) => [n, ...walk(n.children ?? [])]);

const lists = async (page: Page) =>
  walk(await value(page))
    .filter((n) => n.type === "ul" || n.type === "ol")
    .map((n) => ({
      type: n.type,
      style: n.listStyleType ?? null,
      items: walk(n.children ?? []).filter((c) => c.type === "li").length,
    }));

/** The marker the browser actually draws for the list holding `text`. */
const drawnMarker = (page: Page, text: string) =>
  page.evaluate((t) => {
    const li = [...document.querySelectorAll("[data-slate-editor] li")].find((el) => el.textContent?.includes(t));
    const list = li?.closest("ul, ol");
    return list ? getComputedStyle(list).listStyleType : null;
  }, text);

/** Select the whole of every paragraph from the one holding `from` to the one holding `to`. */
async function selectText(page: Page, from: string, to = from) {
  await page.evaluate(
    ([a, b]) => {
      const strings = [...document.querySelectorAll("[data-slate-editor] [data-slate-string]")];
      const start = strings.find((el) => el.textContent?.includes(a))!.firstChild!;
      const end = strings.find((el) => el.textContent?.includes(b))!.firstChild!;
      const range = document.createRange();
      range.setStart(start, 0);
      range.setEnd(end, end.textContent!.length);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
    },
    [from, to]
  );
  await page.waitForTimeout(150);
}

const button = (page: Page, icon: "list" | "list-ordered") =>
  page.locator(`[data-slate-editor]`).locator("xpath=ancestor::*[contains(@class,'rte-scope')][1]").locator(`button:has(svg.lucide-${icon})`).first();

async function pickMarker(page: Page, icon: "list" | "list-ordered", label: string) {
  await button(page, icon).locator('[role="button"]').click();
  await page.getByRole("menuitem", { name: label }).click();
  await page.waitForTimeout(200);
}

async function clickMain(page: Page, icon: "list" | "list-ordered") {
  await button(page, icon).locator("span").first().click();
  await page.waitForTimeout(200);
}

const DOC = "<p>Alpha line</p><p>Beta line</p><p>Gamma line</p>";

test.describe("numbered list dropdown", () => {
  for (const [label, style] of [
    ["Decimal (1, 2, 3)", "decimal"],
    ["Lower Alpha (a, b, c)", "lower-alpha"],
    ["Upper Alpha (A, B, C)", "upper-alpha"],
    ["Lower Roman (i, ii, iii)", "lower-roman"],
    ["Upper Roman (I, II, III)", "upper-roman"],
  ] as const) {
    test(`${label} turns the selected paragraphs into that list`, async ({ page }) => {
      await openEditor(page, DOC);
      await selectText(page, "Alpha", "Gamma");
      await pickMarker(page, "list-ordered", label);

      expect(await lists(page)).toEqual([{ type: "ol", style, items: 3 }]);
      expect(await drawnMarker(page, "Beta")).toBe(style);
    });
  }
});

test.describe("bulleted list dropdown", () => {
  for (const [label, style, drawn] of [
    ["Default", null, "disc"],
    ["Circle", "circle", "circle"],
    ["Square", "square", "square"],
  ] as const) {
    test(`${label} turns the selected paragraphs into that list`, async ({ page }) => {
      await openEditor(page, DOC);
      await selectText(page, "Alpha", "Gamma");
      await pickMarker(page, "list", label);

      expect(await lists(page)).toEqual([{ type: "ul", style, items: 3 }]);
      expect(await drawnMarker(page, "Beta")).toBe(drawn);
    });
  }
});

test.describe("list buttons", () => {
  test("never leave an indented paragraph behind (the old Tab-like bug)", async ({ page }) => {
    await openEditor(page, DOC);
    await selectText(page, "Alpha", "Gamma");
    await pickMarker(page, "list-ordered", "Lower Roman (i, ii, iii)");
    const stray = walk(await value(page)).filter((n) => n.type === "p" && ("indent" in n || "listStyleType" in n));
    expect(stray).toEqual([]);
  });

  test("only the selected paragraphs become a list", async ({ page }) => {
    await openEditor(page, DOC);
    await selectText(page, "Beta");
    await pickMarker(page, "list", "Square");
    expect(await lists(page)).toEqual([{ type: "ul", style: "square", items: 1 }]);
    const top = (await value(page)).map((n) => n.type);
    expect(top).toEqual(["p", "ul", "p"]);
  });

  test("a marker picked on an existing list restyles it instead of removing it", async ({ page }) => {
    await openEditor(page, DOC);
    await selectText(page, "Alpha", "Gamma");
    await pickMarker(page, "list-ordered", "Decimal (1, 2, 3)");
    await selectText(page, "Beta");
    await pickMarker(page, "list-ordered", "Upper Alpha (A, B, C)");
    expect(await lists(page)).toEqual([{ type: "ol", style: "upper-alpha", items: 3 }]);

    await pickMarker(page, "list-ordered", "Upper Alpha (A, B, C)");
    expect(await lists(page)).toEqual([{ type: "ol", style: "upper-alpha", items: 3 }]);
  });

  test("a bullet marker turns a numbered list into a bulleted one", async ({ page }) => {
    await openEditor(page, DOC);
    await selectText(page, "Alpha", "Gamma");
    await pickMarker(page, "list-ordered", "Lower Alpha (a, b, c)");
    await selectText(page, "Alpha", "Gamma");
    await pickMarker(page, "list", "Circle");
    expect(await lists(page)).toEqual([{ type: "ul", style: "circle", items: 3 }]);
  });

  test("Default takes a chosen bullet off again", async ({ page }) => {
    await openEditor(page, DOC);
    await selectText(page, "Alpha", "Gamma");
    await pickMarker(page, "list", "Square");
    await pickMarker(page, "list", "Default");
    expect(await lists(page)).toEqual([{ type: "ul", style: null, items: 3 }]);
    expect(await drawnMarker(page, "Beta")).toBe("disc");
  });

  test("the main buttons toggle a list on and off", async ({ page }) => {
    await openEditor(page, DOC);
    await selectText(page, "Alpha", "Gamma");
    await clickMain(page, "list");
    expect(await lists(page)).toEqual([{ type: "ul", style: null, items: 3 }]);
    await clickMain(page, "list-ordered");
    expect(await lists(page)).toEqual([{ type: "ol", style: null, items: 3 }]);
    await clickMain(page, "list-ordered");
    expect(await lists(page)).toEqual([]);
    expect((await value(page)).map((n) => n.type)).toEqual(["p", "p", "p"]);
  });

  test("the main button shows pressed inside its kind of list only", async ({ page }) => {
    await openEditor(page, DOC);
    await selectText(page, "Alpha", "Gamma");
    await pickMarker(page, "list-ordered", "Lower Roman (i, ii, iii)");
    await selectText(page, "Beta");
    const state = (icon: "list" | "list-ordered") => button(page, icon).locator("span").first().getAttribute("data-state");
    expect(await state("list-ordered")).toBe("on");
    expect(await state("list")).toBe("off");
  });

  test("the chosen marker reaches the saved HTML", async ({ page }) => {
    await openEditor(page, DOC);
    await selectText(page, "Alpha", "Gamma");
    await pickMarker(page, "list-ordered", "Upper Roman (I, II, III)");
    const html = await page.evaluate((sel) => (window as any).TrodadRichTextEditor.getHtml(sel) as string, EDITOR);
    expect(html).toMatch(/<ol[^>]*upper-roman/);
  });
});
