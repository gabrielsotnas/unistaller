// Grouping of leftovers for the review step: registry first, then folders and files (as Revo shows them).
import type { Leftover } from "./api";

export type GroupKey = "registry" | "files";
export interface LeftoverGroup { key: GroupKey; items: Leftover[]; selected: number; bytes: number }

/** Items below this confidence stay hidden until the user asks to see them. */
export const LOW_CONFIDENCE = 40;

const groupOrder: GroupKey[] = ["registry", "files"];

export const groupOf = (l: Leftover): GroupKey => (l.kind === "key" || l.kind === "value" ? "registry" : "files");
const isVisible = (l: Leftover, showAll: boolean) => showAll || l.confidence >= LOW_CONFIDENCE;

export function groupLeftovers(items: Leftover[], showAll: boolean): LeftoverGroup[] {
  return groupOrder
    .map((key) => {
      const xs = items.filter((l) => groupOf(l) === key && isVisible(l, showAll));
      return { key, items: xs, selected: xs.filter((l) => l.selected).length, bytes: xs.reduce((s, l) => s + l.sizeBytes, 0) };
    })
    .filter((g) => g.items.length > 0);
}

/** Selects or clears every visible item of one group; returns a new array. */
export function setGroup(items: Leftover[], key: GroupKey, on: boolean, showAll: boolean): Leftover[] {
  return items.map((l) => (groupOf(l) === key && isVisible(l, showAll) ? { ...l, selected: on } : l));
}
