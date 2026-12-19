import { describe, expect, it } from "vitest";
import type { Leftover } from "./api";
import { groupLeftovers, setGroup } from "./leftovers";

const l = (id: string, kind: Leftover["kind"], confidence = 80, sizeBytes = 0, selected = true): Leftover => ({
  id, kind, path: `C:\\x\\${id}`, sizeBytes, confidence, reasons: [], selected,
});

describe("groupLeftovers", () => {
  it("puts keys and values in registry and folders and files in files, registry first", () => {
    const g = groupLeftovers([l("f", "folder"), l("k", "key"), l("v", "value"), l("a", "file")], true);
    expect(g.map((x) => x.key)).toEqual(["registry", "files"]);
    expect(g[0].items.map((i) => i.id)).toEqual(["k", "v"]);
    expect(g[1].items.map((i) => i.id)).toEqual(["f", "a"]);
  });

  it("omits empty groups", () => {
    expect(groupLeftovers([l("k", "key")], true).map((x) => x.key)).toEqual(["registry"]);
    expect(groupLeftovers([], true)).toEqual([]);
  });

  it("hides low confidence items unless showAll", () => {
    const items = [l("k", "key", 30), l("f", "folder", 90)];
    expect(groupLeftovers(items, false).map((x) => x.key)).toEqual(["files"]);
    expect(groupLeftovers(items, true)).toHaveLength(2);
  });

  it("counts selected and sums bytes of the visible items", () => {
    const g = groupLeftovers([l("a", "folder", 80, 100), l("b", "file", 80, 50, false), l("c", "file", 10, 999)], false);
    expect(g[0]).toMatchObject({ selected: 1, bytes: 150 });
    expect(g[0].items).toHaveLength(2);
  });
});

describe("setGroup", () => {
  it("affects only visible items of that group", () => {
    const items = [l("k", "key", 80, 0, false), l("lo", "key", 20, 0, false), l("f", "folder", 80, 0, false)];
    const out = setGroup(items, "registry", true, false);
    expect(out.map((i) => [i.id, i.selected])).toEqual([["k", true], ["lo", false], ["f", false]]);
    expect(items[0].selected).toBe(false);
  });

  it("deselects the whole group when showAll", () => {
    const out = setGroup([l("k", "key", 80), l("lo", "value", 20)], "registry", false, true);
    expect(out.every((i) => !i.selected)).toBe(true);
  });
});
