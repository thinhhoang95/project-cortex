// Operational summaries for the Agent Solutions dialog: delay distributions,
// regulation windows in clock time, hotspot changes and search progress.

import type { HotspotChangeSummary } from "@/lib/models";

export interface DelayBucket {
  key: string;
  label: string;
  /** Upper bound in minutes, inclusive. */
  max: number;
}

/** Delay classes shared by the plan summary and the spatial map legend. */
export const DELAY_BUCKETS: readonly DelayBucket[] = [
  { key: "le15", label: "≤15", max: 15 },
  { key: "le30", label: "16–30", max: 30 },
  { key: "le60", label: "31–60", max: 60 },
  { key: "gt60", label: ">60", max: Number.POSITIVE_INFINITY },
];

export function delayBucketIndex(minutes: number): number {
  const value = Number.isFinite(minutes) ? minutes : 0;
  for (let i = 0; i < DELAY_BUCKETS.length; i += 1) {
    if (value <= DELAY_BUCKETS[i].max) return i;
  }
  return DELAY_BUCKETS.length - 1;
}

export interface DelaySummary {
  /** Flights in the delay map, delayed or not. */
  flightCount: number;
  delayedCount: number;
  totalMinutes: number;
  /** Statistics over delayed flights only. */
  meanMinutes: number | null;
  medianMinutes: number | null;
  p90Minutes: number | null;
  maxMinutes: number | null;
  /** Delayed flights per entry of DELAY_BUCKETS. */
  buckets: number[];
}

