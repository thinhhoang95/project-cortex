import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ authFetch: vi.fn() }));

import { authFetch } from "@/lib/auth";
import {
  activeEdits,
  basketFromEdits,
  basketKey,
  changedFields,
  boundsOf,
  changedRoutes,
  circleRadius,
  CIRCLE_MAX_RADIUS,
  CIRCLE_MIN_RADIUS,
  dynamicRadApi,
  DynamicRadError,
  editsKey,
  filterComponents,
  filterFlights,
  filterSectorRows,
  flightDelta,
  formatDuration,
  formatLevels,
  formatNm,
  formatPercent,
  formatSigned,
  layOverBase,
  parseTrajectories,
  percentChange,
  readErrorAnswer,
  sectorRows,
  slotAt,
  sortFlights,
  sortSectorRows,
  unreadRules,
  workbookValues,
  type BasketItem,
  type Metric,
  type PlanTrajectories,
  type PreviewRule,
  type RadComponent,
  type ResultFlight,
  type SectorCounts,
} from "@/lib/dynamicRad";
import type { Trajectory } from "@/lib/models";

// -- trajectories --------------------------------------------------------------------------------------------------------
/** The layout of `views.pack_trajectories` in the backend. */
function pack(flights: { id: string; points: [number, number, number, number][] }[], extra: Record<string, unknown> = {}): ArrayBuffer {
  const points = flights.reduce((sum, flight) => sum + flight.points.length, 0);
  const header = {
    flight_id: flights.map((flight) => flight.id),
    callsign: flights.map((flight) => (flight.id === "1" ? "ABC1" : "")),
    origin: flights.map(() => "EGLL"),
    destination: flights.map(() => "EDDF"),
    ...extra,
    flights: flights.length,
    points,
  };
  let text = JSON.stringify(header);
  while (text.length % 4) text += " ";
  const head = new TextEncoder().encode(text);
  const buffer = new ArrayBuffer(8 + head.length + 4 * (flights.length + 1) + 16 * points);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  bytes.set([0x52, 0x54, 0x52, 0x4a]);
  view.setUint32(4, head.length, true);
  bytes.set(head, 8);
  let at = 8 + head.length;
  let offset = 0;
  for (const count of [0, ...flights.map((flight) => flight.points.length)]) {
    offset += count;
    view.setUint32(at, offset, true);
    at += 4;
  }
  const all = flights.flatMap((flight) => flight.points);
  for (let k = 0; k < 4; k += 1) {
    for (const point of all) {
      view.setFloat32(at, point[k], true);
      at += 4;
    }
  }
  return buffer;
}

const LINE: [number, number, number, number][] = [
  [0, 50, 0, 100],
  [1, 51, 35000, 700],
  [2, 52, 0, 1300],
];

describe("parseTrajectories", () => {
  it("reads every flight with its own points", () => {
    const got = parseTrajectories(pack([{ id: "1", points: LINE }, { id: "2", points: LINE.slice(1) }], { without_route: ["9"], new_route: ["2", "9"] }));
    expect(got.withoutRoute).toEqual(["9"]);
    expect(got.newRoute).toEqual(["2", "9"]);
    expect(got.flights.map((flight) => flight.flightId)).toEqual(["1", "2"]);
    expect(got.flights[0]).toMatchObject({ callSign: "ABC1", origin: "EGLL", destination: "EDDF", t0: 100, t1: 1300 });
    expect(got.flights[1]).toMatchObject({ callSign: undefined, t0: 700, t1: 1300, times: [700, 1300] });
    expect(got.flights[1].coords).toEqual([
      [1, 51, 35000],
      [2, 52, 0],
    ]);
  });

  it("leaves out a flight that has no line, and refuses other data", () => {
    expect(parseTrajectories(pack([{ id: "1", points: LINE.slice(0, 1) }]))).toEqual({ flights: [], withoutRoute: [], newRoute: [] });
    expect(() => parseTrajectories(new ArrayBuffer(16))).toThrow("cannot be read");
    expect(() => parseTrajectories(new ArrayBuffer(2))).toThrow("cannot be read");
  });
});

