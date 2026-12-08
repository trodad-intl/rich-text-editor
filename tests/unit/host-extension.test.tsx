/**
 * What a host can add without forking the editor: its own plugins, a document
 * that a collaboration provider fills, Plate's raw change stream and the indent
 * step its own renderer prints at. None of it may change anything for a host
 * that does not use it.
 */
import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createSlatePlugin, type Value } from "platejs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RichTextEditor,
  type RichTextEditorChange,
  type RichTextEditorHandle,
  type RichTextEditorProps,
} from "@/index";

const VALUE: Value = [{ type: "p", children: [{ text: "Saved report" }] }];

let root: Root | null = null;

async function render(props: RichTextEditorProps) {
  const handle = createRef<RichTextEditorHandle>();
  const host = document.createElement("div");
  document.body.appendChild(host);
  await act(async () => {
    root = createRoot(host);
    root.render(<RichTextEditor ref={handle} {...props} />);
  });
  const rerender = async (next: RichTextEditorProps) =>
    act(async () => root!.render(<RichTextEditor ref={handle} {...next} />));
  return { handle, rerender };
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const probe = createSlatePlugin({ key: "hostProbe", options: { marker: 1 } });

describe("plugins", () => {
  it("are registered after the editor's own", async () => {
    const { handle } = await render({ initialValue: VALUE, plugins: [probe] });
    const editor = handle.current!.getEditor()!;
    expect(editor.plugins.hostProbe).toBeDefined();
    // The package's own set is still there.
    expect(editor.plugins.table).toBeDefined();
    expect(handle.current!.getValue()).toEqual(VALUE);
  });

  it("rebuild the editor when the array changes, and only then", async () => {
    const plugins = [probe];
    const { handle, rerender } = await render({ initialValue: VALUE, plugins });
    const first = handle.current!.getEditor();

    await rerender({ initialValue: VALUE, plugins });
    expect(handle.current!.getEditor()).toBe(first);

    await rerender({ initialValue: VALUE, plugins: [probe] });
    expect(handle.current!.getEditor()).not.toBe(first);
    expect(handle.current!.getValue()).toEqual(VALUE);
  });
});

describe("externalDocument", () => {
  it("opens empty whatever initial content is given", async () => {
    const { handle } = await render({ initialValue: VALUE, externalDocument: true });
    expect(handle.current!.getValue()).toEqual([{ type: "p", children: [{ text: "" }] }]);
  });
});

describe("onEditorChange", () => {
  it("gets every change undebounced with the editor, and the debounced callbacks still fire", async () => {
    vi.useFakeTimers();
    const raw: RichTextEditorChange[] = [];
    const onChangeValue = vi.fn();
    const { handle } = await render({
      initialValue: VALUE,
      onEditorChange: (change) => raw.push(change),
      onChangeValue,
    });
    const editor = handle.current!.getEditor()!;

    await act(async () => {
      editor.tf.select(editor.api.end([]));
      editor.tf.insertText("!");
    });
    expect(raw.length).toBeGreaterThan(0);
    expect(raw.at(-1)!.editor).toBe(editor);
    expect(onChangeValue).not.toHaveBeenCalled();

    await act(async () => vi.advanceTimersByTime(300));
    expect(onChangeValue).toHaveBeenCalledTimes(1);
    expect(onChangeValue.mock.calls[0][0][0].children[0].text).toBe("Saved report!");
  });
});

describe("publishing", () => {
  it("still hands flush() the HTML when no callback wants HTML", async () => {
    const onChangeValue = vi.fn();
    const { handle } = await render({ initialValue: VALUE, onChangeValue });
    expect(handle.current!.flush()).toBe("<p>Saved report</p>");
    expect(onChangeValue).toHaveBeenCalledWith(VALUE);
  });
});

describe("indentStep", () => {
  it("is what one level is drawn at, and defaults to 48", async () => {
    const plain = await render({ initialValue: VALUE });
    expect(plain.handle.current!.getEditor()!.getOptions({ key: "indent" }).offset).toBe(48);
    await act(async () => root?.unmount());

    const host = await render({ initialValue: VALUE, indentStep: 24 });
    const editor = host.handle.current!.getEditor()!;
    expect(editor.getOptions({ key: "indent" }).offset).toBe(24);

    // The HTML keeps Word's 36pt a level: only the drawing follows the step.
    editor.tf.setNodes({ indent: 1 } as any, { at: [0] });
    expect(host.handle.current!.getHtml()).toContain("margin-left: 36pt");
  });
});

describe("opening a document", () => {
  it("is not an edit: no change notification and nothing to undo", async () => {
    // A paragraph whose text is all one size gets that size on the block when
    // it opens. That must not reach the host as a change, nor be an undo step.
    const sized: Value = [
      { type: "p", children: [{ text: "Sized line", fontSize: "16px" }] },
      { type: "p", children: [{ text: "" }] },
    ];
    const raw: RichTextEditorChange[] = [];
    const onChangeValue = vi.fn();
    const { handle } = await render({
      initialValue: sized,
      onEditorChange: (change) => raw.push(change),
      onChangeValue,
    });
    await act(async () => new Promise((r) => setTimeout(r, 400)));

    const editor = handle.current!.getEditor()!;
    expect((editor.children[0] as any).fontSize).toBe("16px");
    expect(raw).toHaveLength(0);
    expect(onChangeValue).not.toHaveBeenCalled();
    expect(editor.history.undos).toHaveLength(0);
    // The host's value is left as it was given.
    expect((sized[0] as any).fontSize).toBeUndefined();
  });
});
