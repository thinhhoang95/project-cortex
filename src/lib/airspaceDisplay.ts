import type { FilterSpecification } from "maplibre-gl";

const MINUTES_PER_DAY = 24 * 60;
const HOURS_PER_DAY = 24;

type OpenTimeRange = {
  startMinute: number;
  endMinute: number;
};

type CapacitySlotRange = OpenTimeRange & {
  durationMinutes: number;
  value: unknown;
};

export type NormalizedCollapsedSectors = {
  collection: GeoJSON.FeatureCollection;
  maxOpenRangeCount: number;
};

export type AirspaceDisplayFilterParams = {
  mode: "tv" | "es";
  flLowerBound: number;
  flUpperBound: number;
  currentTrafficVolumeBin: string;
  currentMinuteOfDay: number;
  csOpenRangeCount: number;
  tvCapacityRangeCount?: number;
};

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function parseHhMmToMinute(value: string | undefined, options: { allow24Hour?: boolean } = {}): number | null {
  if (!value) return null;
  const match = /^(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (minutes < 0 || minutes > 59) return null;
  if (hours === 24 && minutes === 0 && options.allow24Hour) {
    return MINUTES_PER_DAY;
  }
  if (hours < 0 || hours > 23) return null;
  return hours * 60 + minutes;
}

function parseTimeRange(value: string | undefined): OpenTimeRange | null {
  if (!value) return null;
  const [startRaw, endRaw] = value.trim().split("-");
  const startMinute = parseHhMmToMinute(startRaw);
  const endMinute = parseHhMmToMinute(endRaw, { allow24Hour: true });
  if (startMinute == null || endMinute == null) return null;
  return { startMinute, endMinute };
}

function getRangeDurationMinutes(startMinute: number, endMinute: number): number {
  if (endMinute >= startMinute) return endMinute - startMinute;
  return MINUTES_PER_DAY - startMinute + endMinute;
}

function parseCapacitySlotRange(slot: string, value: unknown): CapacitySlotRange | null {
  const range = parseTimeRange(slot);
  if (!range) return null;
  const durationMinutes = getRangeDurationMinutes(range.startMinute, range.endMinute);
  return {
    ...range,
    durationMinutes: durationMinutes > 0 ? durationMinutes : MINUTES_PER_DAY,
    value,
  };
}

function parseCapacitySlotRanges(
  capacity: Record<string, unknown> | null | undefined,
): CapacitySlotRange[] {
  if (!capacity || typeof capacity !== "object") return [];
  return Object.entries(capacity)
    .map(([slot, value]) => parseCapacitySlotRange(slot, value))
    .filter((entry): entry is CapacitySlotRange => entry !== null);
}

export function getCapacitySlotRangeCount(
  capacity: Record<string, unknown> | null | undefined,
): number {
  return parseCapacitySlotRanges(capacity).length;
}

function normalizeMinuteOfDay(value: number): number {
  const safeValue = Math.floor(Number.isFinite(value) ? value : 0);
  return ((safeValue % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

function doesMinuteFallWithinRange(
  currentMinuteOfDay: number,
  range: OpenTimeRange,
): boolean {
  if (range.endMinute >= range.startMinute) {
    return currentMinuteOfDay >= range.startMinute && currentMinuteOfDay < range.endMinute;
  }
  return currentMinuteOfDay >= range.startMinute || currentMinuteOfDay < range.endMinute;
}

export function getCapacityValueAtMinute(
  capacity: Record<string, unknown> | null | undefined,
  currentMinuteOfDay: number,
): number | null {
  const current = normalizeMinuteOfDay(currentMinuteOfDay);
  for (const range of parseCapacitySlotRanges(capacity)) {
    if (!doesMinuteFallWithinRange(current, range)) continue;
    const numericValue = Number(range.value);
    return Number.isFinite(numericValue) ? numericValue : null;
  }
  return null;
}

function buildCapacityRangeProperties(
  capacity: Record<string, unknown> | null | undefined,
  maxRangeCount: number,
): Record<string, unknown> {
  const parsedSlots = parseCapacitySlotRanges(capacity);
  const exactRangeProps: Record<string, unknown> = {
    capacity_range_count: parsedSlots.length,
  };
  for (let i = 0; i < maxRangeCount; i += 1) {
    const range = parsedSlots[i];
    exactRangeProps[`capacity_start_min_${i}`] = range ? range.startMinute : -1;
    exactRangeProps[`capacity_end_min_${i}`] = range ? range.endMinute : -1;
    exactRangeProps[`capacity_value_${i}`] = range ? range.value : 9999;
  }
  return exactRangeProps;
}

function getHourBinLabel(hourIndex: number): string {
  const startHour = ((hourIndex % HOURS_PER_DAY) + HOURS_PER_DAY) % HOURS_PER_DAY;
  const endHour = startHour + 1;
  return `${pad2(startHour)}:00-${pad2(endHour)}:00`;
}

export function getCapacityKeyForHourBin(bin: string): string {
  if (bin.startsWith("capacity_")) return bin;
  const [start, end] = bin.split("-");
  return `capacity_${start.replace(":", "")}_${end.replace(":", "")}`;
}

function getOverlappingHourBins(startMinute: number, endMinute: number): string[] {
  const ranges: OpenTimeRange[] = endMinute >= startMinute
    ? [{ startMinute, endMinute }]
    : [
        { startMinute, endMinute: MINUTES_PER_DAY },
        { startMinute: 0, endMinute },
      ];
  const labels = new Set<string>();
  for (let hourIndex = 0; hourIndex < HOURS_PER_DAY; hourIndex += 1) {
    const binStart = hourIndex * 60;
    const binEnd = binStart + 60;
    const overlaps = ranges.some(
      (range) => range.startMinute < binEnd && range.endMinute > binStart,
    );
    if (overlaps) {
      labels.add(getHourBinLabel(hourIndex));
    }
  }
  return Array.from(labels);
}

export function expandCapacityToHourlyProperties(
  capacity: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  const parsedSlots = parseCapacitySlotRanges(capacity)
    .sort((a, b) => b.durationMinutes - a.durationMinutes);

  const expanded: Record<string, unknown> = {};
  for (const entry of parsedSlots) {
    const hourBins = getOverlappingHourBins(entry.startMinute, entry.endMinute);
    for (const hourBin of hourBins) {
      expanded[getCapacityKeyForHourBin(hourBin)] = entry.value;
    }
  }
  return expanded;
}

export function normalizeTrafficVolumeFeatureProperties(
  props: Record<string, unknown>,
  options: { maxCapacityRangeCount?: number } = {},
): Record<string, unknown> {
  const capacity =
    props.capacity && typeof props.capacity === "object"
      ? (props.capacity as Record<string, unknown>)
      : null;
  const maxCapacityRangeCount = Math.max(0, Math.floor(options.maxCapacityRangeCount ?? 0));

  return {
    ...expandCapacityToHourlyProperties(capacity),
    ...buildCapacityRangeProperties(capacity, maxCapacityRangeCount),
    ...props,
  };
}

/**
 * Helper to get "HH:00-HH+1:00" bin from seconds t
 */
export function getHourBin(t: number): string {
  const h = Math.floor(t / 3600) % HOURS_PER_DAY;
  const nextH = h + 1;
  return `${pad2(h)}:00-${pad2(nextH)}:00`;
}

export function getMinuteOfDay(seconds: number): number {
  const secondsInDay = 24 * 3600;
  const wholeSeconds = Math.floor(Number.isFinite(seconds) ? seconds : 0);
  const normalized = ((wholeSeconds % secondsInDay) + secondsInDay) % secondsInDay;
  return Math.floor(normalized / 60);
}

const NOT_OPEN_CAPACITY = 9999;

export function getTrafficVolumeFlIntersectionFilter(
  flLowerBound: number,
  flUpperBound: number,
): FilterSpecification {
  const minFl = ["to-number", ["coalesce", ["get", "min_fl"], 0], 0];
  const maxFl = ["to-number", ["coalesce", ["get", "max_fl"], 9999], 9999];
  return [
    "all",
    [">=", maxFl, flLowerBound],
    ["<=", minFl, flUpperBound],
  ] as unknown as FilterSpecification;
}

/**
 * Returns a MapLibre filter expression for traffic volumes based on:
 * 1. Flight Level (FL) range intersection
 * 2. The volume is open in the current time bin
 *
 * 9999 means that the volume is not open in the configuration of that time: hidden. 999 means that no capacity is known
 * (all of Eastern Europe): shown like any other volume.
 */
export function getTrafficVolumeFilter(
  flLowerBound: number,
  flUpperBound: number,
  tOrHourBin: number | string,
  options: {
    currentMinuteOfDay?: number;
    capacityRangeCount?: number;
  } = {},
): FilterSpecification {
  const hourBin = typeof tOrHourBin === "string" ? tOrHourBin : getHourBin(tOrHourBin);
  const currentMinuteOfDay =
    options.currentMinuteOfDay != null
      ? normalizeMinuteOfDay(options.currentMinuteOfDay)
      : typeof tOrHourBin === "number"
        ? getMinuteOfDay(tOrHourBin)
        : null;
  const capacityRangeCount = Math.max(0, Math.floor(options.capacityRangeCount ?? 0));

  let cap: unknown;
  if (currentMinuteOfDay != null && capacityRangeCount > 0) {
    cap = 9999;
    for (let i = capacityRangeCount - 1; i >= 0; i -= 1) {
      const startExpr = ["to-number", ["get", `capacity_start_min_${i}`], -1];
      const endExpr = ["to-number", ["get", `capacity_end_min_${i}`], -1];
      const valueExpr = ["to-number", ["get", `capacity_value_${i}`], 9999];
      const inNonWrapRange: FilterSpecification = [
        "all",
        ["<=", startExpr, endExpr],
        [">=", currentMinuteOfDay, startExpr],
        ["<", currentMinuteOfDay, endExpr],
      ] as unknown as FilterSpecification;
      const inWrapRange: FilterSpecification = [
        "all",
        [">", startExpr, endExpr],
        ["any", [">=", currentMinuteOfDay, startExpr], ["<", currentMinuteOfDay, endExpr]],
      ] as unknown as FilterSpecification;
      const inRange: FilterSpecification = [
        "all",
        [">=", startExpr, 0],
        [">=", endExpr, 0],
        ["any", inNonWrapRange, inWrapRange],
      ] as unknown as FilterSpecification;
      cap = ["case", inRange, valueExpr, cap];
    }
  } else {
    const capRaw = [
      "coalesce",
      ["get", getCapacityKeyForHourBin(hourBin)],
      ["get", hourBin, ["get", "capacity"]],
    ];
    cap = [
      "case",
      ["==", capRaw, null],
      9999,
      ["to-number", capRaw, 9999],
    ];
  }

  const flFilter = getTrafficVolumeFlIntersectionFilter(flLowerBound, flUpperBound);
  return ["all", flFilter, ["<", cap, NOT_OPEN_CAPACITY]] as unknown as FilterSpecification;
}

export function normalizeCollapsedSectors(
  collection: GeoJSON.FeatureCollection,
): NormalizedCollapsedSectors {
  const rawFeatures = (collection.features || []).filter((feature) => feature?.geometry != null);
  const parsedRangesByFeature = rawFeatures.map((feature) => {
    const properties = (feature.properties ?? {}) as Record<string, unknown>;
    return parseOpenTimeRanges(properties.open_times);
  });
  const maxOpenRangeCount = parsedRangesByFeature.reduce((max, ranges) => Math.max(max, ranges.length), 0);

  const features = rawFeatures.map((feature, index) => {
    const properties = (feature.properties ?? {}) as Record<string, unknown>;
    const collapsedSectorId = String(properties.collapsed_sector ?? "").trim();
    const id = collapsedSectorId || `CS_${String(index + 1).padStart(4, "0")}`;
    const openRanges = parsedRangesByFeature[index] || [];
    const openRangeProps: Record<string, number> = {
      open_range_count: openRanges.length,
    };
    for (let i = 0; i < maxOpenRangeCount; i += 1) {
      const range = openRanges[i];
      openRangeProps[`open_start_min_${i}`] = range ? range.startMinute : -1;
      openRangeProps[`open_end_min_${i}`] = range ? range.endMinute : -1;
    }
    return {
      ...feature,
      properties: {
        ...properties,
        traffic_volume_id: id,
        label: properties.label != null ? String(properties.label) : id,
        ...openRangeProps,
      },
    };
  });

  return {
    collection: { ...collection, features },
    maxOpenRangeCount,
  };
}

export function parseOpenTimeRanges(value: unknown): OpenTimeRange[] {
  if (!Array.isArray(value)) return [];
  const ranges: OpenTimeRange[] = [];
  for (const raw of value) {
    if (typeof raw !== "string") continue;
    const range = parseTimeRange(raw);
    if (!range) continue;
    ranges.push(range);
  }
  return ranges;
}

export function buildCollapsedSectorOpenNowFilter(
  currentMinuteOfDay: number,
  maxOpenRangeCount: number,
): FilterSpecification {
  if (maxOpenRangeCount <= 0) {
    return ["==", 1, 1] as FilterSpecification;
  }
  const current = Math.max(0, Math.min(MINUTES_PER_DAY - 1, Math.floor(currentMinuteOfDay)));
  const conditions: FilterSpecification[] = [];
  for (let i = 0; i < maxOpenRangeCount; i += 1) {
    const startExpr = ["to-number", ["get", `open_start_min_${i}`], -1];
    const endExpr = ["to-number", ["get", `open_end_min_${i}`], -1];
    const inNonWrapRange: FilterSpecification = [
      "all",
      ["<=", startExpr, endExpr],
      [">=", current, startExpr],
      ["<=", current, endExpr],
    ] as unknown as FilterSpecification;
    const inWrapRange: FilterSpecification = [
      "all",
      [">", startExpr, endExpr],
      ["any", [">=", current, startExpr], ["<=", current, endExpr]],
    ] as unknown as FilterSpecification;
    conditions.push([
      "all",
      [">=", startExpr, 0],
      [">=", endExpr, 0],
      ["any", inNonWrapRange, inWrapRange],
    ] as unknown as FilterSpecification);
  }
  return ["any", ...conditions] as FilterSpecification;
}

export function getAirspaceDisplayFilter({
  mode,
  flLowerBound,
  flUpperBound,
  currentTrafficVolumeBin,
  currentMinuteOfDay,
  csOpenRangeCount,
  tvCapacityRangeCount = 0,
}: AirspaceDisplayFilterParams): FilterSpecification {
  if (mode === "tv") {
    return getTrafficVolumeFilter(flLowerBound, flUpperBound, currentTrafficVolumeBin, {
      currentMinuteOfDay,
      capacityRangeCount: tvCapacityRangeCount,
    });
  }

  const flFilter = getTrafficVolumeFlIntersectionFilter(flLowerBound, flUpperBound);
  const openNowFilter = buildCollapsedSectorOpenNowFilter(currentMinuteOfDay, csOpenRangeCount);
  return ["all", flFilter, openNowFilter] as FilterSpecification;
}
