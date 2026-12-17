/**
 * Making a lightweight DOM read and write HTML the way a browser does.
 *
 * The conversion code is browser code, and what it produces depends on three
 * things a browser does by the book and a lightweight DOM (linkedom, the usual
 * choice outside a browser) does its own way:
 *
 *  - PARSING. A browser builds the tree the HTML standard prescribes: a
 *    fragment gets `<html>`, `<head>` and `<body>`, a `<tr>` straight inside a
 *    `<table>` gets a `<tbody>`, a stray end tag is ignored. linkedom keeps the
 *    tags as written.
 *  - SERIALIZING. `innerHTML` writes a no-break space as `&nbsp;` and leaves
 *    quotes in text alone, and several passes match on that text.
 *  - INLINE STYLES. `style.color` is `rgb(192, 0, 0)` whatever the HTML spelled,
 *    `border: 1px solid #000` is four sets of longhands, a property the browser
 *    does not know is dropped. linkedom's `style` is a map of the attribute.
 *
 * Each is checked with a probe. For a DOM that fails one, the standard's own
 * algorithms are put in: parse5 (the HTML parser and serializer jsdom uses) for
 * `DOMParser`, `innerHTML` and `outerHTML`, and cssstyle (the CSSOM jsdom grew
 * from) for `style`. They are installed on the DOM's prototypes only while a
 * conversion runs, and taken off again after it. A DOM that passes — a browser,
 * jsdom, happy-dom — is used exactly as it is.
 */
import { CSSStyleDeclaration } from "cssstyle";
import { defaultTreeAdapter, parse, parseFragment, serialize, serializeOuter } from "parse5";

import type { DOMLike } from "./dom-env";

const HTML_NS = "http://www.w3.org/1999/xhtml";

/**
 * `NodeFilter` is a table of constants, not part of any one DOM, and some
 * implementations (linkedom) export it beside their window rather than on it.
 * The standard values stand in when the DOM has none.
 */
export const NODE_FILTER = {
  FILTER_ACCEPT: 1,
  FILTER_REJECT: 2,
  FILTER_SKIP: 3,
  SHOW_ALL: 0xffffffff,
  SHOW_ELEMENT: 0x1,
  SHOW_ATTRIBUTE: 0x2,
  SHOW_TEXT: 0x4,
  SHOW_CDATA_SECTION: 0x8,
  SHOW_PROCESSING_INSTRUCTION: 0x40,
  SHOW_COMMENT: 0x80,
  SHOW_DOCUMENT: 0x100,
  SHOW_DOCUMENT_TYPE: 0x200,
  SHOW_DOCUMENT_FRAGMENT: 0x400,
};

export interface DOMUpgrade {
  /** The `DOMParser` to put on the global name. */
  DOMParser: unknown;
  /** Takes every prototype change back off. */
  restore(): void;
}

type AnyNode = any;

/** The prototype, up `start`'s chain, that defines `property`. */
function ownerOf(start: object, property: string): object | null {
  let proto: object | null = Object.getPrototypeOf(start);
  while (proto && !Object.getOwnPropertyDescriptor(proto, property)) proto = Object.getPrototypeOf(proto);
  return proto;
}

/** Overrides properties on prototypes and remembers how to take them off. */
class Patches {
  private undo: (() => void)[] = [];

  define(proto: object, property: string, descriptor: PropertyDescriptor): boolean {
    const original = Object.getOwnPropertyDescriptor(proto, property);
    if (original && !original.configurable) return false;
    Object.defineProperty(proto, property, { configurable: true, enumerable: original?.enumerable ?? false, ...descriptor });
    this.undo.push(() => {
      if (original) Object.defineProperty(proto, property, original);
      else delete (proto as Record<string, unknown>)[property];
    });
    return true;
  }

  restore(): void {
    for (const undo of this.undo.reverse()) undo();
    this.undo = [];
  }
}

// ---------------------------------------------------------------------------
// Parsing and serializing
// ---------------------------------------------------------------------------

/** Whether the DOM already parses and serializes HTML as a browser does. */
function parsesLikeABrowser(dom: DOMLike): boolean {
  try {
    const doc = new dom.DOMParser().parseFromString("<table><tr><td>a\u00a0b</td></tr></table>", "text/html");
    return !!doc.body?.querySelector("tbody") && doc.body.innerHTML.includes("a&nbsp;b");
  } catch {
    return false;
  }
}

