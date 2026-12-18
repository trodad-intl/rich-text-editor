"use client";

import { IndentPlugin } from "@platejs/indent/react";

import { DEFAULT_INDENT_STEP, indentConfig } from "./base-kits";

export { DEFAULT_INDENT_STEP };

/** The indent plugin, drawing one level `step` px wide. See `indentConfig`. */
export const indentKit = (step: number = DEFAULT_INDENT_STEP) => [IndentPlugin.configure(indentConfig(step))];

export const IndentKit = indentKit();
