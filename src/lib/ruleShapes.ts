// A RAD rule drawn on the map: the areas, points and links that the backend reads from the rule (`rad2.runs.shapes`),
// and how each role looks. Nothing here needs a browser.

export const SHAPE_ROLES = [
  "banned",
  "only",
  "compulsory",
  "capped",
  "limited",
  "free_route",
  "anchor",
  "via",
  "except",
  "entry",
  "exit",
  "entry_exit",
  "intermediate",
  "arrival",
  "departure",
  "arrival_departure",
  "offload",
  "onload",
] as const;
export type ShapeRole = (typeof SHAPE_ROLES)[number];
export type LinkKind = "airway" | "direct" | "then" | "any";

export interface ShapeArea {
  role: ShapeRole;
  label: string;
  name: string;
  note: string;
  lat: number;
  lon: number;
  min_fl: number;
  max_fl: number;
  outline: GeoJSON.Geometry;
}

export interface ShapePoint {
  role: ShapeRole;
  kind: "point" | "aerodrome";
  label: string;
  note: string;
  lat: number;
  lon: number;
}

export interface ShapeLink {
  role: ShapeRole;
  kind: LinkKind;
  label: string;
  note: string;
  /** Passed from its first point to its last. */
  arrow: boolean;
  path: [number, number][];
}

export interface RuleShape {
  /** The name it was asked by: a rule of a plan or of the workbook. */
  rule: string;
  rule_id: string;
  annex: string;
  text: string;
  /** Of the blocks of the rule: `not_available`, `only_available`, `compulsory`, `level_cap`, `direct_limits`, `free_route`. */
  effects: string[];
  areas: ShapeArea[];
  points: ShapePoint[];
  links: ShapeLink[];
  /** What the rule names and the map cannot show: groups of aerodromes, whole airways, procedures. */
  undrawn: string[];
  /** West, south, east, north. Null when nothing of the rule has a place. */
  bounds: [number, number, number, number] | null;
}

/** The roles as the legend shows them: some share one look. */
export const LEGEND_KEYS = [
  "banned",
  "only",
  "compulsory",
  "limit",
  "area",
  "via",
  "except",
  "entry",
  "exit",
  "entry_exit",
  "intermediate",
  "connecting",
  "offload",
  "onload",
] as const;
export type LegendKey = (typeof LEGEND_KEYS)[number];
/** How an area is filled: crossed stripes, stripes one way, a tint, or only its outline. */
export type AreaFill = "cross" | "stripe" | "tint" | "none";

const KEY_OF: Record<ShapeRole, LegendKey> = {
  banned: "banned",
  only: "only",
  compulsory: "compulsory",
  capped: "limit",
  limited: "limit",
  free_route: "area",
  anchor: "area",
  via: "via",
  except: "except",
  entry: "entry",
  exit: "exit",
  entry_exit: "entry_exit",
  intermediate: "intermediate",
  arrival: "connecting",
  departure: "connecting",
  arrival_departure: "connecting",
  offload: "offload",
  onload: "onload",
};

export function legendKey(role: ShapeRole): LegendKey {
  return KEY_OF[role] ?? "via";
}

/**
 * Red is what is closed. The five colours of the free-route points are steps of the page's own palette for the dark map;
 * a marker also carries its letter, so that no role is told by its colour alone.
 */
export const LEGEND: Record<LegendKey, { color: string; letter: string; fill: AreaFill; label: string; hint: string }> = {
  banned: { color: "#ef4444", letter: "", fill: "cross", label: "Closed", hint: "Not available for the traffic of the rule" },
  only: { color: "#d28e05", letter: "", fill: "stripe", label: "Only for some", hint: "Only available for the traffic of the rule" },
  compulsory: { color: "#338ced", letter: "", fill: "tint", label: "Compulsory", hint: "The traffic of the rule must pass here" },
  limit: { color: "#9887ef", letter: "", fill: "tint", label: "Limit", hint: "Airspace with a level cap or with limits for directs" },
  area: { color: "#e2e8f0", letter: "", fill: "none", label: "Where", hint: "The area or aerodrome that the rule is about" },
  via: { color: "#f8fafc", letter: "", fill: "none", label: "Traffic", hint: "The traffic that the rule is about: VIA, DEP, ARR, crossing" },
  except: { color: "#0aac23", letter: "", fill: "none", label: "Excepted", hint: "Traffic that the rule leaves out (EXC)" },
  entry: { color: "#00a888", letter: "E", fill: "none", label: "Entry", hint: "Free-route entry point (E)" },
  exit: { color: "#e76624", letter: "X", fill: "none", label: "Exit", hint: "Free-route exit point (X)" },
  entry_exit: { color: "#e24d8b", letter: "EX", fill: "none", label: "Entry and exit", hint: "Free-route entry and exit point (EX)" },
  intermediate: { color: "#338ced", letter: "I", fill: "none", label: "Intermediate", hint: "Free-route intermediate point (I)" },
  connecting: { color: "#d28e05", letter: "A", fill: "none", label: "Arrival or departure", hint: "Arrival or departure connecting point (A, D)" },
  // the two sides of a reroute scenario: stripes for what the traffic leaves, a tint for where it should go
  offload: { color: "#ef4444", letter: "", fill: "stripe", label: "Off-load", hint: "Off-load area: closed for the traffic of the scenario while it is on" },
  onload: { color: "#22c55e", letter: "", fill: "tint", label: "On-load", hint: "On-load area: where the traffic of the scenario is expected to go" },
};

