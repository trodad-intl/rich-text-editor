"use client";

import {
  FontBackgroundColorPlugin,
  FontColorPlugin,
  FontFamilyPlugin,
  FontSizePlugin,
} from "@platejs/basic-styles/react";

import { FONT_COLOR_CONFIG, FONT_CONFIG } from "./base-kits";

export const FontKit = [
  FontColorPlugin.configure(FONT_COLOR_CONFIG),
  FontBackgroundColorPlugin.configure(FONT_CONFIG),
  FontSizePlugin.configure(FONT_CONFIG),
  FontFamilyPlugin.configure(FONT_CONFIG),
];
