/**
 * How tall the editor is, what scrolls, and whether the toolbar stays in view.
 *
 * By default the editable area grows with its content and the PAGE scrolls,
 * with the toolbar following it down (`sticky`). A host can cap the area
 * (`maxHeight`) or fix it (`height`), and then the area scrolls inside the
 * editor under a toolbar that never moves; and it can move where the sticky
 * toolbar stops (`stickyTop`, below its own fixed header) or turn it off.
 *
 * Heights and scrolling only exist with layout, so this needs a real browser.
 */
import { expect, test, type Page } from "@playwright/test";
import { openEditor } from "./support/harness";

test.use({ viewport: { width: 1000, height: 700 } });

const LONG = Array.from({ length: 80 }, (_, i) => `<p>Line ${i + 1}</p>`).join("");
const SHORT = "<p>One line</p>";

const measure = (page: Page) =>
  page.evaluate(() => {
    const area = document.querySelector<HTMLElement>(".rte-editor-container")!;
    const editable = document.querySelector<HTMLElement>("[data-slate-editor]")!;
    return {
      height: Math.round(area.getBoundingClientRect().height),
      areaScrolls: area.scrollHeight > area.clientHeight + 1,
      editableScrolls: editable.scrollHeight > editable.clientHeight + 1,
    };
  });

const toolbarTop = (page: Page) =>
  page.evaluate(() => Math.round(document.querySelector('[role="toolbar"]')!.getBoundingClientRect().top));

/** Scroll the PAGE to `y` and let sticky positioning settle. */
async function scrollPage(page: Page, y: number) {
  await page.evaluate((to) => window.scrollTo(0, to), y);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

test.describe("by default", () => {
  test("the editable area grows with its content and nothing inside it scrolls", async ({ page }) => {
    await openEditor(page, LONG, { minHeight: 200 });
    const m = await measure(page);
    expect(m.height).toBeGreaterThan(1500);
    expect(m.areaScrolls).toBe(false);
    expect(m.editableScrolls).toBe(false);
  });

  test("the toolbar follows the page down to the top of the viewport", async ({ page }) => {
    await openEditor(page, LONG, { minHeight: 200 });
    await scrollPage(page, 600);
    expect(await toolbarTop(page)).toBe(0);
  });
});

test.describe("maxHeight", () => {
  test("a short document starts at minHeight", async ({ page }) => {
    await openEditor(page, SHORT, { minHeight: 200, mount: { maxHeight: 300 } });
    expect((await measure(page)).height).toBe(200);
  });

  test("never starts taller than the cap", async ({ page }) => {
    await openEditor(page, SHORT, { minHeight: 500, mount: { maxHeight: 300 } });
    expect((await measure(page)).height).toBe(300);
  });

  test("a long document stops at the cap and scrolls inside, under a toolbar that stays put", async ({ page }) => {
    await openEditor(page, LONG, { minHeight: 200, mount: { maxHeight: 300 } });
    const m = await measure(page);
    expect(m.height).toBe(300);
    expect(m.areaScrolls).toBe(true);
    expect(m.editableScrolls).toBe(false);

    const before = await toolbarTop(page);
    await page.evaluate(() => {
      const area = document.querySelector<HTMLElement>(".rte-editor-container")!;
      area.scrollTop = area.scrollHeight;
    });
    expect(await toolbarTop(page)).toBe(before);
    await expect(page.locator("[data-slate-editor]").getByText("Line 80", { exact: true })).toBeInViewport();
  });
});

test.describe("height", () => {
  test("a short document still fills the fixed height", async ({ page }) => {
    await openEditor(page, SHORT, { minHeight: 600, mount: { height: 250 } });
    expect((await measure(page)).height).toBe(250);
  });

  test("a long document scrolls inside the fixed height — the area, not the editable", async ({ page }) => {
    await openEditor(page, LONG, { minHeight: 200, mount: { height: 250 } });
    const m = await measure(page);
    expect(m.height).toBe(250);
    expect(m.areaScrolls).toBe(true);
    expect(m.editableScrolls).toBe(false);
  });

  test("a click anywhere in the empty area still puts the caret in the document", async ({ page }) => {
    await openEditor(page, SHORT, { minHeight: 200, mount: { height: 300 } });
    const box = (await page.locator(".rte-editor-container").boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 10);
    await page.keyboard.type(" typed");
    await expect(page.locator("[data-slate-editor]")).toContainText("typed");
  });
});

test.describe("sticky toolbar", () => {
  test("stickyTop stops it below the page's own fixed header", async ({ page }) => {
    await openEditor(page, LONG, { minHeight: 200, mount: { stickyTop: 60 } });
    await scrollPage(page, 600);
    expect(await toolbarTop(page)).toBe(60);
  });

  test("stickyToolbar: false lets it scroll away with the page", async ({ page }) => {
    await openEditor(page, LONG, { minHeight: 200, mount: { stickyToolbar: false } });
    await scrollPage(page, 600);
    expect(await toolbarTop(page)).toBeLessThan(0);
  });
});