describe("an edited plan over its base", () => {
  const plan = (ids: [string, number][], withoutRoute: string[] = [], newRoute: string[] = []): PlanTrajectories => ({
    flights: ids.map(([flightId, lon]) => ({
      flightId,
      coords: [
        [0, 50, 0],
        [lon, 51, 0],
      ],
      times: [0, 1],
      t0: 0,
      t1: 1,
    })),
    withoutRoute,
    newRoute,
  });
  const base = plan([["a", 1], ["b", 1], ["c", 1], ["d", 1]]);
  const edited = plan([["b", 2], ["c", 1], ["e", 5]], ["d"], ["b", "d", "e"]);

  it("takes its own routes and all others from the base", () => {
    const day = layOverBase(base, edited);
    expect(day.map((flight) => [flight.flightId, flight.coords[1][0]])).toEqual([["a", 1], ["b", 2], ["c", 1], ["e", 5]]);
  });

  it("gives the changed routes as they were and as they are", () => {
    const { before, after } = changedRoutes(base, edited);
    expect(after.map((flight) => flight.flightId)).toEqual(["b", "e"]); // c was planned again and kept its route
    expect(before.map((flight) => flight.flightId)).toEqual(["b", "d"]); // d lost its route
  });

  it("frames flights, and leaves the far ends out when asked", () => {
    const track = (coords: number[][]) => ({ flightId: "x", coords }) as unknown as Trajectory;
    const near = Array.from({ length: 98 }, (_, i) => [i / 10, 40 + i / 100]);
    const tracks = [track(near), track([[-70, 10], [120, 60]])];
    expect(boundsOf(tracks)).toEqual([-70, 10, 120, 60]);
    expect(boundsOf(tracks, 0.02)).toEqual([0.1, 40.01, 9.6, 40.96]);
    expect(boundsOf([])).toBeNull();
    expect(boundsOf([track([[3, 4]])], 0.1)).toEqual([3, 4, 3, 4]);
  });
});

// -- map -----------------------------------------------------------------------------------------------------------------
describe("circles", () => {
  it("draws the miles as area", () => {
    expect(circleRadius(1000, 1000)).toBe(CIRCLE_MAX_RADIUS);
    expect(circleRadius(250, 1000)).toBeCloseTo(CIRCLE_MAX_RADIUS / 2);
    expect(circleRadius(0.001, 1000)).toBe(CIRCLE_MIN_RADIUS);
    expect(circleRadius(5, 0)).toBe(CIRCLE_MIN_RADIUS);
  });

  it("are filtered by kind and by words in the names and top rules", () => {
    const item = (id: string, kind: RadComponent["kind"], name: string, rule: string): RadComponent => ({
      id, label: id, name, kind, lat: 0, lon: 0, nm: 1, flights: 1, rules: 1, also: [],
      top: [{ rule, annex: "2B", nm: 1, flights: 1, text: "" }],
    });
    const all = [item("LSASFRA", "area", "Switzerland", "LS1"), item("KIFMI", "point", "KIFMI", "LF2"), item("A - B", "segment", "A - B", "LF3")];
    const ids = (text: string, route = true) =>
      filterComponents(all, { text, groups: { area: true, route, aerodrome: true } }).map((place) => place.id);
    expect(ids("")).toHaveLength(3);
    expect(ids("", false)).toEqual(["LSASFRA"]);
    expect(ids("swi ls1")).toEqual(["LSASFRA"]);
    expect(ids("lf3")).toEqual(["A - B"]);
    expect(ids("swi lf3")).toEqual([]);
  });
});

// -- edits ---------------------------------------------------------------------------------------------------------------
function item(op: BasketItem["op"], ruleId: string, fields: Record<string, string> = {}, enabled = true, annex = "2B"): BasketItem {
  return { key: basketKey(annex, ruleId), op, annex, ruleId, enabled, fields, original: {}, text: "", place: "", nm: 0, flights: 0 };
}

