import { AlignToolbarButton } from "./components/ui/align-toolbar-button";
import { Editor, EditorContainer } from "./components/ui/editor";
import { FixedToolbar } from "./components/ui/fixed-toolbar";
import { FontColorToolbarButton } from "./components/ui/font-color-toolbar-button";
import { FontSizeToolbarButton } from "./components/ui/font-size-toolbar-button";
import { RedoToolbarButton, UndoToolbarButton } from "./components/ui/history-toolbar-button";
import { InsertToolbarButton } from "./components/ui/insert-toolbar-button";
import { LineHeightToolbarButton } from "./components/ui/line-height-toolbar-button";
import { LinkToolbarButton } from "./components/ui/link-toolbar-button";
import {
  BulletedListToolbarButton,
  NumberedListToolbarButton,
} from "./components/ui/list-toolbar-button";
import { MarkToolbarButton } from "./components/ui/mark-toolbar-button";
import { MediaToolbarButton } from "./components/ui/media-toolbar-button";
import { TableToolbarButton } from "./components/ui/table-toolbar-button";
import { ToolbarGroup } from "./components/ui/toolbar";
import { TurnIntoToolbarButton } from "./components/ui/turn-into-toolbar-button";
import {
  WordImportToolbarButton,
  type WordImportOptions,
} from "./components/word-import-toolbar-button";
import { deserializeDocument, initialDocument, parseValue } from "./lib/document";
import { plateValueToHtml } from "./lib/html-serializer";
import { cn } from "./lib/utils";
import { buildPlugins, type PasteMode } from "./plugins";
import { FontFamilyPlugin } from "@platejs/basic-styles/react";
import {
  BaselineIcon,
  BoldIcon,
  ItalicIcon,
  PaintBucketIcon,
  StrikethroughIcon,
  UnderlineIcon,
} from "lucide-react";
import { KEYS, type AnyPluginConfig, type Value } from "platejs";
import { Plate, useEditorRef, usePlateEditor, type PlateEditor } from "platejs/react";
import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef } from "react";

export interface FontFamilyOption {
  /** Shown in the picker. */
  label: string;
  /** A CSS `font-family` value. Empty string means "no font set" (inherit). */
  value: string;
}

/** The font picker's default entries. Override with the `fontFamilies` prop. */
export const DEFAULT_FONT_FAMILIES: FontFamilyOption[] = [
  { label: "Default", value: "" },
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Calibri", value: "Calibri, Carlito, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Tahoma", value: "Tahoma, sans-serif" },
  { label: "Times New Roman", value: "'Times New Roman', Times, serif" },
  { label: "Trebuchet MS", value: "'Trebuchet MS', sans-serif" },
  { label: "Verdana", value: "Verdana, sans-serif" },
  { label: "Courier New", value: "'Courier New', Courier, monospace" },
];

/**
 * How long the editor sits on a change before reporting it.
 *
 * This is a LAG, not merely a throttle: anything typed inside this window is
 * not yet in what the last change callback carried. `flush()` exists for
 * exactly that reason, and the form integrations (mount, the custom element)
 * call it on submit.
 */
const PUBLISH_DEBOUNCE_MS = 250;

/** What `onEditorChange` receives: Plate's own change notification. */
export interface RichTextEditorChange {
  editor: PlateEditor;
  value: Value;
}

/** What the change callback receives: the document in both formats. */
export interface RichTextChange {
  /** Self-contained, inline-styled HTML — see the README's "HTML it produces". */
  html: string;
  /** The Plate document (JSON-serializable). */
  value: Value;
}

