import { describe, expect, it } from "vitest";

import type { ResultFlight, SectorCounts } from "@/lib/dynamicRad";
import {
  binWidth,
  breakdown,
  categoryKeys,
  deltas,
  distribution,
  histogram,
  operatorOf,
  quantile,
  sortBreakdown,
  sumSectors,
} from "@/lib/dynamicRadFlights";

const flight = (flight_id: string, origin: string, base: number | null, edited: number | null, more: Partial<ResultFlight> = {}): ResultFlight => ({
  flight_id, origin, destination: "EDDF", eobt: "2026-12-13T06:40:00+00:00", groups: ["A"], rules: ["LF1"], new_route: true,
  base_nm: base, edited_nm: edited, base_flown_nm: base, edited_flown_nm: edited, ...more,
});

describe("distribution", () => {
  it("gives the quartiles and the high percentiles between two values", () => {
    const got = distribution([40, 10, 30, 20, 0])!;
    expect([got.n, got.sum, got.mean, got.min, got.q1, got.median, got.q3, got.max]).toEqual([5, 100, 20, 0, 10, 20, 30, 40]);
    expect([got.p90, got.p95, got.p99].map((value) => Number(value.toFixed(2)))).toEqual([36, 38, 39.6]);
    expect(quantile([1, 2], 0.5)).toBe(1.5);
    expect(distribution([7])).toMatchObject({ q1: 7, median: 7, p99: 7 });
    expect(distribution([])).toBeNull();
  });

  it("puts shorter and longer routes into bins of a round width that meet at zero", () => {
    expect([binWidth(100, 24), binWidth(31, 10), binWidth(0, 10), binWidth(0.4, 4)]).toEqual([5, 5, 1, 0.1]);
    const bins = histogram([-12, -1, 0, 0, 3, 9, 10, 26], 4);
    expect(bins.map((bin) => [bin.from, bin.to, bin.count])).toEqual([[-20, -10, 1], [-10, 0, 3], [0, 10, 2], [10, 20, 1], [20, 30, 1]]);
    expect(histogram([0, 0])).toEqual([{ from: 0, to: 1, count: 2 }]);
    expect(histogram([])).toEqual([]);
  });
});

describe("breakdown", () => {
  const callsigns = new Map([["1", "AFR12"], ["2", "AFR99"], ["3", "GABCD"]]);
  const flights = [
    flight("1", "LFPG", 100, 130),
    flight("2", "LFPG", 100, 90, { rules: ["LF1", "LF2"], eobt: "2026-12-13T07:05:00+00:00" }),
    flight("3", "EGLL", 100, null, { groups: ["B", "C"] }),
    flight("4", "EGLL", 50, 50),
  ];

  it("names the groups of a flight", () => {
    expect(categoryKeys(flights[0], "pair", callsigns)).toEqual(["LFPG to EDDF"]);
    expect(categoryKeys(flights[0], "hour", callsigns)).toEqual(["06:00"]);
    expect(categoryKeys(flights[1], "rule", callsigns)).toEqual(["LF1", "LF2"]);
    expect(categoryKeys(flights[2], "reason", callsigns)).toEqual(["B", "C"]);
    expect([operatorOf("AFR12"), operatorOf("GABCD"), operatorOf(undefined)]).toEqual(["AFR", "", ""]);
    expect(categoryKeys(flights[3], "operator", callsigns)).toEqual(["other"]);
  });

  it("adds up the extra distance of each group; a flight without a route after the edits has none", () => {
    const rows = sortBreakdown(breakdown(flights, "origin", callsigns), { by: "total", descending: true });
    expect(rows.map((row) => [row.key, row.flights, row.compared, row.longer, row.shorter, row.total, row.mean, row.worst])).toEqual([
      ["LFPG", 2, 2, 1, 1, 20, 10, 30],
      ["EGLL", 2, 1, 0, 0, 0, 0, 0],
    ]);
    expect(deltas(flights)).toEqual([30, -10, 0]);
  });

  it("counts a flight under each of its rules, and sorts groups without a value last", () => {
    const rows = breakdown([...flights, flight("5", "LEMD", null, null, { rules: ["LF9"] })], "rule", callsigns);
    expect(sortBreakdown(rows, { by: "mean", descending: false }).map((row) => [row.key, row.flights, row.mean])).toEqual([
      ["LF2", 1, -10],
      ["LF1", 4, 20 / 3],
      ["LF9", 1, null],
    ]);
    expect(sortBreakdown(rows, { by: "key", descending: true }).map((row) => row.key)).toEqual(["LF9", "LF2", "LF1"]);
  });
});

describe("sectors together", () => {
  it("adds the counts slot by slot, and is open when one of them is", () => {
    const sector = (id: string, base: number[][], edited: number[][] | undefined, open: number[]): SectorCounts => ({
      sector_id: id, open_samples: open, base, edited, min_fl: 0, max_fl: 660,
    });
    const got = sumSectors([sector("A", [[1, 0], [2, 1]], [[1, 0], [3, 1]], [15, 15]), sector("B", [[4, 4], [0, 0]], undefined, [15, 0])], 2, 2);
    expect(got.base).toEqual([[5, 4], [2, 1]]);
    expect(got.edited).toEqual([[5, 4], [3, 1]]); // a sector without a comparison counts as unchanged
    expect(got.open_samples).toEqual([15, 15]);
    expect(sumSectors([sector("B", [[4]], undefined, [15])], 1, 1).edited).toBeUndefined();
  });
});