describe("edits", () => {
  it("sends only what is switched on, always in the same order", () => {
    const items = [item("remove", "LF2"), item("change", "LF1", { utilization: "X" }), item("remove", "LF0", {}, false)];
    const wanted = [
      { op: "change", annex: "2B", rule_id: "LF1", fields: { utilization: "X" } },
      { op: "remove", annex: "2B", rule_id: "LF2" },
    ];
    expect(activeEdits(items)).toEqual(wanted);
    expect(activeEdits([...items].reverse())).toEqual(wanted);
  });

  it("puts the id of a new rule into the column that its annex uses", () => {
    expect(activeEdits([item("add", "N1", { arr_ad: "LFPG" }, true, "3A_ARR")])[0].fields).toEqual({ arr_ad: "LFPG", arr_id: "N1" });
    expect(activeEdits([item("add", "N1", { airway: "UN1" })])[0].fields).toEqual({ airway: "UN1", rule_id: "N1" });
  });

  it("come back from a stored plan as they were sent", () => {
    const items = [item("add", "N1", { airway: "UN1" }), item("change", "LF1", { utilization: "" }), item("remove", "LF2")];
    const edits = activeEdits(items);
    expect(activeEdits(basketFromEdits(edits))).toEqual(edits);
  });

  it("are the same list whatever their order", () => {
    const a = { op: "change" as const, annex: "2B", rule_id: "X", fields: { airway: "A", utilization: "U" } };
    const b = { op: "remove" as const, annex: "2B", rule_id: "Y" };
    expect(editsKey([a, b])).toBe(editsKey([b, { ...a, fields: { utilization: "U", airway: "A" } }]));
    expect(editsKey([a])).not.toBe(editsKey([{ ...a, fields: { airway: "A", utilization: "V" } }]));
    expect(editsKey([a])).not.toBe(editsKey([b]));
  });

  it("name the columns that differ from the workbook", () => {
    expect(changedFields({ a: "1", b: "2" }, { a: " 1 ", b: "3", c: "", d: "4" })).toEqual({ b: "3", d: "4" });
    expect(changedFields({ a: "1" }, { a: "" })).toEqual({ a: "" });
  });

  it("leave a column alone in which the rows of a rule differ", () => {
    const columns = [
      { key: "airway", label: "Airway" },
      { key: "from_pt", label: "From" },
    ];
    const got = workbookValues([{ airway: "UN1", from_pt: "A" }, { airway: "UN1 ", from_pt: null }], columns);
    expect(got).toEqual({ values: { airway: "UN1", from_pt: "" }, differing: ["from_pt"] });
    expect(changedFields(got.values, got.values)).toEqual({});
  });
});

// -- results -------------------------------------------------------------------------------------------------------------
const METRICS = ["td", "hc"].map((key) => ({ key, label: key, short: key, unit: "", counts: "" })) as Metric[];
const sector = (sector_id: string, base: number[][], edited?: number[][]): SectorCounts => ({
  sector_id, base, edited, open_samples: base.map(() => 15), min_fl: null, max_fl: null,
});
const RESULT = {
  metrics: METRICS,
  sectors: [
    sector("EDYY1", [[10, 0], [20, 5]], [[12, 0], [20, 5]]),
    sector("LFEE1", [[4, 4], [0, 0]], [[4, 1], [0, 2]]),
    sector("LSAZ1", [[7, 1], [7, 1]]),
  ],
};

describe("rules that the planner cannot read", () => {
  it("are those without one readable row, unless they are cancelled", () => {
    const rule = (rule_id: string, state: PreviewRule["state"], levels: string[]): PreviewRule => ({ rule_id, annex: "2A", state, levels, reasons: [] });
    const rules = [rule("NEW", "added", ["zero"]), rule("HALF", "changed", ["full", "zero"]), rule("OUT", "removed", ["zero"]),
      rule("NONE", "changed", []), rule("GOOD", "changed", ["full"])];
    expect(unreadRules(rules).map((item) => item.rule_id)).toEqual(["NEW"]);
  });
});

