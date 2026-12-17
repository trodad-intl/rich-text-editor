/**
 * The editor's plugin kits without React.
 *
 * Every setting that decides what a document BECOMES — the parsers, the node
 * props a plugin injects, plugin options and rules — is declared once, here,
 * and used twice: by the editor's kits (`*-kit.tsx`, which add components,
 * keyboard shortcuts and floating UI on top) and by the Base kits below, which
 * the headless entry runs. Both lists are put in order by `assemblePlugins`
 * (src/plugin-set.ts), so the editor and the headless converter load the same
 * plugins, configured the same way, in the same order.
 *
 * Nothing in this file may import React or a `/react` subpath: the headless
 * entry is bundled for engines that have neither. tests/unit/plugin-parity.test.ts
 * checks the two plugin lists against each other.
 */
import {
  BaseBlockquotePlugin,
  BaseBoldPlugin,
  BaseCodePlugin,
  BaseH1Plugin,
  BaseH2Plugin,
  BaseH3Plugin,
  BaseH4Plugin,
  BaseH5Plugin,
  BaseH6Plugin,
  BaseHighlightPlugin,
  BaseHorizontalRulePlugin,
  BaseItalicPlugin,
  BaseKbdPlugin,
  BaseStrikethroughPlugin,
  BaseSubscriptPlugin,
  BaseSuperscriptPlugin,
  BaseUnderlinePlugin,
} from "@platejs/basic-nodes";
import {
  BaseFontBackgroundColorPlugin,
  BaseFontColorPlugin,
  BaseFontFamilyPlugin,
  BaseFontSizePlugin,
  BaseLineHeightPlugin,
  BaseTextAlignPlugin,
} from "@platejs/basic-styles";
import { BaseCaptionPlugin } from "@platejs/caption";
import { BaseIndentPlugin } from "@platejs/indent";
import { BaseLinkPlugin } from "@platejs/link";
import {
  BaseBulletedListPlugin,
  BaseListItemContentPlugin,
  BaseListItemPlugin,
  BaseListPlugin,
  BaseNumberedListPlugin,
  BaseTaskListPlugin,
} from "@platejs/list-classic";
import { BaseImagePlugin, BasePlaceholderPlugin } from "@platejs/media";
import {
  BaseTableCellHeaderPlugin,
  BaseTableCellPlugin,
  BaseTablePlugin,
  BaseTableRowPlugin,
} from "@platejs/table";
import { BaseParagraphPlugin, KEYS } from "platejs";

import { authoredListParsers } from "../lib/list-parsers";
import { tableCellParsers, tableRowHeightParsers, tableWidthParsers } from "../lib/table-parsers";
import type { PluginKits } from "../plugin-set";

// ---------------------------------------------------------------------------
// Shared configuration
// ---------------------------------------------------------------------------

/** H1–H6: Enter on an empty heading turns it back into a paragraph. */
export const HEADING_CONFIG = { rules: { break: { empty: "reset" as const } } };

export const ALIGN_CONFIG = {
  inject: {
    nodeProps: {
      defaultNodeValue: "start",
      nodeKey: "align",
      styleKey: "textAlign" as const,
      validNodeValues: ["start", "left", "center", "right", "end", "justify"],
    },
    targetPlugins: [...KEYS.heading, KEYS.p, KEYS.img, KEYS.mediaEmbed],
  },
};

const FONT_TARGETS = { targetPlugins: [...KEYS.heading, KEYS.p] };

/** Background colour, size and family. */
export const FONT_CONFIG = { inject: FONT_TARGETS };

export const FONT_COLOR_CONFIG = {
  inject: { ...FONT_TARGETS, nodeProps: { defaultNodeValue: "black" } },
};

export const LINE_HEIGHT_CONFIG = {
  inject: {
    nodeProps: {
      // Both gates are off, and neither is an oversight.
      //
      // A node now carries the CSS ratio a line gap WORKS OUT TO — `1.5` on
      // Calibri is stored as `1.8` — so a list of five permitted values would
      // reject nearly every one of them. Plate's `pluginInjectNodeProps`
      // refuses to inject a value that is not in `validNodeValues`, so the
      // paragraph would simply be drawn with no `line-height` at all.
      //
      // `defaultNodeValue` is the same trap one step along: Plate ALSO skips
      // the injection when a value equals it, so declaring 1.5 there meant a
      // paragraph set to exactly 1.5 was drawn with nothing. Outside a table
      // that hid, because the editable's own `leading-normal` is 1.5 too;
      // inside a cell `leading-[normal]` is CSS `normal`, so it did not.
      // `configure` MERGES, so leaving the field out keeps
      // BaseLineHeightPlugin's own 1.5 — it has to be overridden with a value
      // no ratio can equal.
      defaultNodeValue: null as unknown as number,
      validNodeValues: undefined,
    },
    targetPlugins: [...KEYS.heading, KEYS.p],
  },
};

/** One indent level as the editor draws it, in px. See `indentConfig`. */
export const DEFAULT_INDENT_STEP = 48;

