"use client";

import { createSlatePlugin, type NodeEntry, type SlateEditor, type TElement } from "platejs";

import { blockFontSize, isBlankLine } from "../lib/block-font-size";

/**
 * Give every paragraph the size its own text is set in, and take it away again
 * from any that has no single size to speak of.
 *
 * The size goes on the BLOCK because that is what a line box is measured
 * against: every line carries a STRUT in the block's own font, so a paragraph
 * of 10px text sitting on the editable's 18px base is 18px tall however small
 * its text is. FontSizePlugin injects `fontSize` into paragraphs (see
 * components/font-kit.tsx), so writing it here draws it, and `blockStyle`
 * writes the same value into the saved HTML — where it outranks the print
 * page's own `body p {font-size: 15px}`, keeping the page and the screen the
 * same shape.
 *
 * The document is re-read each turn (`root()`) because `setNodes` replaces the
 * node, and consecutive blank lines take their size from the one above.
 *
 * `set` is how a size is written: `setNodes` on a live editor, or a plain
 * assignment on the private copy a document is opened with (see below).
 */
type Root = () => readonly TElement[];
type SetFontSize = (at: number[], fontSize: string | undefined) => void;

function sizeBlocks(root: Root, set: SetFontSize): boolean {
  const resized = eachParagraph(root, (node, previous, next, at) => {
    const fontSize = blockFontSize(node, previous, next);
    if (fontSize === (node as { fontSize?: string }).fontSize) return false;
    set(at, fontSize);
    return true;
  });
  if (resized) return true;

  // A blank line's size goes on its empty run as well — the state Enter leaves
  // one in — because the run is what the toolbar reads and what typing
  // continues. With it only on the block, a blank line between two 12pt lines
  // drew 12pt tall but named itself the editor's base, and the text typed on it
  // came out at that base. Word's blank paragraph keeps its size on its
  // paragraph mark and types in it.
  //
  // Only once every block has SETTLED: a run's size is the line's own from then
  // on, so writing one mid-way would freeze an answer read off a sibling that
  // had not been sized yet — the last of three blank lines between 10px and
  // 30px text kept the 30px it was given on the first pass.
  return eachParagraph(root, (node, _previous, _next, at) => {
    const fontSize = (node as { fontSize?: string }).fontSize;
    if (!fontSize || !isBlankLine(node)) return false;
    let marked = false;
    (node.children as { fontSize?: string }[]).forEach((run, j) => {
      if (run.fontSize) return;
      set([...at, j], fontSize);
      marked = true;
    });
    return marked;
  });
}

/** Every paragraph, with its neighbours; true when `apply` changed any. */
function eachParagraph(
  root: Root,
  apply: (node: TElement, previous: TElement | undefined, next: TElement | undefined, at: number[]) => boolean
): boolean {
  let changed = false;

  const visit = (children: readonly TElement[], path: number[]) => {
    for (let i = 0; i < children.length; i++) {
      const node = children[i];
      if (!node || !Array.isArray(node.children)) continue;

      if (node.type === "p") {
        if (apply(node, children[i - 1], children[i + 1], [...path, i])) changed = true;
        continue;
      }

      // Into tables and list items too: a table ROW is exactly where this was
      // asked for, and a cell's paragraph is measured the same way as any other.
      visit(node.children as TElement[], [...path, i]);
    }
  };

  visit(root() as TElement[], []);

  return changed;
}

/** More passes than any document needs to settle; a guard, not a budget. */
const MAX_INITIAL_PASSES = 100;

/**
 * Runs on the EDITOR node rather than on each paragraph: a blank line is sized
 * from the lines around it, a paragraph cannot see its neighbours, and editing
 * one line does not mark the next dirty. Slate walks the root on every change,
 * which is exactly the pass this needs.
 *
 * `normalizeInitialValue` covers opening a document: Plate only force-normalizes
 * at init when asked to, and this editor does not ask. It repeats the pass
 * itself until nothing changes, as the root normalization does, so a blank
 * line's run is sized before anyone puts a caret on it.
 *
 * Opening is sized on a private COPY that then replaces the document whole,
 * with no operations. Plate runs this hook after the document is in the
 * editor, so `setNodes` here was a real edit: the first change notification
 * after mount (a host saving on change marked a document it had only opened as
 * edited) and the first undo step (Ctrl+Z took back a size nobody had set).
 * The copy also keeps the host's own value objects untouched.
 */
function nodeAt(root: readonly TElement[], at: number[]): { fontSize?: string } {
  let node: any = { children: root };
  for (const i of at) node = node.children[i];
  return node;
}

/**
 * A deep copy of a document — plain arrays and objects all the way down. Not
 * `structuredClone`, which an embedded engine (the headless entry's) may lack.
 */
function cloneNodes<T>(value: T): T {
  if (Array.isArray(value)) return value.map(cloneNodes) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) out[key] = cloneNodes((value as Record<string, unknown>)[key]);
    return out as T;
  }
  return value;
}

function sizeOpenedDocument(editor: SlateEditor) {
  const draft = cloneNodes(editor.children) as TElement[];
  let changed = false;
  const set: SetFontSize = (at, fontSize) => {
    const node = nodeAt(draft, at);
    // As `setNodes` does: no size removes the key rather than storing undefined.
    if (fontSize === undefined) delete node.fontSize;
    else node.fontSize = fontSize;
    changed = true;
  };
  for (let pass = 0; pass < MAX_INITIAL_PASSES && sizeBlocks(() => draft, set); pass++);
  if (changed) editor.children = draft;
}

export const BlockFontSizePlugin = createSlatePlugin({
  key: "blockFontSize",
  normalizeInitialValue: ({ editor }) => sizeOpenedDocument(editor as SlateEditor),
  extendEditor: ({ editor }) => {
    const originalNormalizeNode = editor.normalizeNode as (entry: NodeEntry) => void;

    editor.normalizeNode = (entry: NodeEntry) => {
      const [, path] = entry;

      // Re-normalization carries on from here: every setNodes marks the root
      // dirty again, so the pass repeats until nothing changes.
      if (
        path.length === 0 &&
        sizeBlocks(
          () => editor.children as TElement[],
          (at, fontSize) => editor.tf.setNodes({ fontSize } as Partial<TElement>, { at })
        )
      ) {
        return;
      }

      originalNormalizeNode(entry);
    };

    return editor;
  },
});
