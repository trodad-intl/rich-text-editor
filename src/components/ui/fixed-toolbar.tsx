"use client";

import { cn } from "../../lib/utils";

import { Toolbar } from "./toolbar";

/**
 * Sticky at `--rte-sticky-top` rather than `top-0`: Bootstrap's `.top-0` is
 * `top: 0 !important`, and the Bootstrap-hardened stylesheet keeps the editor's
 * colliding classes `!important` too, so no inline `top` could ever move a
 * toolbar that used it. The editor sets the variable from `stickyTop`.
 */
export function FixedToolbar(props: React.ComponentProps<typeof Toolbar>) {
  return (
    <Toolbar
      {...props}
      className={cn(
        "scrollbar-hide border-b-border bg-background/95 supports-backdrop-blur:bg-background/60 sticky top-[var(--rte-sticky-top,0px)] left-0 z-10 w-full justify-between overflow-x-auto rounded-t-lg border-b p-1 backdrop-blur-sm",
        props.className
      )}
    />
  );
}