/**
 * The indent plugin, drawing one level `step` px wide.
 *
 * `step` changes only what the EDITOR draws. A document stores the level as a
 * count (`indent: 2`), and the HTML serializer keeps writing 36pt a level
 * whatever the step, because the docx round trip reads a level back as that.
 * A host that prints the JSON with its own renderer passes that renderer's
 * step, so the screen and the paper agree.
 */
export const indentConfig = (step: number = DEFAULT_INDENT_STEP) => ({
  inject: {
    targetPlugins: [
      ...KEYS.heading,
      KEYS.p,
      KEYS.blockquote,
      KEYS.codeBlock,
      KEYS.toggle,
      KEYS.img,
    ],
  },
  options: {
    /**
     * One indent level, in px — by default the SERIALIZER's number.
     *
     * `blockStyle` writes `margin-left: indent * 36pt` (lib/html-serializer.ts),
     * which is 48px: half an inch, Word's indent step and the editable's
     * `tab-size`. On that grid a tab in an indented line lands on the stop
     * Word puts it on; at 40px it landed 40px further along. This is only
     * what the editor DRAWS, and at 24 it drew every indent a little under
     * two-thirds of the width the same document printed at.
     */
    offset: step,
  },
});

// Only IMAGES are enabled. The embed / video / audio / file plugins are
// deliberately absent — none of them can survive serialization to the HTML
// that PDF renderers and print pages consume. See components/media-kit.tsx.
export const IMAGE_CONFIG = { options: { disableUploadInsert: true } };
export const CAPTION_CONFIG = { options: { query: { allow: [KEYS.img] } } };

/** Bulleted and numbered lists keep the marker and start they declared. */
export const LIST_CONFIG = { parsers: authoredListParsers };

export const TABLE_CONFIG = { parsers: tableWidthParsers };
export const TABLE_ROW_CONFIG = { parsers: tableRowHeightParsers };
export const TABLE_CELL_CONFIG = { parsers: tableCellParsers };

// ---------------------------------------------------------------------------
// Base kits: the same plugins with no components, shortcuts or UI
// ---------------------------------------------------------------------------

export const BASE_KITS: PluginKits = {
  basicBlocks: [
    BaseParagraphPlugin,
    BaseH1Plugin.configure(HEADING_CONFIG),
    BaseH2Plugin.configure(HEADING_CONFIG),
    BaseH3Plugin.configure(HEADING_CONFIG),
    BaseH4Plugin.configure(HEADING_CONFIG),
    BaseH5Plugin.configure(HEADING_CONFIG),
    BaseH6Plugin.configure(HEADING_CONFIG),
    BaseBlockquotePlugin,
    BaseHorizontalRulePlugin,
  ],
  basicMarks: [
    BaseBoldPlugin,
    BaseItalicPlugin,
    BaseUnderlinePlugin,
    BaseCodePlugin,
    BaseStrikethroughPlugin,
    BaseSubscriptPlugin,
    BaseSuperscriptPlugin,
    BaseHighlightPlugin,
    BaseKbdPlugin,
  ],
  list: [
    // Nested in the order the editor's ListPlugin nests them, so the two
    // resolve to the same plugin order.
    BaseListPlugin.configure({
      plugins: [
        BaseBulletedListPlugin,
        BaseTaskListPlugin,
        BaseNumberedListPlugin,
        BaseListItemPlugin,
        BaseListItemContentPlugin,
      ],
    } as never),
    BaseListItemPlugin,
    BaseListItemContentPlugin,
    BaseBulletedListPlugin.configure(LIST_CONFIG),
    BaseNumberedListPlugin.configure(LIST_CONFIG),
    BaseTaskListPlugin,
    BaseListItemPlugin,
  ],
  media: [
    BaseImagePlugin.configure(IMAGE_CONFIG),
    BasePlaceholderPlugin,
    BaseCaptionPlugin.configure(CAPTION_CONFIG),
  ],
  // The clipboard-picture handler reads a paste EVENT's files, which only a
  // mounted editor receives. Nothing a headless conversion hands `insertData`
  // reaches it.
  pasteEvents: [],
  table: [
    BaseTablePlugin.configure(TABLE_CONFIG),
    BaseTableRowPlugin.configure(TABLE_ROW_CONFIG),
    BaseTableCellPlugin.configure(TABLE_CELL_CONFIG),
    BaseTableCellHeaderPlugin.configure(TABLE_CELL_CONFIG),
  ],
  link: [BaseLinkPlugin],
  indent: (step) => [BaseIndentPlugin.configure(indentConfig(step))],
  font: [
    BaseFontColorPlugin.configure(FONT_COLOR_CONFIG),
    BaseFontBackgroundColorPlugin.configure(FONT_CONFIG),
    BaseFontSizePlugin.configure(FONT_CONFIG),
    BaseFontFamilyPlugin.configure(FONT_CONFIG),
  ],
  align: [BaseTextAlignPlugin.configure(ALIGN_CONFIG)],
  lineHeight: [BaseLineHeightPlugin.configure(LINE_HEIGHT_CONFIG)],
};
