"use client";

import {
  TableCellHeaderPlugin,
  TableCellPlugin,
  TablePlugin,
  TableRowPlugin,
} from "@platejs/table/react";

import {
  TableCellElement,
  TableCellHeaderElement,
  TableElement,
  TableRowElement,
} from "./ui/table-node";
import { TABLE_CELL_CONFIG, TABLE_CONFIG, TABLE_ROW_CONFIG } from "./base-kits";

export const TableKit = [
  TablePlugin.withComponent(TableElement).configure(TABLE_CONFIG),
  TableRowPlugin.withComponent(TableRowElement).configure(TABLE_ROW_CONFIG),
  TableCellPlugin.withComponent(TableCellElement).configure(TABLE_CELL_CONFIG),
  TableCellHeaderPlugin.withComponent(TableCellHeaderElement).configure(TABLE_CELL_CONFIG),
];