describe("sector table", () => {
  const ids = (rows: { sector: SectorCounts }[]) => rows.map((row) => row.sector.sector_id);
  const any = { text: "", onlyChanged: false, direction: "any" as const, metric: null };

  it("adds up the chosen time only", () => {
    const day = sectorRows(RESULT, 0, 1);
    expect(day[0]).toMatchObject({ base: [30, 5], edited: [32, 5], delta: [2, 0] });
    expect(day[2].delta).toEqual([0, 0]); // without edited counts nothing changed
    expect(sectorRows(RESULT, 1, 1)[0].delta).toEqual([0, 0]);
    expect(sectorRows(RESULT, 1, 5)[1]).toMatchObject({ base: [0, 0], edited: [0, 2] });
  });

  it("filters by name, change and direction", () => {
    const rows = sectorRows(RESULT, 0, 1);
    expect(ids(filterSectorRows(rows, any))).toHaveLength(3);
    expect(ids(filterSectorRows(rows, { ...any, onlyChanged: true }))).toEqual(["EDYY1", "LFEE1"]);
    expect(ids(filterSectorRows(rows, { ...any, text: "edyy, lsa" }))).toEqual(["EDYY1", "LSAZ1"]);
    expect(ids(filterSectorRows(rows, { ...any, direction: "up" }))).toEqual(["EDYY1"]);
    expect(ids(filterSectorRows(rows, { ...any, direction: "down" }))).toEqual(["LFEE1"]);
    expect(ids(filterSectorRows(rows, { ...any, direction: "up", metric: 1 }))).toEqual([]);
    expect(ids(filterSectorRows(rows, { ...any, onlyChanged: true, metric: 0 }))).toEqual(["EDYY1"]);
  });

  it("sorts by any column and keeps rows without a value at the end", () => {
    const rows = sectorRows(RESULT, 0, 1);
    expect(ids(sortSectorRows(rows, { by: "sector", descending: true }, "delta"))).toEqual(["LSAZ1", "LFEE1", "EDYY1"]);
    expect(ids(sortSectorRows(rows, { by: 0, descending: true }, "base"))).toEqual(["EDYY1", "LSAZ1", "LFEE1"]);
    expect(ids(sortSectorRows(rows, { by: 1, descending: false }, "delta"))).toEqual(["LFEE1", "EDYY1", "LSAZ1"]);
    const late = sectorRows({ ...RESULT, sectors: RESULT.sectors.slice(0, 2) }, 1, 1);
    for (const descending of [true, false]) {
      expect(ids(sortSectorRows(late, { by: 1, descending }, "percent"))).toEqual(["EDYY1", "LFEE1"]); // LFEE1: 0 before, 2 after
    }
  });

  it("has no percentage for something that was not there", () => {
    expect([percentChange(0, 0), percentChange(0, 3), percentChange(4, 3)]).toEqual([0, null, -25]);
    expect([formatPercent(null), formatPercent(-25), formatPercent(2.34), formatPercent(0)]).toEqual(["new", "−25%", "+2.3%", "0.0%"]);
  });
});

describe("flight table", () => {
  // the cost of a route is some miles above the distance flown; the table shows the distance
  const flight = (flight_id: string, base_nm: number | null, edited_nm: number | null, new_route = true): ResultFlight => ({
    flight_id, origin: "EGLL", destination: flight_id === "1" ? "EDDF" : "LFPG", eobt: "", groups: ["B"], rules: ["LF1"], new_route,
    base_nm: base_nm === null ? null : base_nm + 7, edited_nm: edited_nm === null ? null : edited_nm + 3,
    base_flown_nm: base_nm, edited_flown_nm: edited_nm,
  });
  const flights = [flight("1", 100, 90), flight("2", 100, 130), flight("3", 100, null), flight("4", 80, 80, false)];

  it("finds flights by callsign, aerodrome and rule", () => {
    const found = (text: string, onlyNew = false) => filterFlights(flights, text, onlyNew, new Map([["2", "AFR22"]])).map((item) => item.flight_id);
    expect(found("afr")).toEqual(["2"]);
    expect(found("lf1 eddf")).toEqual(["1"]);
    expect(found("", true)).toEqual(["1", "2", "3"]);
  });

  it("sorts by change, with lost routes at the end", () => {
    const order = (descending: boolean) => sortFlights(flights, { by: "delta", descending }).map((item) => item.flight_id);
    expect(order(false)).toEqual(["1", "4", "2", "3"]);
    expect(order(true)).toEqual(["2", "4", "1", "3"]);
    expect(flights.map(flightDelta)).toEqual([-10, 30, null, 0]);
  });
});

