/**
 * `@trodad/rich-text-editor/print` — the print helper on its own.
 *
 * `fitTablesToPage` is a few hundred lines of DOM code, but from the main
 * entry it arrives with the whole editor: a page that only prints a stored
 * document took on the editor's React, Plate and Radix bundle to call it.
 * This entry has no dependencies at all.
 */
export { fitTablesToPage, type FitTablesOptions } from "./print/fit-tables-to-page";