export interface RichTextEditorProps {
  /**
   * Document to open with, as HTML. HTML from other editors, Word and
   * LibreOffice is accepted. Read once, when the editor is created.
   */
  initialHtml?: string;
  /**
   * Document to open with, as a Plate value or its JSON string. Takes
   * precedence over `initialHtml`. Read once, when the editor is created.
   */
  initialValue?: Value | string;
  /** Receives both formats after every change (debounced 250ms). */
  onChange?: (change: RichTextChange) => void;
  /** Receives HTML after every change (debounced 250ms). */
  onChangeHtml?: (html: string) => void;
  /** Receives the Plate value after every change (debounced 250ms). */
  onChangeValue?: (value: Value) => void;
  placeholder?: string;
  /** Minimum height of the editable area, in px. Default 600. */
  minHeight?: number;
  /**
   * The editable area grows with its content up to this height, in px, and
   * then scrolls inside the editor while the toolbar stays put. Unset (the
   * default), it keeps growing and the page scrolls instead.
   */
  maxHeight?: number;
  /**
   * A fixed height for the editable area, in px: content taller than this
   * scrolls inside the editor. Takes precedence over `minHeight` and
   * `maxHeight`.
   */
  height?: number;
  /**
   * Keep the toolbar in view while the PAGE scrolls past a tall editor.
   * Default true.
   */
  stickyToolbar?: boolean;
  /**
   * Where the sticky toolbar stops, in px from the top of the viewport (or of
   * the scrolling container the editor sits in): the height of the page's own
   * fixed header, so the toolbar does not slide under it. Default 0.
   */
  stickyTop?: number;
  /**
   * "clean" (default) normalizes pasted content: Word's margins and
   * letter/word-spacing are dropped, and font sizes and line heights are
   * snapped onto the scales the editor's own controls use.
   * "faithful" keeps every value exactly as the source stated it.
   */
  pasteMode?: PasteMode;
  /** Font picker entries. Pass `[]` to hide the picker. */
  fontFamilies?: FontFamilyOption[];
  /**
   * Word (.doc/.docx) import. By default a .docx is converted in the browser;
   * give `url` or `convert` for server-side conversion (needed for .doc).
   * `false` removes the button.
   */
  wordImport?: WordImportOptions | false;
  /** Render the document without editing or a toolbar. */
  readOnly?: boolean;
  /** Show the toolbar. Default true (always hidden when `readOnly`). */
  toolbar?: boolean;
  /** Browser spell checking in the editable. Default true. */
  spellCheck?: boolean;
  /** Class for the outer frame. */
  className?: string;
  /**
   * Plugins added after the editor's own: the way a host brings features the
   * package leaves out (a collaboration provider, autoformat rules,
   * decorations). The editor is rebuilt when this array changes identity, so
   * memoize it.
   */
  plugins?: AnyPluginConfig[];
  /** Plate editor id. A new id rebuilds the editor. */
  editorId?: string;
  /**
   * The document comes from somewhere else (a collaboration provider such as
   * Yjs), so the editor opens with no content of its own: `initialHtml` and
   * `initialValue` are ignored and the host fills it — for Yjs, by calling
   * `yjs.init()` on `getEditor()`. Changing it rebuilds the editor.
   */
  externalDocument?: boolean;
  /**
   * Every change exactly as Plate reports it — undebounced, and including
   * selection moves and remote operations — with the editor, so a host can
   * read `editor.operations` and publish on its own schedule. The debounced
   * callbacks above still fire as usual.
   */
  onEditorChange?: (change: RichTextEditorChange) => void;
  /**
   * px the editor draws one indent level at. Default 48 (36pt, Word's step).
   * Only the drawing changes: the document keeps the level as a count and
   * the HTML output keeps 36pt a level. Give the step of the renderer that
   * prints your JSON. Changing it rebuilds the editor.
   */
  indentStep?: number;
}

export interface RichTextEditorHandle {
  /**
   * Serialize now, bypassing the debounce, fire the change callbacks, and
   * return the HTML. Call it before submitting.
   */
  flush: () => string;
  getHtml: () => string;
  setHtml: (html: string) => void;
  /** The current Plate document. */
  getValue: () => Value;
  /** Replace the document with a Plate value (or its JSON string). */
  setValue: (value: Value | string) => void;
  focus: () => void;
  /** The underlying Plate editor, for advanced integrations. */
  getEditor: () => PlateEditor | null;
}