/** A parse5 node, built as the DOM's own nodes in `doc`. */
function build(doc: Document, node: AnyNode): Node | null {
  switch (node.nodeName) {
    case "#text":
      return doc.createTextNode(node.value);
    case "#comment":
      return doc.createComment(node.data);
    case "#documentType":
      return null;
    default: {
      const element =
        node.namespaceURI === HTML_NS ? doc.createElement(node.tagName) : doc.createElementNS(node.namespaceURI, node.tagName);
      for (const attr of node.attrs) element.setAttribute(attr.prefix ? `${attr.prefix}:${attr.name}` : attr.name, attr.value);
      const content = node.tagName === "template" && node.content ? node.content : node;
      const target: Node = content === node ? element : ((element as HTMLTemplateElement).content ?? element);
      appendBuilt(doc, target, content.childNodes);
      return element;
    }
  }
}

function appendBuilt(doc: Document, parent: Node, children: AnyNode[]): void {
  for (const child of children) {
    const built = build(doc, child);
    if (built) parent.appendChild(built);
  }
}

/** The DOM's own nodes, read the way parse5's serializer reads its tree. */
const readAdapter = {
  ...defaultTreeAdapter,
  isElementNode: (node: AnyNode) => node.nodeType === 1,
  isTextNode: (node: AnyNode) => node.nodeType === 3,
  isCommentNode: (node: AnyNode) => node.nodeType === 8,
  isDocumentTypeNode: (node: AnyNode) => node.nodeType === 10,
  getChildNodes: (node: AnyNode) => Array.from(node.childNodes ?? []),
  getParentNode: (node: AnyNode) => node.parentNode,
  getTagName: (node: AnyNode) => node.localName,
  getNamespaceURI: (node: AnyNode) => node.namespaceURI ?? HTML_NS,
  getAttrList: (node: AnyNode) => Array.from(node.attributes ?? [], (attr: Attr) => ({ name: attr.name, value: attr.value })),
  getTextNodeContent: (node: AnyNode) => node.data,
  getCommentNodeContent: (node: AnyNode) => node.data,
  getDocumentTypeNodeName: (node: AnyNode) => node.name,
  getTemplateContent: (node: AnyNode) => node.content ?? node,
} as never;

/** The fragment-parsing context for an element: its own name and namespace. */
function contextOf(element: Element): AnyNode {
  return defaultTreeAdapter.createElement(element.localName, (element.namespaceURI ?? HTML_NS) as never, []);
}

function upgradeParsing(dom: DOMLike, patches: Patches): unknown {
  const Base = dom.DOMParser as { new (): DOMParser };

  const probe = dom.document.createElement("div");

  // A new attribute goes LAST, as in a browser; linkedom puts it first, so the
  // same element serialized as `<p style="…" align="center">` where a browser
  // writes `<p align="center" style="…">`.
  probe.setAttribute("a", "");
  probe.setAttribute("b", "");
  const setProto = ownerOf(probe, "setAttribute");
  if (probe.attributes[0]?.name !== "a" && setProto) {
    const setAttribute = (setProto as Element).setAttribute;
    patches.define(setProto, "setAttribute", {
      writable: true,
      value(this: Element, name: string, value: string) {
        if (this.hasAttribute(name)) return setAttribute.call(this, name, value);
        const existing = Array.from(this.attributes, (attr) => [attr.name, attr.value]);
        setAttribute.call(this, name, value);
        for (const [n] of existing) this.removeAttribute(n);
        for (let i = existing.length - 1; i >= 0; i--) setAttribute.call(this, existing[i][0], existing[i][1]);
      },
    });
  }

  const elementProto = ownerOf(probe, "innerHTML");
  if (elementProto) {
    patches.define(elementProto, "innerHTML", {
      get(this: Element) {
        return serialize(this as never, { treeAdapter: readAdapter });
      },
      set(this: Element, html: string) {
        const target: Node = this.localName === "template" ? ((this as HTMLTemplateElement).content ?? this) : this;
        while (target.firstChild) target.removeChild(target.firstChild);
        appendBuilt(this.ownerDocument, target, parseFragment(contextOf(this) as never, String(html ?? "") as never).childNodes);
      },
    });
  }
  const outerProto = ownerOf(probe, "outerHTML");
  if (outerProto) {
    patches.define(outerProto, "outerHTML", {
      get(this: Element) {
        return serializeOuter(this as never, { treeAdapter: readAdapter });
      },
      set(this: Element, html: string) {
        const parent = this.parentNode;
        if (!parent) return;
        const context = parent.nodeType === 1 ? contextOf(parent as Element) : contextOf(this.ownerDocument.createElement("body"));
        const fragment = this.ownerDocument.createDocumentFragment();
        appendBuilt(this.ownerDocument, fragment, parseFragment(context as never, String(html ?? "") as never).childNodes);
        parent.replaceChild(fragment, this);
      },
    });
  }

  return class extends Base {
    parseFromString(source: string, type: DOMParserSupportedType): Document {
      if (type !== "text/html") return super.parseFromString(source, type);
      const doc = super.parseFromString("<!DOCTYPE html><html><head></head><body></body></html>", "text/html");
      const tree = parse(String(source ?? ""));
      const root = tree.childNodes.find((node: AnyNode) => node.nodeName === "html");
      const html = root ? build(doc, root) : null;
      if (html) doc.replaceChild(html, doc.documentElement);
      return doc;
    }
  };
}

