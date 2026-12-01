import { describe, expect, it } from "vitest";
import { latestPerItem } from "./latest-per-item";

type Row = { item_id: string | null; at: string; cost: number };
const at = (r: Row) => r.at;

describe("latestPerItem", () => {
  it("keeps only the newest row per item, so repeated runs don't double totals", () => {
    const rows: Row[] = [
      { item_id: "a", at: "2026-12-01T10:00:00Z", cost: 100 },
      { item_id: "b", at: "2026-12-01T10:00:00Z", cost: 50 },
      { item_id: "a", at: "2026-12-01T11:00:00Z", cost: 120 },
      { item_id: "b", at: "2026-12-01T11:00:00Z", cost: 55 },
    ];
    const latest = latestPerItem(rows, at);
    expect(latest).toHaveLength(2);
    expect(latest.reduce((s, r) => s + r.cost, 0)).toBe(175);
  });

  it("is independent of input order", () => {
    const rows: Row[] = [
      { item_id: "a", at: "2026-12-01T11:00:00Z", cost: 2 },
      { item_id: "a", at: "2026-12-01T09:00:00Z", cost: 1 },
    ];
    expect(latestPerItem(rows, at)[0].cost).toBe(2);
    expect(latestPerItem([...rows].reverse(), at)[0].cost).toBe(2);
  });

  it("drops rows whose item was deleted (item_id null) and sorts newest first", () => {
    const rows: Row[] = [
      { item_id: null, at: "2026-12-01T12:00:00Z", cost: 9 },
      { item_id: "a", at: "2026-12-01T09:00:00Z", cost: 1 },
      { item_id: "b", at: "2026-12-01T10:00:00Z", cost: 1 },
    ];
    expect(latestPerItem(rows, at).map((r) => r.item_id)).toEqual(["b", "a"]);
  });
});
