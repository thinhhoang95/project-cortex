import { authFetch } from "@/lib/auth";
import { dropMapData, fetchMapData, MapDataError } from "@/lib/mapData";
import type { Trajectory } from "@/lib/models";
import { readTrajectoryBlock } from "@/lib/trajectoryBlock";
import type { RuleShape } from "@/lib/ruleShapes";

// Types and plain functions of the Dynamic RAD page. The backend is `server_tailwind.dynamic_rad`.

export type ComponentKind = "area" | "point" | "segment" | "aerodrome";
export type EditOp = "remove" | "change" | "add";

export interface RuleEdit {
  op: EditOp;
  annex: string;
  rule_id: string;
  fields?: Record<string, string | null>;
}

export interface PlanSummary {
  plan: string;
  label: string;
  created_utc: string;
  base: string | null;
  edits: RuleEdit[];
  limit: number;
  planned_day: string | null;
  flights: number | null;
  affected: number | null;
  attribution: boolean;
  touch_record: "full" | "from_games" | "none";
  imported_from: string | null;
  ready: boolean;
  counts_ready: boolean;
}

export interface RuleColumn {
  key: string;
  label: string;
}

/** How the RAD workbook writes the columns of a rule; shown in the empty form of a new one. */
export const COLUMN_EXAMPLES: Record<string, string> = {
  from_adep: "EDDM or (PARIS_GROUP, LFOB)",
  crossing_airspace: "LF or (LF, LS)",
  to_ades: "LOWW or BARCELONA_GROUP",
  condition: "VIA LUPEN",
  fl_capping: "RFL FL245",
  time_applicability: "H24 or 05:00-21:00 (04:00-20:00)",
  time_availability: "H24 or 22:00-05:00 (23:00-03:30)",
  airway: "N850",
  point_or_airspace: "KIFMI or EDYYUTA",
  utilization: "NOT AVBL FOR TFC DEP EDDB",
  arr_ad: "LOWW",
  arr_fpl_option: "COMPULSORY FOR TFC VIA LFFRASE",
  dep_ad: "EFHK",
  dep_fpl_options: "COMPULSORY FOR TFC VIA LFFRASE",
  lower_fl: "FL195",
  upper_fl: "FL660",
  available: "Yes",
  direction_cruising: "EVEN",
};

/** An annex whose rules can be edited, with the columns that the form shows. */
export interface EditableAnnex {
  key: string;
  name: string;
  columns: RuleColumn[];
}

export interface DynamicRadStatus {
  date: string;
  case: string;
  plans: PlanSummary[];
  annexes: EditableAnnex[];
  default_plan: string | null;
  jobs: RadJob[];
  base_command: string;
}

export interface TopRule {
  rule: string;
  annex: string;
  nm: number;
  flights: number;
  text: string;
}

export interface RadComponent {
  id: string;
  label: string;
  name: string;
  kind: ComponentKind;
  lat: number;
  lon: number;
  nm: number;
  flights: number;
  rules: number;
  also: string[];
  top: TopRule[];
  min_fl?: number;
  max_fl?: number;
  sectors?: number;
}

export interface ComponentTotals {
  flights: number;
  flights_with_gap: number;
  flights_without_route: number;
  flights_without_game: number;
  compliant_nm: number;
  gap_nm: number;
  gap_pct: number;
  rules: number;
  unplaced_rules: number;
  unplaced_nm: number;
}

export interface ComponentsResponse {
  plan: string;
  totals: ComponentTotals;
  components: RadComponent[];
}

export interface RuleShare {
  rule: string;
  rule_id: string;
  annex: string;
  text: string;
  nm: number;
  alone_nm: number;
  flights: number;
  component: string | null;
  partners: [string, number][];
}

export interface Metric {
  key: string;
  label: string;
  short: string;
  unit: string;
  counts: string;
}

export interface Slot {
  index: number;
  start_s: number;
  end_s: number;
  label: string;
}

/** `[slot][metric]` */
export type SlotCounts = number[][];

/** The slot that holds the time `t` (seconds since midnight); null outside the day of the slots. */
export function slotAt(slots: Slot[], t: number): number | null {
  const found = slots.findIndex((slot) => t >= slot.start_s && t < slot.end_s);
  return found < 0 ? null : found;
}