/** The letter in the marker of a point. */
export function letterOf(role: ShapeRole): string {
  if (role === "arrival") return "A";
  if (role === "departure") return "D";
  if (role === "arrival_departure") return "AD";
  return LEGEND[legendKey(role)].letter;
}

/** The marker of a point: one image per look, made by `ruleShapeImages`. */
export function markerId(role: ShapeRole, kind: "point" | "aerodrome"): string {
  const key = legendKey(role);
  return `rad-mark-${key}-${kind === "aerodrome" ? "ad" : "pt"}${key === "connecting" ? `-${letterOf(role)}` : ""}`;
}

export const EFFECT_TEXT: Record<string, string> = {
  not_available: "Not available for the traffic shown",
  only_available: "Only available for the traffic shown",
  compulsory: "Compulsory for the traffic shown",
  level_cap: "Level cap for the traffic shown",
  direct_limits: "Limits for directs in this airspace",
  free_route: "Free-route area with its entry, exit and intermediate points",
  reroute: "Reroute scenario: off-load areas closed for the traffic shown, which is expected in the on-load areas",
};

export function effectText(shape: Pick<RuleShape, "effects">): string {
  return shape.effects.map((effect) => EFFECT_TEXT[effect] ?? effect).join("; then: ");
}

/** Whether the map has anything to draw for the rule. */
export function isDrawn(shape: RuleShape): boolean {
  return shape.areas.length + shape.points.length + shape.links.length > 0;
}

/** How many parts of each look the rules have, in the order of the legend. */
export function legendOf(shapes: readonly RuleShape[]): { key: LegendKey; count: number }[] {
  const counts = new Map<LegendKey, number>();
  for (const shape of shapes) {
    for (const part of [...shape.areas, ...shape.points, ...shape.links]) {
      const key = legendKey(part.role);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return LEGEND_KEYS.filter((key) => counts.has(key)).map((key) => ({ key, count: counts.get(key) ?? 0 }));
}

export type ShapeLayers = {
  areas: GeoJSON.FeatureCollection;
  /** Where the name of an area stands. */
  areaLabels: GeoJSON.FeatureCollection;
  links: GeoJSON.FeatureCollection;
  points: GeoJSON.FeatureCollection;
};

function tip(what: string, key: LegendKey, note: string): string {
  return [what, LEGEND[key].hint, note].filter(Boolean).join("\n");
}

/** The rules as map features. Parts whose look is in `hidden` are left out. Later rules lie on top. */
export function shapeLayers(shapes: readonly RuleShape[], hidden: ReadonlySet<LegendKey> = new Set()): ShapeLayers {
  const areas: GeoJSON.Feature[] = [];
  const areaLabels: GeoJSON.Feature[] = [];
  const links: GeoJSON.Feature[] = [];
  const points: GeoJSON.Feature[] = [];
  for (const shape of shapes) {
    for (const area of shape.areas) {
      const key = legendKey(area.role);
      if (hidden.has(key)) continue;
      const { color, fill } = LEGEND[key];
      const levels = area.max_fl > area.min_fl ? `FL${Math.round(area.min_fl)} to FL${Math.round(area.max_fl)}` : "";
      const properties = {
        rule: shape.rule,
        key,
        color,
        fill,
        label: area.name || area.label,
        tip: tip(`${area.name || area.label}${area.name && area.name !== area.label ? ` (${area.label})` : ""}`, key, [area.note, levels].filter(Boolean).join("; ")),
      };
      areas.push({ type: "Feature", geometry: area.outline, properties });
      areaLabels.push({ type: "Feature", geometry: { type: "Point", coordinates: [area.lon, area.lat] }, properties });
    }
    for (const link of shape.links) {
      const key = legendKey(link.role);
      if (hidden.has(key) || link.path.length < 2) continue;
      const what = link.kind === "airway" ? `Along ${link.label}` : link.kind === "direct" ? "Direct" : link.kind === "any" ? "Any route between" : "Then";
      links.push({
        type: "Feature",
        geometry: { type: "LineString", coordinates: link.path },
        properties: {
          rule: shape.rule,
          key,
          color: LEGEND[key].color,
          kind: link.kind,
          label: link.kind === "airway" ? link.label : "",
          arrow: link.arrow,
          tip: tip(what, key, link.note),
        },
      });
    }
    for (const point of shape.points) {
      const key = legendKey(point.role);
      if (hidden.has(key)) continue;
      points.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [point.lon, point.lat] },
        properties: {
          rule: shape.rule,
          key,
          color: LEGEND[key].color,
          image: markerId(point.role, point.kind),
          label: point.label,
          // what the rule itself is about is drawn over the traffic it names
          rank: key === "via" || key === "except" ? 1 : 0,
          tip: tip(point.kind === "aerodrome" ? `${point.label} aerodrome` : point.label, key, point.note),
        },
      });
    }
  }
  const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: "FeatureCollection", features });
  return { areas: collection(areas), areaLabels: collection(areaLabels), links: collection(links), points: collection(points) };
}

/** West, south, east, north of the rules together; null when none has a place. */
export function shapeBounds(shapes: readonly RuleShape[]): [number, number, number, number] | null {
  const boxes = shapes.map((shape) => shape.bounds).filter((box): box is [number, number, number, number] => box !== null);
  if (!boxes.length) return null;
  return [
    Math.min(...boxes.map((box) => box[0])),
    Math.min(...boxes.map((box) => box[1])),
    Math.max(...boxes.map((box) => box[2])),
    Math.max(...boxes.map((box) => box[3])),
  ];
}
