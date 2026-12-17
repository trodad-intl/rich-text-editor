"use client";

import {
  BulletedListPlugin,
  ListItemContentPlugin,
  ListItemPlugin,
  ListPlugin,
  NumberedListPlugin,
  TaskListPlugin,
} from "@platejs/list-classic/react";

import {
  BulletedListElement,
  ListItemElement,
  NumberedListElement,
  TaskListElement,
} from "./ui/list-classic-node";
import { LIST_CONFIG } from "./base-kits";

export const ListKit = [
  ListPlugin,
  ListItemPlugin,
  ListItemContentPlugin,
  BulletedListPlugin.configure({
    node: { component: BulletedListElement },
    ...LIST_CONFIG,
    shortcuts: { toggle: { keys: "mod+alt+5" } },
  }),
  NumberedListPlugin.configure({
    node: { component: NumberedListElement },
    ...LIST_CONFIG,
    shortcuts: { toggle: { keys: "mod+alt+6" } },
  }),
  TaskListPlugin.configure({
    node: { component: TaskListElement },
    shortcuts: { toggle: { keys: "mod+alt+7" } },
  }),
  ListItemPlugin.withComponent(ListItemElement),
];