export interface SectorCounts {
  sector_id: string;
  open_samples: number[];
  base: SlotCounts;
  edited?: SlotCounts;
  delta?: SlotCounts;
  changed?: boolean;
  inside?: number;
  min_fl: number | null;
  max_fl: number | null;
}

export interface ComponentDetail extends RadComponent {
  outline: GeoJSON.Geometry | null;
  rule_list: RuleShare[];
  complexity: { metrics: Metric[]; slots: Slot[]; sectors: SectorCounts[] } | null;
}

export interface RulePlace {
  label: string;
  kind: ComponentKind;
  lat: number;
  lon: number;
}

export interface RuleListItem {
  rule_id: string;
  annex: string;
  editable: boolean;
  text: string;
  place: RulePlace | null;
  records: number;
  nm: number;
  alone_nm: number;
  flights: number;
}

export interface RuleSearchResponse {
  total: number;
  offset: number;
  annexes: { key: string; name: string; rules: number }[];
  rules: RuleListItem[];
}

export type RuleRecord = Record<string, unknown>;

export interface RuleDetail {
  rule_id: string;
  annex: string;
  annex_name: string;
  editable: boolean;
  text: string;
  place: RulePlace | null;
  records: RuleRecord[];
  columns: RuleColumn[];
  component: string | null;
  partners: [string, number][];
  nm: number;
  alone_nm: number;
  flights: number;
}

export type JobStatus = "queued" | "running" | "done" | "failed" | "cancelled";

export interface RadJob<T = unknown> {
  job_id: string;
  kind: "prepare" | "preview" | "compute";
  status: JobStatus;
  stage: string | null;
  message: string;
  done: number | null;
  total: number | null;
  stages: { key: string; label: string; status: "pending" | JobStatus }[];
  started_utc: string | null;
  finished_utc: string | null;
  error: string | null;
  result: T | null;
  date: string;
  plan: string;
  edits?: RuleEdit[];
}

export interface PreviewRule {
  rule_id: string;
  annex: string;
  state: "added" | "removed" | "changed";
  levels: string[];
  reasons: string[];
}

export interface AffectedFlight {
  flight_id: string;
  origin: string;
  destination: string;
  eobt: string;
  cost_nm: number | null;
  groups: string[];
  rules: string[];
}

export interface PreviewResult {
  plan: string;
  edits: RuleEdit[];
  rules: PreviewRule[];
  affected: number;
  stats: { groups?: Record<string, number>; per_rule?: Record<string, Record<string, number | boolean>> };
  flights: AffectedFlight[];
  warnings: string[];
  workers: number;
  estimate_s: number;
}

export interface ResultFlight {
  flight_id: string;
  origin: string;
  destination: string;
  eobt: string;
  groups: string[];
  rules: string[];
  new_route: boolean;
  /** Cost of the route as the planner counts it: its length and what it adds for climbs and the like. */
  base_nm: number | null;
  edited_nm: number | null;
  /** Length of the route as it is flown. */
  base_flown_nm: number | null;
  edited_flown_nm: number | null;
}

/** One route of a flight as the planner stored it. */
export interface FlightRoute {
  adep: string;
  ades: string;
  eobt: string;
  rfl: number | null;
  source: string | null;
  accepted: boolean | null;
  route: string | null;
  cost_nm: number | null;
  dist_nm: number | null;
  violations: unknown[] | null;
  reason: string | null;
}

export interface FlightDetail {
  flight_id: string;
  route: FlightRoute;
  /** The route in the base plan, when the plan on the map planned the flight again. */
  base_route: FlightRoute | null;
}

/** The flights that some rules make longer in a plan; `nm[i]` is what the rules cost `flights[i]`, most first. */
export interface RuleFlights {
  plan: string;
  rule: string | null;
  component_id: string | null;
  flights: string[];
  nm: number[];
}

