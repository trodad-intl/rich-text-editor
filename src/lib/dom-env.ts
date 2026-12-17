/**
 * Running the editor's conversion code against a DOM that is not the global
 * one — linkedom, happy-dom, jsdom or a browser `window` handed in by the
 * caller.
 *
 * The conversion pipeline (Plate's HTML deserializer, its Word cleaner, and the
 * passes in lib/) is browser code: it calls `new DOMParser()`,
 * `document.createElement()` and `instanceof HTMLElement` against the GLOBAL
 * names. Rather than fork all of it, a conversion puts the caller's DOM on
 * those names for exactly as long as it runs and then puts back whatever was
 * there before, so the same code runs and nothing outlives the call. Where the
 * DOM parses, serializes or styles differently from a browser, it is brought
 * into line for the same span (lib/dom-compat.ts).
 *
 * Nothing here touches a global at import time.
 */
import { NODE_FILTER, upgradeDOM } from "./dom-compat";

/**
 * A DOM implementation: anything shaped like a browser `window` — linkedom's
 * `parseHTML("")`, a happy-dom or jsdom window, or `window` itself. Only
 * `DOMParser` and `document` are required; every other name in `DOM_GLOBALS`
 * is installed when the object has it.
 */
export interface DOMLike {
  DOMParser: { new (): DOMParser };
  document: Document;
  [name: string]: unknown;
}

/** The global names the conversion code reads, installed from the `DOMLike`. */
export const DOM_GLOBALS = [
  "window",
  "document",
  "DOMParser",
  "XMLSerializer",
  "Node",
  "Element",
  "HTMLElement",
  "SVGElement",
  "Text",
  "Comment",
  "CharacterData",
  "Document",
  "DocumentFragment",
  "NodeFilter",
  "HTMLTemplateElement",
  "Range",
  "getComputedStyle",
] as const;

let defaultDOM: DOMLike | null = null;

/**
 * Set the DOM every later conversion uses when it is not given one. Pass
 * `null` to go back to the global DOM (in a browser, the page's own).
 */
export function setDOM(dom: DOMLike | null): void {
  if (dom !== null) assertDOM(dom);
  defaultDOM = dom;
}

function assertDOM(dom: DOMLike): void {
  if (!dom || typeof dom.DOMParser !== "function" || !dom.document) {
    throw new TypeError(
      "Expected a DOM implementation with `DOMParser` and `document`, such as linkedom's parseHTML(\"\") or a browser window."
    );
  }
}

/** The DOM a conversion runs against: the one passed, else `setDOM`'s, else the global one. */
function resolveDOM(dom: DOMLike | undefined): DOMLike | null {
  if (dom) {
    assertDOM(dom);
    return dom;
  }
  if (defaultDOM) return defaultDOM;
  const scope = globalThis as Record<string, unknown>;
  if (typeof scope.DOMParser === "function" && scope.document) return null;
  throw new Error(
    "No DOM available. Pass { dom } (for example linkedom's parseHTML(\"\")) or call setDOM() once before converting."
  );
}

function install(dom: DOMLike): () => void {
  const upgrade = upgradeDOM(dom);
  const scope = globalThis as Record<string, unknown>;
  const saved: [string, PropertyDescriptor | undefined][] = [];
  const view = (dom.window ?? dom) as Record<string, unknown>;

  for (const name of DOM_GLOBALS) {
    let value: unknown = dom[name];
    if (name === "window") value = view;
    if (name === "DOMParser") value = upgrade.DOMParser;
    if (name === "NodeFilter") value ??= NODE_FILTER;
    if (name === "getComputedStyle" && typeof value === "function") value = value.bind(view);
    if (value === undefined) continue;

    const descriptor = Object.getOwnPropertyDescriptor(scope, name);
    // A browser's own `window` and `document` cannot be replaced; the page's
    // are left in place.
    if (descriptor && !descriptor.configurable) continue;
    Object.defineProperty(scope, name, { configurable: true, enumerable: false, writable: true, value });
    saved.push([name, descriptor]);
  }

  return () => {
    for (const [name, descriptor] of saved.reverse()) {
      if (descriptor) Object.defineProperty(scope, name, descriptor);
      else delete scope[name];
    }
    upgrade.restore();
  };
}

/** Run `fn` with `dom` on the global names, synchronously. */
export function withDOM<T>(dom: DOMLike | undefined, fn: () => T): T {
  const resolved = resolveDOM(dom);
  if (!resolved) return fn();
  const restore = install(resolved);
  try {
    return fn();
  } finally {
    restore();
  }
}

/**
 * Async conversions take turns: one that is awaiting must not find another
 * one's DOM on the global names, or its own taken away, when it resumes.
 */
let queue: Promise<unknown> = Promise.resolve();

/** Run async `fn` with `dom` on the global names, one conversion at a time. */
export function withDOMAsync<T>(dom: DOMLike | undefined, fn: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const resolved = resolveDOM(dom);
    if (!resolved) return fn();
    const restore = install(resolved);
    try {
      return await fn();
    } finally {
      restore();
    }
  });
  queue = run.catch(() => undefined);
  return run;
}