/**
 * Memoised, so it renders once and stays put: the toolbar's ~20 buttons must
 * not re-render on every keystroke. Each button holds its own subscription to
 * the marks it reflects, so they still light up on selection.
 */
const EditorToolbar = React.memo(function EditorToolbar({
  fontFamilies,
  wordImport,
}: {
  fontFamilies: FontFamilyOption[];
  wordImport: WordImportOptions | false;
}) {
  const editor = useEditorRef();

  const setFontFamily = useCallback(
    (value: string) => {
      if (value) {
        editor.tf.addMark(FontFamilyPlugin.key, value);
      } else {
        editor.tf.removeMark(FontFamilyPlugin.key);
      }
      editor.tf.focus();
    },
    [editor]
  );

  return (
    <div className="flex flex-wrap gap-0 p-0">
      <ToolbarGroup>
        <UndoToolbarButton />
        <RedoToolbarButton />
      </ToolbarGroup>

      <ToolbarGroup>
        <InsertToolbarButton />
        <TurnIntoToolbarButton />
        {fontFamilies.length > 0 && (
          <select
            aria-label="Font"
            className="border-input bg-background text-foreground focus:ring-ring h-7 rounded-md border px-2 text-xs outline-none focus:ring-1"
            onChange={(e) => setFontFamily(e.target.value)}
            defaultValue=""
          >
            {fontFamilies.map((font) => (
              <option key={font.value} value={font.value} style={{ fontFamily: font.value || "inherit" }}>
                {font.label}
              </option>
            ))}
          </select>
        )}
        <FontSizeToolbarButton />
      </ToolbarGroup>

      <ToolbarGroup>
        <MarkToolbarButton nodeType={KEYS.bold} tooltip="Bold (Ctrl+B)">
          <BoldIcon className="size-3" />
        </MarkToolbarButton>
        <MarkToolbarButton nodeType={KEYS.italic} tooltip="Italic (Ctrl+I)">
          <ItalicIcon className="size-3" />
        </MarkToolbarButton>
        <MarkToolbarButton nodeType={KEYS.underline} tooltip="Underline (Ctrl+U)">
          <UnderlineIcon className="size-3" />
        </MarkToolbarButton>
        <MarkToolbarButton nodeType={KEYS.strikethrough} tooltip="Strikethrough">
          <StrikethroughIcon className="size-3" />
        </MarkToolbarButton>
        <FontColorToolbarButton nodeType={KEYS.color} tooltip="Text color">
          <BaselineIcon className="size-3" />
        </FontColorToolbarButton>
        <FontColorToolbarButton nodeType={KEYS.backgroundColor} tooltip="Background color">
          <PaintBucketIcon className="size-3" />
        </FontColorToolbarButton>
      </ToolbarGroup>

      <ToolbarGroup>
        <AlignToolbarButton />
        <LineHeightToolbarButton />
        <NumberedListToolbarButton />
        <BulletedListToolbarButton />
      </ToolbarGroup>

      <ToolbarGroup>
        <LinkToolbarButton />
        <TableToolbarButton />
        <MediaToolbarButton nodeType={KEYS.img} />
      </ToolbarGroup>

      {wordImport !== false && (
        <ToolbarGroup>
          <WordImportToolbarButton {...wordImport} />
        </ToolbarGroup>
      )}
    </div>
  );
});

export type { PasteMode };