export interface ResultPayload {
  meta: {
    plan: string;
    base: string;
    label: string;
    created_utc: string | null;
    edits: RuleEdit[];
    traffic_day: string;
    planned_day: string | null;
    warnings: string[];
    flights: number | null;
    flights_affected: number;
    flights_new_route: number;
    flights_lost_route: number;
    flights_gained_route: number;
    distance_delta_nm: number;
    flown_delta_nm: number;
    sectors_total: number;
    sectors_with_traffic: number;
    sectors_with_a_change: number;
    slot_seconds: number;
    sample_seconds: number;
  };
  metrics: Metric[];
  slots: Slot[];
  day_totals: Record<string, { base: number; edited: number; delta: number; cells_up: number; cells_down: number }>;
  sectors: SectorCounts[];
  flights: ResultFlight[];
}

// -- requests ---------------------------------------------------------------------------------------------------------
export class DynamicRadError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string = "",
  ) {
    super(message);
    this.name = "DynamicRadError";
  }
}

/** The text of an error answer: FastAPI puts a text, an object or a list of field errors into `detail`. */
export function readErrorAnswer(payload: unknown, fallback: string): { message: string; code: string } {
  const body = (payload ?? {}) as Record<string, unknown>;
  const detail = body.detail ?? body.error ?? body.message;
  if (typeof detail === "string" && detail.trim()) return { message: detail, code: "" };
  if (Array.isArray(detail)) {
    const texts = detail.map((item) => String((item as { msg?: unknown })?.msg ?? "")).filter(Boolean);
    return { message: texts.join("; ") || fallback, code: "" };
  }
  if (detail && typeof detail === "object") {
    const { message, code } = detail as { message?: unknown; code?: unknown };
    return { message: String(message ?? fallback), code: String(code ?? "") };
  }
  return { message: fallback, code: "" };
}

type Query = Record<string, string | number | boolean | undefined>;