// ---------------------------------------------------------------------------
// Inline styles
// ---------------------------------------------------------------------------

/** A declaration list, split at its top-level semicolons. */
function splitDeclarations(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (c === ";" && depth === 0) {
      out.push(text.slice(start, i));
      start = i + 1;
    }
  }
  out.push(text.slice(start));
  return out.filter((part) => part.trim());
}

const propertyOf = (declaration: string) => declaration.slice(0, declaration.indexOf(":")).trim().toLowerCase();

/**
 * cssstyle throws away a WHOLE declaration list in which the `background`
 * shorthand is followed by an unrelated property (`background: transparent;
 * line-height: 100%`), which is how LibreOffice's paragraph rule reaches every
 * paragraph once Juice has inlined it. Moving the shorthand to the end gives the
 * same declarations without tripping it — unless a `background-*` longhand
 * follows it, which the move would let the shorthand override.
 */
function backgroundLast(text: string): string {
  if (!/background\s*:/i.test(text)) return text;
  const declarations = splitDeclarations(text);
  const moved: string[] = [];
  const kept: string[] = [];
  declarations.forEach((declaration, i) => {
    const later = declarations.slice(i + 1).map(propertyOf);
    if (propertyOf(declaration) === "background" && !later.some((p) => p.startsWith("background-"))) moved.push(declaration);
    else kept.push(declaration);
  });
  return moved.length ? [...kept, ...moved].join(";") : text;
}

/** cssstyle's declaration, with the `background` workaround on every `cssText` it is given. */
class CompatDeclaration extends (CSSStyleDeclaration as { new (onChange: (cssText: string) => void): any }) {
  get cssText(): string {
    return super.cssText;
  }
  set cssText(text: string) {
    super.cssText = backgroundLast(String(text ?? ""));
  }
}

function stylesLikeABrowser(dom: DOMLike): boolean {
  try {
    const probe = dom.document.createElement("div");
    probe.setAttribute("style", "color: #ff0000; padding: 1px 2px");
    return probe.style.color === "rgb(255, 0, 0)" && probe.style.paddingLeft === "2px";
  } catch {
    return false;
  }
}

/**
 * `style` as a CSSOM declaration kept in step with the `style` attribute the
 * way a browser keeps them: changing the declaration rewrites the attribute,
 * and the declaration is re-read from the attribute whenever that has been set
 * since.
 */
function upgradeInlineStyle(dom: DOMLike, patches: Patches): void {
  const proto = ownerOf(dom.document.createElement("div"), "style");
  if (!proto) return;

  interface Entry {
    declaration: { cssText: string };
    /** The attribute as the declaration last read or wrote it. */
    attribute: string | null;
    updating: boolean;
  }
  const entries = new WeakMap<Element, Entry>();

  const styleOf = (element: Element) => {
    let entry = entries.get(element);
    if (!entry) {
      const created: Entry = { declaration: null as never, attribute: null, updating: false };
      created.declaration = new CompatDeclaration((cssText: string) => {
        if (created.updating) return;
        created.updating = true;
        try {
          element.setAttribute("style", cssText);
          created.attribute = cssText;
        } finally {
          created.updating = false;
        }
      });
      entries.set(element, created);
      entry = created;
    }
    const attribute = element.getAttribute("style");
    if (attribute !== entry.attribute) {
      entry.updating = true;
      try {
        entry.declaration.cssText = attribute ?? "";
      } finally {
        entry.updating = false;
        entry.attribute = attribute;
      }
    }
    return entry.declaration;
  };

  patches.define(proto, "style", {
    get(this: Element) {
      return styleOf(this);
    },
    set(this: Element, value: string) {
      styleOf(this).cssText = value;
    },
  });
}

/**
 * Bring `dom` up to what the conversion code expects of a browser, for as long
 * as the returned upgrade is not restored.
 */
export function upgradeDOM(dom: DOMLike): DOMUpgrade {
  const patches = new Patches();
  let parser: unknown = dom.DOMParser;
  try {
    if (!parsesLikeABrowser(dom)) parser = upgradeParsing(dom, patches);
    if (!stylesLikeABrowser(dom)) upgradeInlineStyle(dom, patches);
  } catch (error) {
    patches.restore();
    throw error;
  }
  return { DOMParser: parser, restore: () => patches.restore() };
}
