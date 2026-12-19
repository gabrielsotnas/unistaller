import { describe, expect, test } from "vitest";
import { applyFilters, facets, emptyFilters, type Filters } from "./filters";
import type { App } from "./api";

const NOW = new Date(2026, 11, 18).getTime(); // 18/12/2026
const MB = 1024 * 1024;

const app = (id: string, publisher: string | null, installDate: string | null, sizeBytes: number | null, kind = "win32"): App =>
  ({ id, name: id, publisher, installDate, sizeBytes, kind } as App);

const apps: App[] = [
  app("Bitdefender", "Bitdefender", "20230105", 900 * MB),            // old, 100 MB–1 GB
  app("Chrome", "Google LLC", "20261215", 500 * MB),                  // 3 days ago
  app("Drive", "Google LLC", "20250101", 2048 * MB),                  // old, > 1 GB
  app("Teams", "Microsoft Corporation", "20261210", 5 * MB, "store"), // 8 days ago, < 10 MB
  app("Sem data", "Mozilla", null, null),
];

const f = (over: Partial<Filters>): Filters => ({ ...emptyFilters, ...over });
const count = <T extends { value: string; count: number }>(list: T[], v: string) => list.find((x) => x.value === v)?.count;

describe("applyFilters", () => {
  test("combines every active filter", () => {
    expect(applyFilters(apps, f({ date: "7", publisher: "Google LLC" }), NOW).map((a) => a.id)).toEqual(["Chrome"]);
  });

  test("search matches name or publisher", () => {
    expect(applyFilters(apps, f({ q: "google" }), NOW).map((a) => a.id)).toEqual(["Chrome", "Drive"]);
  });
});

describe("facets", () => {
  test("last 7 days leaves Bitdefender with zero programs", () => {
    const pubs = facets(apps, f({ date: "7" }), NOW).publisher;
    expect(count(pubs, "Bitdefender")).toBe(0);
    expect(count(pubs, "Google LLC")).toBe(1);
  });

  test("a publisher limits the date options to its own programs", () => {
    const date = facets(apps, f({ publisher: "Bitdefender" }), NOW).date;
    expect(count(date, "7")).toBe(0);
    expect(count(date, "old")).toBe(1);
  });

  test("a facet ignores its own selection so other values stay reachable", () => {
    expect(count(facets(apps, f({ date: "7" }), NOW).date, "old")).toBe(2);
  });

  test("'any' counts everything that passes the other filters", () => {
    const size = facets(apps, f({ publisher: "Google LLC" }), NOW).size;
    expect(count(size, "any")).toBe(2);
    expect(count(size, "huge")).toBe(1);
    expect(count(size, "small")).toBe(0);
  });

  test("type counts follow the other filters", () => {
    expect(facets(apps, f({ date: "30" }), NOW).kind).toEqual({ all: 2, win32: 1, store: 1 });
  });

  test("search narrows every facet", () => {
    const pubs = facets(apps, f({ q: "chrome" }), NOW).publisher;
    expect(pubs.filter((p) => p.count > 0).map((p) => p.value)).toEqual(["Google LLC"]);
  });

  test("'last 7 days' counts calendar days, whatever the time of day", () => {
    const afternoon = new Date(2026, 11, 18, 17, 30).getTime();
    const weekAgo = [app("X", "P", "20261211", 1)];
    expect(applyFilters(weekAgo, f({ date: "7" }), afternoon)).toHaveLength(1);
    expect(applyFilters([app("Y", "P", "20261210", 1)], f({ date: "7" }), afternoon)).toHaveLength(0);
  });

  test("options keep their display order, starting with 'any'", () => {
    const fc = facets(apps, emptyFilters, NOW);
    expect(fc.date.map((d) => d.value)).toEqual(["any", "7", "30", "365", "old", "unknown"]);
    expect(fc.size.map((s) => s.value)).toEqual(["any", "huge", "big", "mid", "small", "unknown"]);
  });

  test("unknown size and date are their own options", () => {
    const fc = facets(apps, emptyFilters, NOW);
    expect(count(fc.size, "unknown")).toBe(1);
    expect(count(fc.date, "unknown")).toBe(1);
  });
});