async function request(path: string, query: Query = {}, body?: unknown, signal?: AbortSignal, router = "dynamic_rad"): Promise<Response> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const suffix = params.size ? `?${params}` : "";
  const response = await authFetch(`/api/${router}/${path}${suffix}`, {
    cache: "no-store",
    signal,
    ...(body === undefined
      ? {}
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const { message, code } = readErrorAnswer(payload, `The server answered ${response.status}`);
    throw new DynamicRadError(message, response.status, code);
  }
  return response;
}

async function get<T>(path: string, query?: Query, signal?: AbortSignal): Promise<T> {
  return (await request(path, query, undefined, signal)).json();
}

async function post<T>(path: string, body: unknown): Promise<T> {
  return (await request(path, {}, body)).json();
}

/** `get` and `post` of another router of the backend that answers like this one (`/api/<router>/...`). */
export function backendApi(router: string) {
  return {
    get: async <T>(path: string, query?: Query, signal?: AbortSignal): Promise<T> => (await request(path, query, undefined, signal, router)).json(),
    post: async <T>(path: string, body: unknown): Promise<T> => (await request(path, {}, body, undefined, router)).json(),
  };
}

export interface RuleQuery {
  q: string;
  annex: string;
  withShare: boolean;
  sort: "nm" | "flights" | "id";
}

export const dynamicRadApi = {
  status: (signal?: AbortSignal) => get<DynamicRadStatus>("status", {}, signal),
  prepare: (plan: string) => post<RadJob<{ plan: string }>>("prepare", { plan }),
  components: (plan: string, signal?: AbortSignal) => get<ComponentsResponse>("components", { plan }, signal),
  component: (plan: string, id: string, signal?: AbortSignal) =>
    get<ComponentDetail>("component", { plan, component_id: id }, signal),
  /** The planner's routes of a plan. The browser keeps the block: that of a plan never changes. */
  trajectories: async (plan: string, signal?: AbortSignal) => {
    try {
      const response = await fetchMapData(trajectoriesUrl(plan), signal);
      return parseTrajectories(await response.arrayBuffer());
    } catch (reason) {
      if (reason instanceof MapDataError) throw new DynamicRadError(`The routes of this plan cannot be loaded (${reason.status})`, reason.status);
      throw reason;
    }
  },
  ruleFlights: (plan: string, of: { rule: string } | { componentId: string }, signal?: AbortSignal) =>
    get<RuleFlights>("rule_flights", "rule" in of ? { plan, rule: of.rule } : { plan, component_id: of.componentId }, signal),
  /** The parts of one rule for the map. The same for every plan: it is read from the rule of the workbook. */
  ruleShape: (rule: string, signal?: AbortSignal) => get<RuleShape>("rule_shape", { rule }, signal),
  flight: (plan: string, flightId: string, signal?: AbortSignal) =>
    get<FlightDetail>("flight", { plan, flight_id: flightId }, signal),
  rules: (plan: string, query: RuleQuery, offset: number, signal?: AbortSignal) =>
    get<RuleSearchResponse>(
      "rules",
      { plan, q: query.q, annex: query.annex, with_share: query.withShare, sort: query.sort, offset, limit: RULE_PAGE },
      signal,
    ),
  rule: (plan: string, ruleId: string, signal?: AbortSignal) =>
    get<RuleDetail>("rule", { plan, rule_id: ruleId }, signal),
  preview: (plan: string, edits: RuleEdit[]) => post<RadJob<PreviewResult>>("preview", { plan, edits }),
  compute: (plan: string, edits: RuleEdit[], label: string, flights: number) =>
    post<RadJob<{ plan: string }>>("compute", { plan, edits, label, flights }),
  job: <T>(jobId: string) => get<RadJob<T>>(`jobs/${encodeURIComponent(jobId)}`),
  cancel: (jobId: string) => post<RadJob>(`jobs/${encodeURIComponent(jobId)}/cancel`, {}),
  result: (plan: string, signal?: AbortSignal) => get<ResultPayload>("result", { plan }, signal),
};

export const RULE_PAGE = 50;

const TRAJECTORIES = "/api/dynamic_rad/trajectories";

function trajectoriesUrl(plan: string): string {
  return `${TRAJECTORIES}?${new URLSearchParams({ plan })}`;
}

/** The browser keeps the routes of every plan it has shown, some 18 MB for a full day. Those of plans that are gone go. */
export function forgetOtherTrajectories(plans: string[]): Promise<void> {
  return dropMapData(TRAJECTORIES, plans.map(trajectoriesUrl));
}

// -- trajectories -----------------------------------------------------------------------------------------------------
export interface PlanTrajectories {
  flights: Trajectory[];
  /** Planned again, but no route that keeps the rules was found. */
  withoutRoute: string[];
  /** Flights with another route than in the base plan; most flights that are planned again keep theirs. */
  newRoute: string[];
}

/** The trajectories of a plan as the backend sends them, see `trajectoryBlock.ts`. */
export function parseTrajectories(buffer: ArrayBuffer): PlanTrajectories {
  const { header, flights } = readTrajectoryBlock(buffer);
  return { flights, withoutRoute: header.without_route ?? [], newRoute: header.new_route ?? [] };
}

/** The edited and new rules that the planner cannot read at all: it would leave them out, as if they were cancelled. */
export function unreadRules(rules: PreviewRule[]): PreviewRule[] {
  return rules.filter((rule) => rule.state !== "removed" && rule.levels.length > 0 && rule.levels.every((level) => level === "zero"));
}

/** The whole day of an edited plan: the routes it planned itself, all others from its base. */
export function layOverBase(base: PlanTrajectories, edited: PlanTrajectories): Trajectory[] {
  const own = new Map(edited.flights.map((flight) => [flight.flightId, flight]));
  const gone = new Set(edited.withoutRoute);
  const out: Trajectory[] = [];
  for (const flight of base.flights) {
    if (gone.has(flight.flightId)) continue;
    out.push(own.get(flight.flightId) ?? flight);
    own.delete(flight.flightId);
  }
  return [...out, ...own.values()];
}

/** The flights with another route than in the base plan, as they were and as they are. */
export function changedRoutes(base: PlanTrajectories, edited: PlanTrajectories): { before: Trajectory[]; after: Trajectory[] } {
  const old = new Map(base.flights.map((flight) => [flight.flightId, flight]));
  const before: Trajectory[] = [];
  const after: Trajectory[] = [];
  const now = new Map(edited.flights.map((flight) => [flight.flightId, flight]));
  for (const id of edited.newRoute) {
    const [was, is] = [old.get(id), now.get(id)];
    if (was) before.push(was);
    if (is) after.push(is);
  }
  return { before, after };
}

/**
 * West, south, east and north of the points of some flights; null without a point. With `trim` the outermost part of the
 * points on each side is left out (0.03 for 3%), so that a few flights from another continent do not shrink the rest.
 */
export function boundsOf(tracks: Trajectory[], trim = 0): [number, number, number, number] | null {
  const lons: number[] = [];
  const lats: number[] = [];
  for (const track of tracks) {
    for (const [lon, lat] of track.coords) {
      lons.push(lon);
      lats.push(lat);
    }
  }
  if (!lons.length) return null;
  const span = (values: number[]): [number, number] => {
    if (!(trim > 0)) return [values.reduce((a, b) => Math.min(a, b), Infinity), values.reduce((a, b) => Math.max(a, b), -Infinity)];
    const sorted = Float64Array.from(values).sort();
    const cut = Math.min(Math.floor(sorted.length * trim), Math.floor((sorted.length - 1) / 2));
    return [sorted[cut], sorted[sorted.length - 1 - cut]];
  };
  const [west, east] = span(lons);
  const [south, north] = span(lats);
  return [west, south, east, north];
}

// -- map ----------------------------------------------------------------------------------------------------------------
export const CIRCLE_MAX_RADIUS = 46;
export const CIRCLE_MIN_RADIUS = 2.5;

/** The area of a circle, not its radius, stands for the miles. Small ones stay large enough to be hit. */
export function circleRadius(nm: number, largestNm: number): number {
  if (!(nm > 0) || !(largestNm > 0)) return CIRCLE_MIN_RADIUS;
  return Math.max(CIRCLE_MIN_RADIUS, CIRCLE_MAX_RADIUS * Math.sqrt(nm / largestNm));
}

export type KindGroup = "area" | "route" | "aerodrome";

export function kindGroup(kind: ComponentKind): KindGroup {
  return kind === "area" || kind === "aerodrome" ? kind : "route";
}

export const KIND_LABELS: Record<ComponentKind, string> = {
  area: "Airspace",
  point: "Waypoint",
  segment: "Segment",
  aerodrome: "Aerodrome",
};

export interface PlaceFilter {
  text: string;
  groups: Record<KindGroup, boolean>;
}

export function filterComponents(components: RadComponent[], filter: PlaceFilter): RadComponent[] {
  const words = filter.text.trim().toUpperCase().split(/\s+/).filter(Boolean);
  return components.filter((item) => {
    if (!filter.groups[kindGroup(item.kind)]) return false;
    if (!words.length) return true;
    const text = [item.label, item.name, ...item.also, ...item.top.map((rule) => rule.rule)].join(" ").toUpperCase();
    return words.every((word) => text.includes(word));
  });
}

// -- edit basket --------------------------------------------------------------------------------------------------------
export interface BasketItem {
  /** One edit per rule: the key is annex and rule id. */
  key: string;
  op: EditOp;
  annex: string;
  ruleId: string;
  enabled: boolean;
  /** New values of the edited columns (change, add). */
  fields: Record<string, string>;
  /** Values of the same columns in the workbook (change); for "reset" and for showing before and after. */
  original: Record<string, string>;
  text: string;
  place: string;
  nm: number;
  flights: number;
}

export function basketKey(annex: string, ruleId: string): string {
  return `${annex}|${ruleId}`;
}

const ID_COLUMNS: Record<string, string> = { "3A_ARR": "arr_id", "3A_DEP": "dep_id" };

export function idColumn(annex: string): string {
  return ID_COLUMNS[annex] ?? "rule_id";
}

export function cellText(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

/** The columns whose text differs from the workbook. Spaces at the ends do not count: the backend strips them. */
export function changedFields(original: Record<string, string>, draft: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(draft)) {
    if (value.trim() !== (original[key] ?? "").trim()) out[key] = value.trim();
  }
  return out;
}

/**
 * The workbook values of the columns of a rule. A rule id can name several rows, and an edit applies to all of them:
 * a column in which the rows differ is in `differing` and starts empty, so that it stays as it is unless it is filled in.
 */
export function workbookValues(
  records: RuleRecord[],
  columns: RuleColumn[],
): { values: Record<string, string>; differing: string[] } {
  const values: Record<string, string> = {};
  const differing: string[] = [];
  for (const { key } of columns) {
    const found = new Set(records.map((record) => cellText(record[key]).trim()));
    values[key] = found.size === 1 ? [...found][0] : "";
    if (found.size > 1) differing.push(key);
  }
  return { values, differing };
}

/** One text for an edit list, whatever the order of its edits and columns. */
export function editsKey(edits: RuleEdit[]): string {
  return JSON.stringify(
    edits
      .map((edit) => [
        edit.annex,
        edit.rule_id,
        edit.op,
        Object.entries(edit.fields ?? {})
          .map(([key, value]) => [key, cellText(value)])
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      ])
      .map((edit) => JSON.stringify(edit))
      .sort(),
  );
}

/** The active edits, as the backend takes them. Sorted, so that the same basket always asks for the same plan. */
export function activeEdits(items: BasketItem[]): RuleEdit[] {
  return items
    .filter((item) => item.enabled)
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((item) => ({
      op: item.op,
      annex: item.annex,
      rule_id: item.ruleId,
      ...(item.op === "remove"
        ? {}
        : { fields: item.op === "add" ? { ...item.fields, [idColumn(item.annex)]: item.ruleId } : { ...item.fields } }),
    }));
}

/** Basket items from the edits of a stored plan. The workbook values are not in the plan and stay empty. */
export function basketFromEdits(edits: RuleEdit[]): BasketItem[] {
  return edits.map((edit) => {
    const fields = Object.fromEntries(Object.entries(edit.fields ?? {}).map(([key, value]) => [key, cellText(value)]));
    if (edit.op === "add") delete fields[idColumn(edit.annex)];
    return {
      key: basketKey(edit.annex, edit.rule_id),
      op: edit.op,
      annex: edit.annex,
      ruleId: edit.rule_id,
      enabled: true,
      fields,
      original: {},
      text: "",
      place: "",
      nm: 0,
      flights: 0,
    };
  });
}

export const EDIT_LABELS: Record<EditOp, string> = { remove: "Cancelled", change: "Edited", add: "New rule" };

// -- results --------------------------------------------------------------------------------------------------------------
export type SectorSort = { by: "sector" | "total_change" | number; descending: boolean };
export type CountView = "delta" | "base" | "edited" | "percent";

export interface SectorRow {
  sector: SectorCounts;
  base: number[];
  edited: number[];
  delta: number[];
}

function sumSlots(counts: SlotCounts, from: number, to: number, metrics: number): number[] {
  const out = new Array<number>(metrics).fill(0);
  for (let slot = from; slot <= to; slot += 1) {
    const row = counts[slot];
    if (!row) continue;
    for (let m = 0; m < metrics; m += 1) out[m] += row[m];
  }
  return out;
}

/** Every sector with its counts added up over the slots `from` to `to`. */
export function sectorRows(result: Pick<ResultPayload, "sectors" | "metrics">, from: number, to: number): SectorRow[] {
  const n = result.metrics.length;
  return result.sectors.map((sector) => {
    const base = sumSlots(sector.base, from, to, n);
    const edited = sumSlots(sector.edited ?? sector.base, from, to, n);
    return { sector, base, edited, delta: edited.map((value, m) => value - base[m]) };
  });
}

/** Change in percent of the count before; null when there was nothing before. */
export function percentChange(base: number, edited: number): number | null {
  if (base === 0) return edited === 0 ? 0 : null;
  return (100 * (edited - base)) / base;
}

export function cellValue(row: SectorRow, metric: number, view: CountView): number | null {
  if (view === "percent") return percentChange(row.base[metric], row.edited[metric]);
  return row[view][metric];
}

export interface SectorFilter {
  text: string;
  onlyChanged: boolean;
  direction: "any" | "up" | "down";
  /** Column that `direction` looks at; null: any of the counts. */
  metric: number | null;
}

export function filterSectorRows(rows: SectorRow[], filter: SectorFilter): SectorRow[] {
  const words = filter.text.trim().toUpperCase().split(/[\s,]+/).filter(Boolean);
  return rows.filter((row) => {
    if (words.length && !words.some((word) => row.sector.sector_id.toUpperCase().includes(word))) return false;
    const looked = filter.metric === null ? row.delta : [row.delta[filter.metric]];
    if (filter.direction === "up") return looked.some((value) => value > 0);
    if (filter.direction === "down") return looked.some((value) => value < 0);
    return !filter.onlyChanged || looked.some((value) => value !== 0);
  });
}

/** `by` a number: that count in the chosen view, with changes ranked by their size. Rows without a value come last. */
export function sortSectorRows(rows: SectorRow[], sort: SectorSort, view: CountView): SectorRow[] {
  const sign = sort.descending ? -1 : 1;
  const byName = (a: SectorRow, b: SectorRow) => a.sector.sector_id.localeCompare(b.sector.sector_id);
  if (sort.by === "sector") return [...rows].sort((a, b) => sign * byName(a, b));
  const value = (row: SectorRow): number | null =>
    sort.by === "total_change" ? row.delta.filter((x) => x !== 0).length : cellValue(row, sort.by as number, view);
  return [...rows].sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return x === y ? byName(a, b) : x === null ? 1 : -1;
    return sign * (x - y) || byName(a, b);
  });
}

