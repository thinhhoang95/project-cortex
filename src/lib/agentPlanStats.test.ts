import { describe, expect, it } from "vitest";

import {
  binRangeDurationMinutes,
  binRangeToClockLabel,
  delayBucketIndex,
  normalizeBinRange,
  parseBinRange,
  rateCutFraction,
  summarizeDelays,
  summarizeHotspotChanges,
  summarizeRewardHistory,
  unionBinRanges,
  thinSeries,
} from "./agentPlanStats";

describe("delay summaries", () => {
  it("puts boundary values in the lower class", () => {
    expect(delayBucketIndex(15)).toBe(0);
    expect(delayBucketIndex(16)).toBe(1);
    expect(delayBucketIndex(60)).toBe(2);
    expect(delayBucketIndex(61)).toBe(3);
  });

  it("computes statistics over delayed flights only", () => {
    const summary = summarizeDelays([0, 10, 20, 40, 90]);
    expect(summary.flightCount).toBe(5);
    expect(summary.delayedCount).toBe(4);
    expect(summary.totalMinutes).toBe(160);
    expect(summary.meanMinutes).toBe(40);
    expect(summary.medianMinutes).toBe(30);
    expect(summary.maxMinutes).toBe(90);
    expect(summary.buckets).toEqual([1, 1, 1, 1]);
  });

  it("returns nulls when nothing is delayed", () => {
    const summary = summarizeDelays([0, 0]);
    expect(summary.delayedCount).toBe(0);
    expect(summary.meanMinutes).toBeNull();
    expect(summary.maxMinutes).toBeNull();
  });
});

describe("bin ranges", () => {
  it("parses bin windows with or without a hotspot prefix", () => {
    expect(parseBinRange("49-49")).toEqual({ startBin: 49, endBin: 49 });
    expect(parseBinRange("H:LFMGG:45-49")).toEqual({ startBin: 45, endBin: 49 });
    expect(parseBinRange("12:00-13:00")).toBeNull();
    expect(parseBinRange("LFMGG")).toBeNull();
  });

  it("treats the end bin as inclusive", () => {
    const range = normalizeBinRange(48, 51);
    expect(binRangeToClockLabel(range, 15)).toBe("12:00–13:00");
    expect(binRangeDurationMinutes(range, 15)).toBe(60);
    expect(binRangeToClockLabel({ startBin: 95, endBin: 95 }, 15)).toBe("23:45–24:00");
  });

  it("needs a bin size", () => {
    expect(binRangeToClockLabel({ startBin: 1, endBin: 2 }, null)).toBeNull();
    expect(normalizeBinRange(null, 3)).toBeNull();
  });

  it("covers all ranges with a union", () => {
    expect(
      unionBinRanges([{ startBin: 48, endBin: 51 }, null, { startBin: 23, endBin: 27 }]),
    ).toEqual({ startBin: 23, endBin: 51 });
    expect(unionBinRanges([])).toBeNull();
  });
});

describe("rateCutFraction", () => {
  it("returns the removed share of the baseline rate", () => {
    expect(rateCutFraction(8, 6)).toBeCloseTo(0.25);
    expect(rateCutFraction(7, 0)).toBe(1);
    expect(rateCutFraction(0, 0)).toBeNull();
    expect(rateCutFraction(null, 2)).toBeNull();
  });
});

describe("summarizeHotspotChanges", () => {
  it("adds up resolved and new overload bins", () => {
    const totals = summarizeHotspotChanges([
      {
        traffic_volume_id: "A",
        new_hotspot_bin_count: 0,
        extinguished_hotspot_bin_count: 3,
        net_hotspot_bin_delta: -3,
        new_hotspot_segment_count: 0,
        extinguished_hotspot_segment_count: 1,
      },
      {
        traffic_volume_id: "B",
        new_hotspot_bin_count: 2,
        extinguished_hotspot_bin_count: 1,
        net_hotspot_bin_delta: 1,
        new_hotspot_segment_count: 1,
        extinguished_hotspot_segment_count: 1,
      },
    ]);
    expect(totals).toEqual({
      resolvedBins: 4,
      newBins: 2,
      netBins: -2,
      resolvedSegments: 2,
      newSegments: 1,
      tvsRelieved: 1,
      tvsWorsened: 1,
    });
  });

  it("returns null without a summary", () => {
    expect(summarizeHotspotChanges(undefined)).toBeNull();
  });
});

describe("summarizeRewardHistory", () => {
  it("keeps one point per improvement and extends to the last sample", () => {
    const summary = summarizeRewardHistory([
      { ts_iso: "2026-06-06T09:00:00+00:00", best_total_improvement: 100 },
      { ts_iso: "2026-06-06T09:05:00+00:00", best_total_improvement: 100 },
      { ts_iso: "2026-06-06T09:10:00+00:00", best_total_improvement: 150 },
      { ts_iso: "2026-06-06T09:20:00+00:00", best_total_improvement: 150.0000000001 },
      { ts_iso: "2026-06-06T09:30:00+00:00", best_total_improvement: 180 },
      { ts_iso: "2026-06-06T09:40:00+00:00", best_total_improvement: 180 },
    ]);
    expect(summary).not.toBeNull();
    expect(summary!.points.map((p) => [p.elapsedMinutes, p.value])).toEqual([
      [0, 100],
      [10, 150],
      [30, 180],
      [40, 180],
    ]);
    expect(summary!.improvementCount).toBe(2);
    expect(summary!.durationMinutes).toBe(40);
    expect(summary!.minutesSinceLastImprovement).toBe(10);
    expect(summary!.lastGain).toBe(30);
    expect(summary!.latestValue).toBe(180);
  });

  it("returns null for an empty history", () => {
    expect(summarizeRewardHistory([])).toBeNull();
    expect(summarizeRewardHistory([{ ts_iso: "bad", best_total_improvement: 1 }])).toBeNull();
  });
});

describe("thinSeries", () => {
  it("keeps the ends and every extreme of a long series", () => {
    const values = Array.from({ length: 50000 }, (_, i) => (i === 12345 ? 900 : i === 40001 ? -900 : i % 7));
    const points = values.map((value, index) => ({ index, value }));
    const thin = thinSeries(points, (point) => point.value);
    expect(thin.length).toBeLessThanOrEqual(2001);
    expect(thin[0].index).toBe(0);
    expect(thin[thin.length - 1].index).toBe(49999);
    expect(thin.map((point) => point.index)).toEqual(expect.arrayContaining([12345, 40001]));
    expect(thinSeries(points.slice(0, 2000), (point) => point.value)).toHaveLength(2000);
  });
});
