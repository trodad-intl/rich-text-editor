"use client";

import { IndentPlugin } from "@platejs/indent/react";
import { KEYS } from "platejs";

/** One indent level as the editor draws it, in px. See `indentKit`. */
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
export const indentKit = (step: number = DEFAULT_INDENT_STEP) => [
  IndentPlugin.configure({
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
  }),
];

export const IndentKit = indentKit();
