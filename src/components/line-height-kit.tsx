"use client";

import { LineHeightPlugin } from "@platejs/basic-styles/react";

import { LINE_HEIGHT_CONFIG } from "./base-kits";

/**
 * The line gaps the control OFFERS, in Word's and LibreOffice's sense: a
 * multiple of the font's natural line. See lib/line-gap.ts.
 */
export const LINE_GAPS = [1, 1.2, 1.5, 2, 3] as const;

/** What the control shows for a paragraph that states no gap of its own. */
export const DEFAULT_LINE_GAP = 1.5;

/** Why neither of the plugin's value gates is used: see `LINE_HEIGHT_CONFIG`. */
export const LineHeightKit = [LineHeightPlugin.configure(LINE_HEIGHT_CONFIG)];