export type FlightSort = { by: "flight_id" | "pair" | "eobt" | "base_flown_nm" | "edited_flown_nm" | "delta"; descending: boolean };

/** How much longer the flight flies after the edits; null without a route before or after. */
export function flightDelta(flight: ResultFlight): number | null {
  return flight.base_flown_nm === null || flight.edited_flown_nm === null ? null : flight.edited_flown_nm - flight.base_flown_nm;
}

export function filterFlights(
  flights: ResultFlight[],
  text: string,
  onlyNew: boolean,
  callsigns: Map<string, string>,
): ResultFlight[] {
  const words = text.trim().toUpperCase().split(/\s+/).filter(Boolean);
  return flights.filter((flight) => {
    if (onlyNew && !flight.new_route) return false;
    if (!words.length) return true;
    const all = [flight.flight_id, callsigns.get(flight.flight_id) ?? "", flight.origin, flight.destination, ...flight.rules]
      .join(" ")
      .toUpperCase();
    return words.every((word) => all.includes(word));
  });
}

export function sortFlights(flights: ResultFlight[], sort: FlightSort): ResultFlight[] {
  const sign = sort.descending ? -1 : 1;
  const value = (flight: ResultFlight): string | number | null => {
    if (sort.by === "delta") return flightDelta(flight);
    if (sort.by === "pair") return `${flight.origin} ${flight.destination}`;
    return flight[sort.by];
  };
  return [...flights].sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    const order = typeof x === "string" ? x.localeCompare(String(y)) : x - Number(y);
    return sign * order || a.flight_id.localeCompare(b.flight_id);
  });
}