/** A size the host gave, or undefined for one that is missing, zero or not a number. */
function positivePx(value: number | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

/**
 * How tall the editable area is, from the three ways a host can say so.
 *
 * `area` goes on the scrolling box around the editable; `editable` is the
 * editable's own min-height, which has to fill that box (see the note where it
 * is applied). A fixed `height` wins; otherwise the area starts at
 * `minHeight` — never above `maxHeight` — and grows with its content until it
 * reaches `maxHeight`, after which the box's `overflow-y: auto` scrolls it.
 */
export function editableAreaSize({
  minHeight,
  maxHeight,
  height,
}: {
  minHeight: number;
  maxHeight?: number;
  height?: number;
}): { area: React.CSSProperties; editable: number } {
  const fixed = positivePx(height);
  if (fixed) return { area: { height: fixed }, editable: fixed };

  const cap = positivePx(maxHeight);
  const floor = cap ? Math.min(minHeight, cap) : minHeight;
  return { area: { minHeight: floor, maxHeight: cap }, editable: floor };
}

export const RichTextEditor = React.forwardRef<RichTextEditorHandle, RichTextEditorProps>(
  function RichTextEditor(
    {
      initialHtml = "",
      initialValue,
      onChange,
      onChangeHtml,
      onChangeValue,
      placeholder = "Start typing…",
      minHeight = 600,
      maxHeight,
      height,
      stickyToolbar = true,
      stickyTop = 0,
      pasteMode = "clean",
      fontFamilies = DEFAULT_FONT_FAMILIES,
      wordImport = {},
      readOnly = false,
      toolbar = true,
      spellCheck = true,
      className,
      plugins: hostPlugins,
      editorId,
      externalDocument = false,
      onEditorChange,
      indentStep,
    },
    ref
  ) {
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const callbacks = useRef({ onChange, onChangeHtml, onChangeValue, onEditorChange });
    callbacks.current = { onChange, onChangeHtml, onChangeValue, onEditorChange };

    const plugins = useMemo(
      () => [...buildPlugins(pasteMode, { indentStep }), ...(hostPlugins ?? [])],
      [pasteMode, indentStep, hostPlugins]
    );
    const size = editableAreaSize({ minHeight, maxHeight, height });

    // Cast: `enabled` is never passed, so an editor is always created.
    //
    // Rebuilt only for what a running editor cannot take on: a plugin cannot
    // be added to one, and an external document needs it created empty.
    // `pasteMode` is left out so a host that changes it keeps its editor, as
    // it always has.
    const editor = usePlateEditor(
      {
        id: editorId,
        plugins,
        // HTML is deserialized through Plate's OWN pipeline — the same one that
        // handles a Word paste — rather than a hand-written parser, after the
        // passes in `prepareHtml` that Plate's deserializer does not do itself.
        value: externalDocument ? undefined : (ed) => initialDocument(ed, initialHtml, initialValue),
      },
      [editorId, hostPlugins, externalDocument, indentStep]
    ) as PlateEditor;

    const serialize = useCallback(
      (): string => plateValueToHtml(editor.children as Value),
      [editor]
    );

    /**
     * Hand the document to whichever callbacks are set. HTML is serialized
     * only when one of them takes it, or `withHtml` asks for it — a long
     * document is not serialized every 250ms for a host that only reads the
     * value.
     */
    const publish = useCallback(
      (withHtml = false): string => {
        const value = editor.children as Value;
        const { onChange: all, onChangeHtml: toHtml, onChangeValue: toValue } = callbacks.current;
        const html = withHtml || all || toHtml ? serialize() : "";
        toHtml?.(html);
        toValue?.(value);
        all?.({ html, value });
        return html;
      },
      [editor, serialize]
    );

    const handleChange = useCallback(
      (change: { editor: PlateEditor; value: Value }) => {
        callbacks.current.onEditorChange?.(change);

        // Moving the caret is not a change to the document and must not start
        // the timer: re-rendering inside slate-react's 100ms throttled
        // selection commit drags the caret back to the line just left.
        const ops = change.editor?.operations;
        if (ops?.length && ops.every((op) => op.type === "set_selection")) return;

        // Nobody to tell: no timer.
        const { onChange: all, onChangeHtml: toHtml, onChangeValue: toValue } = callbacks.current;
        if (!all && !toHtml && !toValue) return;

        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => publish(), PUBLISH_DEBOUNCE_MS);
      },
      [publish]
    );

    useEffect(() => {
      return () => {
        if (debounceRef.current) clearTimeout(debounceRef.current);
      };
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        flush: () => {
          if (debounceRef.current) {
            clearTimeout(debounceRef.current);
            debounceRef.current = null;
          }
          return publish(true);
        },
        getHtml: () => serialize(),
        setHtml: (html: string) => {
          editor.tf.setValue(deserializeDocument(editor, html));
          publish();
        },
        getValue: () => editor.children as Value,
        setValue: (value: Value | string) => {
          editor.tf.setValue(parseValue(editor, value));
          publish();
        },
        focus: () => editor.tf.focus(),
        getEditor: () => editor,
      }),
      [editor, publish, serialize]
    );

    return (
      // The component carries its own `.rte-scope`. Every rule in style.css is
      // re-rooted under it (build/scope-editor-css.mjs), and before this the
      // React component and mount() rendered without one unless the host
      // happened to add it: the toolbar menus (portalled into a scoped
      // container) looked right while the document itself — table borders,
      // column widths, cell padding — fell back to unstyled HTML.
      //
      // It has to be an ANCESTOR: the scoped selectors are `.rte-scope .x`, so
      // a class on the frame itself would unstyle the frame. `display:
      // contents` keeps the wrapper out of the host's layout, while the theme
      // tokens and `color` it sets still inherit through it.
      <div className="rte-scope" style={{ display: "contents" }}>
      <div
        className={cn("bg-background flex w-full flex-col overflow-clip rounded-md border", className)}
      >
        <Plate editor={editor} onChange={handleChange} readOnly={readOnly}>
          {toolbar && !readOnly && (
            <FixedToolbar
              // FixedToolbar is sticky: it follows the page down a tall
              // editor. `static` turns that off; `--rte-sticky-top` moves where
              // it stops, below a host header that would otherwise cover it.
              className={cn("border-border bg-muted/30 border-b", !stickyToolbar && "static")}
              style={
                stickyToolbar
                  ? ({ "--rte-sticky-top": `${positivePx(stickyTop) ?? 0}px` } as React.CSSProperties)
                  : undefined
              }
            >
              <EditorToolbar fontFamilies={fontFamilies} wordImport={wordImport} />
            </FixedToolbar>
          )}
          {/*
            With a `height` or `maxHeight` this box is what scrolls (it is
            `overflow-y: auto`), so the toolbar above it never leaves view.
          */}
          <EditorContainer style={size.area}>
            {/*
              The min-height belongs on the EDITABLE too, not only on the box
              around it. The editable is as tall as its content, so on a short
              document it covered ~50px of a 600px frame and every click in the
              space below it landed on the container: no focus, no caret, and
              typing went nowhere. Sized like this the editable fills the frame,
              so a click anywhere in it puts the caret on the nearest line.
            */}
            <Editor
              variant="document"
              // A tab is as wide as the distance to the next tab stop, and that
              // distance is `tab-size`: half an inch, Word's and LibreOffice's
              // default stop. Pasted documents were typed against those stops —
              // at 8 space-widths (~30px) the columns a document lined up came
              // apart on paste. content.css states the same, so screen and
              // paper agree. Tailwind's preflight would otherwise set 4.
              className="[tab-size:0.5in]"
              placeholder={placeholder}
              spellCheck={spellCheck}
              readOnly={readOnly}
              // `height: auto` beats the variant's `size-full`: against a box
              // of fixed `height` that made the editable exactly as tall as
              // the box, and the editable itself became the scroller instead
              // of the box — the one place the toolbar, focus ring and
              // scroll-into-view all expect to be the scrolling one.
              style={{ minHeight: size.editable, height: "auto" }}
            />
          </EditorContainer>
        </Plate>
      </div>
      </div>
    );
  }
);

export default RichTextEditor;
