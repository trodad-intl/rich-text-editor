import type { AnyPlatePlugin } from "platejs/react";

import { AlignKit } from "./components/align-kit";
import { BasicBlocksKit } from "./components/basic-blocks-kit";
import { BasicMarksKit } from "./components/basic-marks-kit";
import { ClipboardPicturePlugin } from "./components/clipboard-picture-plugin";
import { FontKit } from "./components/font-kit";
import { indentKit } from "./components/indent-kit";
import { LineHeightKit } from "./components/line-height-kit";
import { LinkKit } from "./components/link-kit";
import { ListKit } from "./components/list-classic-kit";
import { MediaKit } from "./components/media-kit";
import { TableKit } from "./components/table-kit";
import { assemblePlugins, type BuildPluginsOptions, type PasteMode, type PluginKits } from "./plugin-set";

export type { BuildPluginsOptions, PasteMode } from "./plugin-set";

/** The editor's kits: the shared configuration plus components, shortcuts and UI. */
const EDITOR_KITS: PluginKits<AnyPlatePlugin> = {
  basicBlocks: BasicBlocksKit,
  basicMarks: BasicMarksKit,
  list: ListKit,
  media: MediaKit,
  // When the clipboard's HTML only NAMES a picture but the clipboard itself
  // carries its bytes, use the bytes. Narrowly: see lib/clipboard-picture.ts.
  pasteEvents: [ClipboardPicturePlugin],
  table: TableKit,
  link: LinkKit,
  indent: indentKit,
  font: FontKit,
  align: AlignKit,
  lineHeight: LineHeightKit,
};

/**
 * The editor's plugin set. The order and every plugin without a component are
 * decided in src/plugin-set.ts, which the headless entry builds from too, with
 * the React-free kits of components/base-kits.ts in place of these.
 *
 * Kept in its own module so the round-trip tests can build the exact same set
 * without rendering React.
 */
export function buildPlugins(pasteMode: PasteMode = "clean", options: BuildPluginsOptions = {}) {
  return assemblePlugins(EDITOR_KITS, pasteMode, options);
}
