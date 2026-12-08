"use client";

import * as React from "react";

import type { NodeEntry, SlateEditor, TElement } from "platejs";

import { getListTypes, someList, toggleList } from "@platejs/list-classic";
import { useIndentTodoToolBarButton, useIndentTodoToolBarButtonState } from "@platejs/list/react";
import { List, ListOrdered, ListTodoIcon } from "lucide-react";
import { ElementApi, KEYS } from "platejs";
import { useEditorRef, useEditorSelector } from "platejs/react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";

import {
  ToolbarButton,
  ToolbarSplitButton,
  ToolbarSplitButtonPrimary,
  ToolbarSplitButtonSecondary,
} from "./toolbar";

/*
 * The editor's lists are classic `ul`/`ol` > `li` > `lic` trees
 * (`list-classic-kit`), with the marker on the list element as `listStyleType`.
 * These buttons have to drive THAT plugin. They once called the indent list's
 * `toggleList` (`@platejs/list`), which the editor does not register: a
 * selected paragraph got `indent` + `listStyleType` and came out indented with
 * no marker, like a Tab.
 */

type ListKind = typeof KEYS.ulClassic | typeof KEYS.olClassic;

/** The list a block sits in directly, if any. */
function listOf(editor: SlateEditor, at: number[]): NodeEntry<TElement> | undefined {
  const listTypes = getListTypes(editor);
  return editor.api.above<TElement>({
    at,
    match: (n) => ElementApi.isElement(n) && listTypes.includes(n.type),
  });
}

/** Each list the selected blocks sit in directly, once. */
function selectedLists(editor: SlateEditor): NodeEntry<TElement>[] {
  const lists = new Map<string, NodeEntry<TElement>>();
  for (const [, path] of editor.api.blocks({ mode: "lowest" })) {
    const list = listOf(editor, path);
    if (list) lists.set(list[1].join(), list);
  }
  return [...lists.values()];
}

/** Whether every selected block is already an item of a `type` list. */
function selectionIsList(editor: SlateEditor, type: string): boolean {
  const blocks = editor.api.blocks({ mode: "lowest" });
  return blocks.length > 0 && blocks.every(([, path]) => listOf(editor, path)?.[0].type === type);
}

/**
 * Make the selection a `kind` list and give it a marker: paragraphs become
 * items, a list of the other kind changes kind, and a list that already is one
 * keeps its items and only changes marker -- picking a marker never removes a
 * list. `null` takes a chosen marker off, back to the default cascade.
 */
function setListMarker(editor: SlateEditor, kind: ListKind, listStyleType: string | null) {
  const type = editor.getType(kind);
  if (!selectionIsList(editor, type)) toggleList(editor, { type });

  for (const [list, path] of selectedLists(editor)) {
    if (list.type !== type) continue;
    if (listStyleType) editor.tf.setNodes({ listStyleType }, { at: path });
    else editor.tf.unsetNodes("listStyleType", { at: path });
  }
}

/** The main button: a `kind` list on, or off when the selection already is one. */
function toggleListKind(editor: SlateEditor, kind: ListKind) {
  toggleList(editor, { type: editor.getType(kind) });
  editor.tf.focus();
}

const BULLETS = [
  { label: "Default", style: null, swatch: "size-2 rounded-full border border-current bg-current" },
  { label: "Circle", style: "circle", swatch: "size-2 rounded-full border border-current" },
  { label: "Square", style: "square", swatch: "size-2 border border-current bg-current" },
] as const;

const NUMBERS = [
  { label: "Decimal (1, 2, 3)", style: "decimal" },
  { label: "Lower Alpha (a, b, c)", style: "lower-alpha" },
  { label: "Upper Alpha (A, B, C)", style: "upper-alpha" },
  { label: "Lower Roman (i, ii, iii)", style: "lower-roman" },
  { label: "Upper Roman (I, II, III)", style: "upper-roman" },
] as const;

function ListToolbarButton({
  kind,
  icon,
  markers,
}: {
  kind: ListKind;
  icon: React.ReactNode;
  markers: readonly { label: string; style: string | null; swatch?: string }[];
}) {
  const editor = useEditorRef();
  const [open, setOpen] = React.useState(false);
  const pressed = useEditorSelector((editor) => someList(editor, editor.getType(kind)), [kind]);

  return (
    <ToolbarSplitButton pressed={open}>
      <ToolbarSplitButtonPrimary
        className="data-[state=on]:bg-accent data-[state=on]:text-accent-foreground"
        onClick={() => toggleListKind(editor, kind)}
        data-state={pressed ? "on" : "off"}
      >
        {icon}
      </ToolbarSplitButtonPrimary>

      <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
        <DropdownMenuTrigger asChild>
          <ToolbarSplitButtonSecondary />
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="start"
          alignOffset={-32}
          // Radix hands focus back to the trigger on close; put it back in the
          // document instead, so typing carries on in the list.
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            editor.tf.focus();
          }}
        >
          <DropdownMenuGroup>
            {markers.map(({ label, style, swatch }) => (
              <DropdownMenuItem key={label} onSelect={() => setListMarker(editor, kind, style)}>
                {swatch ? (
                  <div className="flex items-center gap-2">
                    <div className={swatch} />
                    {label}
                  </div>
                ) : (
                  label
                )}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </ToolbarSplitButton>
  );
}

export function BulletedListToolbarButton() {
  return <ListToolbarButton kind={KEYS.ulClassic} icon={<List className="size-3" />} markers={BULLETS} />;
}

export function NumberedListToolbarButton() {
  return (
    <ListToolbarButton kind={KEYS.olClassic} icon={<ListOrdered className="size-3" />} markers={NUMBERS} />
  );
}

export function TodoListToolbarButton(props: React.ComponentProps<typeof ToolbarButton>) {
  const state = useIndentTodoToolBarButtonState({ nodeType: "todo" });
  const { props: buttonProps } = useIndentTodoToolBarButton(state);

  return (
    <ToolbarButton {...props} {...buttonProps} tooltip="Todo">
      <ListTodoIcon />
    </ToolbarButton>
  );
}
