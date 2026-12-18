/**
 * The editor's plugins and the headless entry's are the same plugins.
 *
 * Both lists come out of `assemblePlugins` (src/plugin-set.ts); they differ only
 * in their kits — the editor's carry components, shortcuts and UI. This
 * resolves both on an editor and checks, plugin by plugin, that everything
 * that decides what a document becomes is identical: the order, the parsers,
 * the injected node props and clipboard passes, the rules and the base
 * plugin's options.
 */
import { createSlateEditor } from "platejs";
import { createPlateEditor } from "platejs/react";
import { describe, expect, it } from "vitest";
import { BASE_KITS } from "@/components/base-kits";
import { assemblePlugins, type PasteMode } from "@/plugin-set";
import { buildPlugins } from "@/plugins";

/**
 * Plugins only a mounted editor has: the clipboard-picture handler reads a
 * paste EVENT, and `eventEditor` is Plate's own React core plugin for DOM
 * events.
 */
const EDITOR_ONLY = new Set(["clipboardPicture", "eventEditor"]);

function editors(pasteMode: PasteMode) {
  return {
    editor: createPlateEditor({ plugins: buildPlugins(pasteMode) }) as any,
    headless: createSlateEditor({ plugins: assemblePlugins(BASE_KITS, pasteMode) as never[] }) as any,
  };
}

/**
 * A plugin setting with every function replaced by its source. Plate builds
 * some injected functions per editor (closures over it), so two editors never
 * share them by identity; the same source is the same behaviour.
 */
function comparable(value: unknown): unknown {
  if (typeof value === "function") return `function: ${String(value)}`;
  if (Array.isArray(value)) return value.map(comparable);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, comparable(inner)]));
  }
  return value;
}

const keysOf = (editor: any): string[] =>
  editor.meta.pluginList.map((plugin: any) => plugin.key).filter((key: string) => !EDITOR_ONLY.has(key));

describe.each(["clean", "faithful"] as const)("%s mode", (pasteMode) => {
  it("loads the same plugins in the same order", () => {
    const { editor, headless } = editors(pasteMode);
    expect(keysOf(headless)).toEqual(keysOf(editor));
  });

  it("configures every one of them the same way", () => {
    const { editor, headless } = editors(pasteMode);
    for (const key of keysOf(headless)) {
      const plugin = headless.getPlugin({ key });
      const twin = editor.getPlugin({ key });
      expect(comparable(plugin.parsers), key).toEqual(comparable(twin.parsers));
      expect(comparable(plugin.inject), key).toEqual(comparable(twin.inject));
      expect(comparable(plugin.rules), key).toEqual(comparable(twin.rules));
      for (const flag of ["type", "isElement", "isInline", "isLeaf", "isVoid", "isDecoration"]) {
        expect(plugin.node?.[flag], `${key}.node.${flag}`).toEqual(twin.node?.[flag]);
      }
      // The editor's plugins add options of their own for the UI; every option
      // the base plugin has must match.
      for (const [option, value] of Object.entries(plugin.options ?? {})) {
        expect(comparable(twin.options?.[option]), `${key}.${option}`).toEqual(comparable(value));
      }
    }
  });
});