describe("the clock on the counts", () => {
  const slots = [0, 1, 2].map((index) => ({ index, start_s: index * 1800, end_s: (index + 1) * 1800, label: "" }));

  it("names the half hour that holds a time", () => {
    expect([0, 1799, 1800, 5399].map((t) => slotAt(slots, t))).toEqual([0, 0, 1, 2]);
    expect([-1, 5400, 90000].map((t) => slotAt(slots, t))).toEqual([null, null, null]);
  });
});

// -- text and requests ---------------------------------------------------------------------------------------------------
describe("text", () => {
  it("shows numbers the way people read them", () => {
    expect([formatNm(12.34), formatNm(1234.5), formatNm(7), formatNm(null)]).toEqual(["12.3", "1,235", "7", "–"]);
    expect([formatSigned(5), formatSigned(-1200), formatSigned(0), formatSigned(null)]).toEqual(["+5", "−1,200", "0", "–"]);
    expect([formatDuration(42), formatDuration(600), formatDuration(7200)]).toEqual(["40 s", "10 min", "2.0 h"]);
    expect([formatLevels(245, 999), formatLevels(0, 195), formatLevels(null, 1)]).toEqual(["FL245–unl.", "FL0–195", ""]);
  });

  it("reads each form of error that the server sends", () => {
    expect(readErrorAnswer({ detail: "no plan" }, "x")).toEqual({ message: "no plan", code: "" });
    expect(readErrorAnswer({ detail: { code: "not_prepared", message: "later" } }, "x")).toEqual({ message: "later", code: "not_prepared" });
    expect(readErrorAnswer({ detail: [{ msg: "a" }, { msg: "b" }] }, "x").message).toBe("a; b");
    expect(readErrorAnswer({ error: "down" }, "x").message).toBe("down");
    expect(readErrorAnswer(null, "x").message).toBe("x");
  });
});

describe("requests", () => {
  it("name the plan in the address and pass errors on with their code", async () => {
    const fetched = vi.mocked(authFetch);
    fetched.mockResolvedValueOnce(Response.json({ total: 0 }));
    await dynamicRadApi.rules("p 1", { q: "", annex: "2B", withShare: true, sort: "nm" }, 50);
    expect(fetched.mock.calls[0][0]).toBe("/api/dynamic_rad/rules?plan=p+1&annex=2B&with_share=true&sort=nm&offset=50&limit=50");
    fetched.mockResolvedValueOnce(Response.json({ detail: { code: "not_prepared", message: "later" } }, { status: 409 }));
    await expect(dynamicRadApi.components("p")).rejects.toMatchObject({ status: 409, code: "not_prepared", message: "later" });
    fetched.mockResolvedValueOnce(new Response("<html>", { status: 500 }));
    await expect(dynamicRadApi.result("p")).rejects.toBeInstanceOf(DynamicRadError);
  });

  it("ask for the flights of a rule or of a place, and for the routes of one flight", async () => {
    const fetched = vi.mocked(authFetch);
    fetched.mockReset();
    fetched.mockImplementation(async () => Response.json({ flights: [] }));
    await dynamicRadApi.ruleFlights("p", { rule: "LF 1" });
    await dynamicRadApi.ruleFlights("p", { componentId: "area:LFFF" });
    await dynamicRadApi.flight("p", "26");
    expect(fetched.mock.calls.map((call) => call[0])).toEqual([
      "/api/dynamic_rad/rule_flights?plan=p&rule=LF+1",
      "/api/dynamic_rad/rule_flights?plan=p&component_id=area%3ALFFF",
      "/api/dynamic_rad/flight?plan=p&flight_id=26",
    ]);
  });

  it("say that the routes of a plan cannot be loaded, with the status of the server", async () => {
    vi.mocked(authFetch).mockReset();
    vi.mocked(authFetch).mockResolvedValueOnce(new Response("{}", { status: 409 }));
    await expect(dynamicRadApi.trajectories("p")).rejects.toMatchObject({ name: "DynamicRadError", status: 409 });
    expect(vi.mocked(authFetch).mock.calls[0][0]).toBe("/api/dynamic_rad/trajectories?plan=p");
  });
});