/** What each group of `rad2.runs.affected` means for the reader. */
export const GROUP_REASONS: Record<string, string> = {
  A: "its route breaks the edited rule, or could not be checked against it",
  B: "the old rule turned down one of its routes",
  C: "the edit may open a shorter route",
  F: "REROUTE 2F chose another route for it; no directive closes its old route",
};

// -- text ------------------------------------------------------------------------------------------------------------------
export function formatCount(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

export function formatNm(value: number | null | undefined): string {
  if (value === null || value === undefined) return "–";
  const digits = Math.abs(value) < 100 && !Number.isInteger(value) ? 1 : 0;
  return value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function formatSigned(value: number | null, format: (value: number) => string = formatCount): string {
  if (value === null) return "–";
  const text = format(Math.abs(value));
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;
}

export function formatPercent(value: number | null): string {
  return value === null ? "new" : `${formatSigned(value, (x) => (x < 10 ? x.toFixed(1) : formatCount(x)))}%`;
}

export function formatDuration(seconds: number): string {
  if (seconds < 90) return `${Math.max(5, Math.round(seconds / 5) * 5)} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `${minutes} min`;
  return `${(seconds / 3600).toFixed(1)} h`;
}

export function formatLevels(low: number | null | undefined, high: number | null | undefined): string {
  if (low === null || low === undefined || high === null || high === undefined) return "";
  return `FL${Math.max(0, Math.round(low))}–${high >= 999 ? "unl." : Math.round(high)}`;
}

export function planName(plan: PlanSummary): string {
  const at = plan.created_utc.slice(0, 16).replace("T", " ");
  const size = plan.limit ? `, sample of ${formatCount(plan.flights ?? plan.limit)} flights` : "";
  return `${plan.label || plan.plan} (${at} UTC${size})`;
}