function quantile(sorted: number[], q: number): number | null {
  if (sorted.length === 0) return null;
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

export function summarizeDelays(delays: Iterable<number>): DelaySummary {
  const buckets = DELAY_BUCKETS.map(() => 0);
  const positive: number[] = [];
  let flightCount = 0;
  let totalMinutes = 0;
  for (const raw of delays) {
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    flightCount += 1;
    if (value <= 0) continue;
    positive.push(value);
    totalMinutes += value;
    buckets[delayBucketIndex(value)] += 1;
  }
  positive.sort((a, b) => a - b);
  return {
    flightCount,
    delayedCount: positive.length,
    totalMinutes,
    meanMinutes: positive.length ? totalMinutes / positive.length : null,
    medianMinutes: quantile(positive, 0.5),
    p90Minutes: quantile(positive, 0.9),
    maxMinutes: positive.length ? positive[positive.length - 1] : null,
    buckets,
  };
}

function formatClock(totalMinutes: number): string {
  const minutes = Math.max(0, Math.round(totalMinutes));
  const hh = Math.floor(minutes / 60);
  const mm = minutes % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export interface BinRange {
  startBin: number;
  endBin: number;
}

/** Parses "49-49", "LFMGG:45-49" or "H:LFMGG:45-49" into an inclusive bin range. */
export function parseBinRange(text: unknown): BinRange | null {
  if (typeof text !== "string") return null;
  const match = text.trim().match(/(?:^|:)(\d+)\s*-\s*(\d+)$/);
  if (!match) return null;
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return { startBin: Math.min(a, b), endBin: Math.max(a, b) };
}

export function normalizeBinRange(startBin: unknown, endBin: unknown): BinRange | null {
  if (startBin === null || startBin === undefined || endBin === null || endBin === undefined) {
    return null;
  }
  const a = Number(startBin);
  const b = Number(endBin);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0) return null;
  return { startBin: Math.min(a, b), endBin: Math.max(a, b) };
}

/** Clock label of an inclusive bin range, e.g. bins 48-51 of 15 min -> "12:00–13:00". */
export function binRangeToClockLabel(
  range: BinRange | null | undefined,
  binMinutes: number | null | undefined,
): string | null {
  const minutes = Number(binMinutes);
  if (!range || !Number.isFinite(minutes) || minutes <= 0) return null;
  return `${formatClock(range.startBin * minutes)}–${formatClock((range.endBin + 1) * minutes)}`;
}

export function binRangeDurationMinutes(
  range: BinRange | null | undefined,
  binMinutes: number | null | undefined,
): number | null {
  const minutes = Number(binMinutes);
  if (!range || !Number.isFinite(minutes) || minutes <= 0) return null;
  return (range.endBin - range.startBin + 1) * minutes;
}

/** Smallest range covering all given ranges. */
export function unionBinRanges(ranges: Array<BinRange | null | undefined>): BinRange | null {
  let result: BinRange | null = null;
  for (const range of ranges) {
    if (!range) continue;
    result = result
      ? {
          startBin: Math.min(result.startBin, range.startBin),
          endBin: Math.max(result.endBin, range.endBin),
        }
      : { ...range };
  }
  return result;
}

/** Share of the baseline rate removed by the regulation (0..1), or null if unknown. */
export function rateCutFraction(
  baselineRate: number | null | undefined,
  allowedRate: number | null | undefined,
): number | null {
  if (baselineRate === null || baselineRate === undefined) return null;
  if (allowedRate === null || allowedRate === undefined) return null;
  if (!Number.isFinite(baselineRate) || !Number.isFinite(allowedRate) || baselineRate <= 0) {
    return null;
  }
  return Math.min(1, Math.max(0, (baselineRate - allowedRate) / baselineRate));
}

export interface HotspotChangeTotals {
  resolvedBins: number;
  newBins: number;
  netBins: number;
  resolvedSegments: number;
  newSegments: number;
  tvsRelieved: number;
  tvsWorsened: number;
}

export function summarizeHotspotChanges(
  summary: HotspotChangeSummary[] | null | undefined,
): HotspotChangeTotals | null {
  if (!Array.isArray(summary)) return null;
  const totals: HotspotChangeTotals = {
    resolvedBins: 0,
    newBins: 0,
    netBins: 0,
    resolvedSegments: 0,
    newSegments: 0,
    tvsRelieved: 0,
    tvsWorsened: 0,
  };
  for (const entry of summary) {
    if (!entry) continue;
    const resolved = Number(entry.extinguished_hotspot_bin_count) || 0;
    const created = Number(entry.new_hotspot_bin_count) || 0;
    totals.resolvedBins += resolved;
    totals.newBins += created;
    totals.resolvedSegments += Number(entry.extinguished_hotspot_segment_count) || 0;
    totals.newSegments += Number(entry.new_hotspot_segment_count) || 0;
    if (resolved > created) totals.tvsRelieved += 1;
    if (created > resolved) totals.tvsWorsened += 1;
  }
  totals.netBins = totals.newBins - totals.resolvedBins;
  return totals;
}

export interface RewardHistoryEntry {
  ts_iso: string;
  best_total_improvement: number | null;
}

export interface RewardHistoryPoint {
  elapsedMinutes: number;
  value: number;
  timestampMs: number;
}

export interface RewardHistorySummary {
  /** One point per improvement, plus the last sample so the line reaches the end of the run. */
  points: RewardHistoryPoint[];
  firstValue: number;
  latestValue: number;
  improvementCount: number;
  durationMinutes: number;
  /** Time between the last improvement and the last sample. */
  minutesSinceLastImprovement: number;
  lastGain: number | null;
}

/** Reduces the best-so-far history of a run to its improvements. */
export function summarizeRewardHistory(
  history: RewardHistoryEntry[] | null | undefined,
): RewardHistorySummary | null {
  if (!Array.isArray(history)) return null;
  const samples: Array<{ timestampMs: number; value: number }> = [];
  for (const entry of history) {
    const value = Number(entry?.best_total_improvement);
    const timestampMs = Date.parse(String(entry?.ts_iso ?? ""));
    if (entry?.best_total_improvement === null || !Number.isFinite(value)) continue;
    if (!Number.isFinite(timestampMs)) continue;
    samples.push({ timestampMs, value });
  }
  if (samples.length === 0) return null;
  samples.sort((a, b) => a.timestampMs - b.timestampMs);

  const startMs = samples[0].timestampMs;
  const toPoint = (sample: { timestampMs: number; value: number }): RewardHistoryPoint => ({
    elapsedMinutes: (sample.timestampMs - startMs) / 60000,
    value: sample.value,
    timestampMs: sample.timestampMs,
  });

  // Gains below this are float noise from re-evaluating the same plan.
  const epsilon = 1e-6;
  const points: RewardHistoryPoint[] = [toPoint(samples[0])];
  let improvementCount = 0;
  let lastGain: number | null = null;
  let best = samples[0].value;
  for (const sample of samples.slice(1)) {
    if (sample.value > best + epsilon) {
      lastGain = sample.value - best;
      best = sample.value;
      improvementCount += 1;
      points.push(toPoint(sample));
    }
  }
  const last = samples[samples.length - 1];
  const lastImprovement = points[points.length - 1];
  if (last.timestampMs > lastImprovement.timestampMs) {
    points.push({ ...toPoint(last), value: best });
  }

  return {
    points,
    firstValue: samples[0].value,
    latestValue: best,
    improvementCount,
    durationMinutes: (last.timestampMs - startMs) / 60000,
    minutesSinceLastImprovement: (last.timestampMs - lastImprovement.timestampMs) / 60000,
    lastGain,
  };
}

/**
 * At most about `limit` points of a long series for a line chart. Each stretch keeps its first, lowest
 * and highest point, so the drawn line looks the same; a solver can report tens of thousands.
 */
export function thinSeries<Point>(
  points: Point[],
  value: (point: Point) => number | null,
  limit = 2000,
): Point[] {
  if (points.length <= limit) return points;
  const size = Math.ceil(points.length / (limit / 3));
  const kept = new Set<number>([points.length - 1]);
  for (let start = 0; start < points.length; start += size) {
    let low = start;
    let high = start;
    for (let i = start; i < Math.min(start + size, points.length); i += 1) {
      const current = value(points[i]);
      if (current === null) continue;
      if (current < (value(points[low]) ?? Infinity)) low = i;
      if (current > (value(points[high]) ?? -Infinity)) high = i;
    }
    kept.add(start).add(low).add(high);
  }
  return [...kept].sort((a, b) => a - b).map((index) => points[index]);
}
