"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import maplibregl, { LngLatBoundsLike } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Maximize2, X } from "lucide-react";

import { createMapStyle } from "@/lib/mapStyle";
import { fetchTrafficVolumeFeature, getCachedTrafficVolumeFeature } from "@/lib/trafficVolumes";
import type { TrafficVolumeFeature } from "@/lib/trafficVolumes";
import { DELAY_BUCKETS, delayBucketIndex } from "@/lib/agentPlanStats";
import type { Trajectory } from "@/lib/models";
import ShimmeringText from "./ShimmeringText";
import { useSimStore } from "./useSimStore";
import { useThemeStore } from "./useThemeStore";

export interface PlanMapFlight {
  flightId: string;
  delayMinutes: number;
}

/** A plan of regulations shows the first two, a plan of direct delays (MILP) the last two. */
export type PlanMapVolumeRole = "regulated" | "defining" | "relieved" | "worsened";

export interface PlanMapVolume {
  trafficVolumeId: string;
  role: PlanMapVolumeRole;
  /** Short lines shown in the hover tooltip, e.g. "3 regulations · 41 flights". */
  details?: string[];
}

export interface PlanMapFocus {
  label: string;
  flightIds: string[];
  volumeIds: string[];
}

interface AgentPlanSpatialMapProps {
  flights: PlanMapFlight[];
  volumes: PlanMapVolume[];
  /** Volume roles in the legend: the main one first, drawn on top. */
  roles?: readonly PlanMapVolumeRole[];
  /** False when the paths would hide the volumes; the legend switches them on. */
  flightsInitiallyVisible?: boolean;
  /** Why flight paths are missing, when the reason is known. */
  missingPathsNote?: string;
  focus?: PlanMapFocus | null;
  onClearFocus?: () => void;
  loading?: boolean;
  className?: string;
}

// One-hue ordinal ramp for delay (dark = short, light = long) and two
// categorical hues for the volume roles, checked for colour-vision safety.
export const DELAY_BUCKET_COLORS = ["#1757ac", "#257de0", "#6aabf1", "#b6d5f8"] as const;
interface RoleStyle {
  color: string;
  label: string;
  legend: string;
  title: string;
  fillOpacity: number;
  lineWidth: number;
  /** Write the id of the volume on the map. */
  labelled: boolean;
}

const ROLES: Record<PlanMapVolumeRole, RoleStyle> = {
  regulated: {
    color: "#e76624",
    label: "Regulated TV",
    legend: "regulated TVs",
    title: "Traffic volumes where a rate is applied",
    fillOpacity: 0.2,
    lineWidth: 1.8,
    labelled: true,
  },
  defining: {
    color: "#00a888",
    label: "Other defining volume",
    legend: "other defining volumes",
    title: "Other volumes that the regulated flows are defined by",
    fillOpacity: 0.1,
    lineWidth: 1.2,
    labelled: false,
  },
  relieved: {
    color: "#00a888",
    label: "Relieved TV",
    legend: "relieved TVs",
    title: "Traffic volumes with fewer overloaded time bins after the plan",
    fillOpacity: 0.1,
    lineWidth: 1.2,
    labelled: false,
  },
  worsened: {
    color: "#e76624",
    label: "Worsened TV",
    legend: "worsened TVs",
    title: "Traffic volumes with more overloaded time bins after the plan",
    fillOpacity: 0.2,
    lineWidth: 1.8,
    labelled: true,
  },
};
// Drawing order, from the bottom up.
const ROLE_ORDER: readonly PlanMapVolumeRole[] = ["defining", "relieved", "regulated", "worsened"];
const REGULATION_ROLES: readonly PlanMapVolumeRole[] = ["regulated", "defining"];
const fillLayer = (role: PlanMapVolumeRole) => `plan-volumes-${role}-fill`;
const lineLayer = (role: PlanMapVolumeRole) => `plan-volumes-${role}-line`;

const VOLUME_SOURCE = "plan-volumes";
const FLIGHT_SOURCE = "plan-flights";
const LAYERS = {
  flights: "plan-flights-line",
  points: "plan-volumes-point",
  labels: "plan-volumes-label",
} as const;

type LayerGroup = "flights" | PlanMapVolumeRole;

const GROUP_LAYERS: Record<LayerGroup, string[]> = {
  flights: [LAYERS.flights],
  regulated: [fillLayer("regulated"), lineLayer("regulated")],
  defining: [fillLayer("defining"), lineLayer("defining")],
  relieved: [fillLayer("relieved"), lineLayer("relieved")],
  worsened: [fillLayer("worsened"), lineLayer("worsened")],
};

function labelFilter(roles: readonly PlanMapVolumeRole[]): maplibregl.FilterSpecification {
  const labelled = roles.filter((role) => ROLES[role].labelled);
  return ["all", ["in", ["get", "role"], ["literal", labelled]], ["boolean", ["get", "focused"], true]];
}

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

interface HoverInfo {
  x: number;
  y: number;
  title: string;
  lines: string[];
}

function extendBounds(bounds: [number, number, number, number] | null, value: unknown): [number, number, number, number] | null {
  if (!Array.isArray(value)) return bounds;
  if (typeof value[0] === "number" && typeof value[1] === "number") {
    const lon = value[0];
    const lat = value[1];
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return bounds;
    if (!bounds) return [lon, lat, lon, lat];
    return [
      Math.min(bounds[0], lon),
      Math.min(bounds[1], lat),
      Math.max(bounds[2], lon),
      Math.max(bounds[3], lat),
    ];
  }
  let next = bounds;
  for (const nested of value) next = extendBounds(next, nested);
  return next;
}

function mergeBoxes(boxes: Array<[number, number, number, number]>): [number, number, number, number] | null {
  let merged: [number, number, number, number] | null = null;
  for (const box of boxes) {
    merged = merged
      ? [
          Math.min(merged[0], box[0]),
          Math.min(merged[1], box[1]),
          Math.max(merged[2], box[2]),
          Math.max(merged[3], box[3]),
        ]
      : box;
  }
  return merged;
}

/**
 * Leaves out the few volumes that lie far from the rest (a remote oceanic or
 * island sector), so the first view shows the core of the plan at a useful
 * zoom. They stay on the map; zooming out shows them.
 */
function dropOutlyingBoxes(boxes: Array<[number, number, number, number]>): Array<[number, number, number, number]> {
  if (boxes.length < 10) return boxes;
  const centers = boxes.map((box) => [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]);
  const range = (axis: 0 | 1): [number, number] => {
    const sorted = centers.map((center) => center[axis]).sort((a, b) => a - b);
    const at = (q: number) => sorted[Math.round((sorted.length - 1) * q)];
    const spread = at(0.9) - at(0.1);
    return [at(0.1) - spread * 0.75, at(0.9) + spread * 0.75];
  };
  const lon = range(0);
  const lat = range(1);
  const kept = boxes.filter((_, index) => {
    const [x, y] = centers[index];
    return x >= lon[0] && x <= lon[1] && y >= lat[0] && y <= lat[1];
  });
  return kept.length >= boxes.length * 0.8 ? kept : boxes;
}

function toBoundsLike(bounds: [number, number, number, number] | null): LngLatBoundsLike | null {
  if (!bounds) return null;
  const pad = bounds[2] - bounds[0] < 1e-4 && bounds[3] - bounds[1] < 1e-4 ? 0.75 : 0;
  return [
    [bounds[0] - pad, bounds[1] - pad],
    [bounds[2] + pad, bounds[3] + pad],
  ];
}

function formatDelay(minutes: number): string {
  return `${Math.round(minutes)} min`;
}

/**
 * Combined map of a plan: its traffic volumes by role (regulated and defining
 * ones, or relieved and worsened ones) and the delayed flights coloured by
 * delay. A focus dims everything outside one regulation.
 */
export default function AgentPlanSpatialMap({
  flights,
  volumes,
  roles = REGULATION_ROLES,
  flightsInitiallyVisible = true,
  missingPathsNote,
  focus = null,
  onClearFocus,
  loading = false,
  className = "",
}: AgentPlanSpatialMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [visible, setVisible] = useState<Record<LayerGroup, boolean>>({
    flights: flightsInitiallyVisible,
    regulated: true,
    defining: true,
    relieved: true,
    worsened: true,
  });
  const [volumeFeatures, setVolumeFeatures] = useState<Map<string, TrafficVolumeFeature>>(new Map());
  const [volumesLoading, setVolumesLoading] = useState(false);

  const theme = useThemeStore((state) => state.theme);
  const simFlights = useSimStore((state) => state.flights);

  const flightsById = useMemo(() => {
    const lookup = new Map<string, Trajectory>();
    for (const flight of simFlights) lookup.set(String(flight.flightId), flight);
    return lookup;
  }, [simFlights]);

  const volumeIdsKey = useMemo(
    () => Array.from(new Set(volumes.map((volume) => volume.trafficVolumeId))).sort().join("|"),
    [volumes],
  );

  useEffect(() => {
    let cancelled = false;
    const ids = volumeIdsKey ? volumeIdsKey.split("|") : [];
    const loaded = new Map<string, TrafficVolumeFeature>();
    const missing: string[] = [];
    for (const id of ids) {
      const cached = getCachedTrafficVolumeFeature(id);
      if (cached) loaded.set(id, cached);
      else missing.push(id);
    }
    setVolumeFeatures(new Map(loaded));
    if (missing.length === 0) {
      setVolumesLoading(false);
      return;
    }
    setVolumesLoading(true);
    Promise.all(
      missing.map((id) =>
        fetchTrafficVolumeFeature(id)
          .then((feature) => [id, feature] as const)
          .catch(() => [id, null] as const),
      ),
    ).then((results) => {
      if (cancelled) return;
      for (const [id, feature] of results) {
        if (feature) loaded.set(id, feature);
      }
      setVolumeFeatures(new Map(loaded));
      setVolumesLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [volumeIdsKey]);

  const focusFlightIds = useMemo(() => (focus ? new Set(focus.flightIds) : null), [focus]);
  const focusVolumeIds = useMemo(() => (focus ? new Set(focus.volumeIds) : null), [focus]);

  const volumeCollection = useMemo<GeoJSON.FeatureCollection>(() => {
    const features: GeoJSON.Feature[] = [];
    for (const volume of volumes) {
      const feature = volumeFeatures.get(volume.trafficVolumeId);
      if (!feature?.geometry) continue;
      features.push({
        type: "Feature",
        geometry: feature.geometry,
        properties: {
          id: volume.trafficVolumeId,
          role: volume.role,
          details: (volume.details ?? []).join("\n"),
          focused: focusVolumeIds ? focusVolumeIds.has(volume.trafficVolumeId) : true,
        },
      });
    }
    return { type: "FeatureCollection", features };
  }, [volumes, volumeFeatures, focusVolumeIds]);

  const { flightCollection, drawnFlightCount } = useMemo(() => {
    const features: GeoJSON.Feature[] = [];
    for (const flight of flights) {
      const trajectory = flightsById.get(flight.flightId);
      if (!trajectory?.coords || trajectory.coords.length < 2) continue;
      features.push({
        type: "Feature",
        geometry: {
          type: "LineString",
          coordinates: trajectory.coords.map(([lon, lat]) => [lon, lat]),
        },
        properties: {
          flightId: flight.flightId,
          callSign: trajectory.callSign ?? flight.flightId,
          route: `${trajectory.origin ?? "—"} → ${trajectory.destination ?? "—"}`,
          delay: flight.delayMinutes,
          bucket: delayBucketIndex(flight.delayMinutes),
          focused: focusFlightIds ? focusFlightIds.has(flight.flightId) : true,
        },
      });
    }
    // Longest delays last so they are drawn on top.
    features.sort((a, b) => Number(a.properties?.delay ?? 0) - Number(b.properties?.delay ?? 0));
    return {
      flightCollection: { type: "FeatureCollection", features } as GeoJSON.FeatureCollection,
      drawnFlightCount: features.length,
    };
  }, [flights, flightsById, focusFlightIds]);

  const fitBounds = useMemo<LngLatBoundsLike | null>(() => {
    const boxes: Array<[number, number, number, number]> = [];
    for (const feature of volumeCollection.features) {
      if (focusVolumeIds && !feature.properties?.focused) continue;
      const box = extendBounds(null, (feature.geometry as { coordinates?: unknown }).coordinates);
      if (box) boxes.push(box);
    }
    const volumeBounds = mergeBoxes(focusVolumeIds ? boxes : dropOutlyingBoxes(boxes));
    if (volumeBounds) return toBoundsLike(volumeBounds);
    let flightBounds: [number, number, number, number] | null = null;
    for (const feature of flightCollection.features) {
      if (focusFlightIds && !feature.properties?.focused) continue;
      flightBounds = extendBounds(flightBounds, (feature.geometry as { coordinates?: unknown }).coordinates);
    }
    return toBoundsLike(flightBounds);
  }, [volumeCollection, flightCollection, focusVolumeIds, focusFlightIds]);

  const fitBoundsRef = useRef<LngLatBoundsLike | null>(null);
  fitBoundsRef.current = fitBounds;

  const fitToContent = useCallback((animate: boolean) => {
    const map = mapRef.current;
    const bounds = fitBoundsRef.current;
    if (!map || !bounds) return;
    // More room at the bottom: the legend sits over the map there.
    const container = map.getContainer();
    const small = container.clientHeight < 300 || container.clientWidth < 360;
    map.fitBounds(bounds, {
      padding: small ? 24 : { top: 44, left: 36, right: 36, bottom: 96 },
      maxZoom: 7.5,
      duration: animate ? 500 : 0,
    });
  }, []);

  // True once the user has panned or zoomed; a resize then keeps their view.
  const userMovedRef = useRef(false);

  useEffect(() => {
    if (!containerRef.current) return;
    setMapReady(false);
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: createMapStyle(theme, 512),
      center: [6, 48],
      zoom: 3.5,
      attributionControl: false,
      dragRotate: false,
      touchPitch: false,
      pitchWithRotate: false,
      renderWorldCopies: false,
      cooperativeGestures: true,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    mapRef.current = map;

    const handleLoad = () => {
      map.addSource(VOLUME_SOURCE, { type: "geojson", data: EMPTY });
      map.addSource(FLIGHT_SOURCE, { type: "geojson", data: EMPTY });
      const polygons: maplibregl.FilterSpecification = ["!=", ["geometry-type"], "Point"];
      const dimmed = (on: number, off: number): maplibregl.ExpressionSpecification => [
        "case",
        ["boolean", ["get", "focused"], true],
        on,
        off,
      ];
      for (const role of ROLE_ORDER) {
        const style = ROLES[role];
        const filter: maplibregl.FilterSpecification = ["all", polygons, ["==", ["get", "role"], role]];
        map.addLayer({
          id: fillLayer(role),
          type: "fill",
          source: VOLUME_SOURCE,
          filter,
          paint: { "fill-color": style.color, "fill-opacity": dimmed(style.fillOpacity, 0.02) },
        });
        map.addLayer({
          id: lineLayer(role),
          type: "line",
          source: VOLUME_SOURCE,
          filter,
          paint: {
            "line-color": style.color,
            "line-width": style.lineWidth,
            "line-opacity": dimmed(0.9, 0.12),
          },
        });
      }
      map.addLayer({
        id: LAYERS.flights,
        type: "line",
        source: FLIGHT_SOURCE,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": [
            "match",
            ["get", "bucket"],
            0,
            DELAY_BUCKET_COLORS[0],
            1,
            DELAY_BUCKET_COLORS[1],
            2,
            DELAY_BUCKET_COLORS[2],
            DELAY_BUCKET_COLORS[3],
          ],
          "line-width": ["interpolate", ["linear"], ["zoom"], 3, 1, 7, 2],
          "line-opacity": dimmed(0.7, 0.05),
        },
      });
      map.addLayer({
        id: LAYERS.points,
        type: "circle",
        source: VOLUME_SOURCE,
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-color": [
            "match",
            ["get", "role"],
            ["regulated", "worsened"],
            ROLES.regulated.color,
            ROLES.defining.color,
          ],
          "circle-radius": 5,
          "circle-opacity": dimmed(0.95, 0.15),
          "circle-stroke-color": "#020617",
          "circle-stroke-width": 1.5,
        },
      });
      map.addLayer({
        id: LAYERS.labels,
        type: "symbol",
        source: VOLUME_SOURCE,
        filter: labelFilter(ROLE_ORDER),
        layout: {
          "text-field": ["get", "id"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 11,
          "text-padding": 4,
        },
        paint: {
          "text-color": "#f8fafc",
          "text-halo-color": "#020617",
          "text-halo-width": 1.4,
        },
      });
      setMapReady(true);
      map.resize();
    };
    map.on("load", handleLoad);

    const handleMove = (event: maplibregl.MapMouseEvent) => {
      const { x, y } = event.point;
      const hitLayers = [LAYERS.flights, LAYERS.points, ...ROLE_ORDER.map(fillLayer)].filter((id) =>
        map.getLayer(id),
      );
      if (hitLayers.length === 0) return;
      const hits = map.queryRenderedFeatures(
        [
          [x - 4, y - 4],
          [x + 4, y + 4],
        ],
        { layers: hitLayers },
      );
      const active = hits.filter((hit) => hit.properties?.focused !== false);
      const flight = active
        .filter((hit) => hit.layer.id === LAYERS.flights)
        .sort((a, b) => Number(b.properties?.delay ?? 0) - Number(a.properties?.delay ?? 0))[0];
      if (flight) {
        map.getCanvas().style.cursor = "pointer";
        setHover({
          x,
          y,
          title: String(flight.properties?.callSign ?? flight.properties?.flightId ?? "Flight"),
          lines: [String(flight.properties?.route ?? ""), `Delay ${formatDelay(Number(flight.properties?.delay ?? 0))}`],
        });
        return;
      }
      const seen = new Set<string>();
      const volumeHits = active.filter((hit) => {
        const id = String(hit.properties?.id ?? "");
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      });
      if (volumeHits.length === 0) {
        map.getCanvas().style.cursor = "";
        setHover(null);
        return;
      }
      volumeHits.sort(
        (a, b) => ROLE_ORDER.indexOf(b.properties?.role) - ROLE_ORDER.indexOf(a.properties?.role),
      );
      const [first, ...rest] = volumeHits;
      const role = first.properties?.role as PlanMapVolumeRole;
      const details = String(first.properties?.details ?? "").split("\n").filter(Boolean);
      const lines = [ROLES[role].label, ...details];
      if (rest.length > 0) {
        const names = rest.slice(0, 4).map((hit) => String(hit.properties?.id));
        lines.push(`Also here: ${names.join(", ")}${rest.length > 4 ? ` +${rest.length - 4}` : ""}`);
      }
      map.getCanvas().style.cursor = "pointer";
      setHover({ x, y, title: String(first.properties?.id), lines });
    };
    const handleLeave = () => {
      map.getCanvas().style.cursor = "";
      setHover(null);
    };
    map.on("mousemove", handleMove);
    map.on("mouseout", handleLeave);

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    (map.getSource(VOLUME_SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(volumeCollection);
    (map.getSource(FLIGHT_SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(flightCollection);
  }, [mapReady, volumeCollection, flightCollection]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    for (const group of Object.keys(GROUP_LAYERS) as LayerGroup[]) {
      for (const layerId of GROUP_LAYERS[group]) {
        if (map.getLayer(layerId)) {
          map.setLayoutProperty(layerId, "visibility", visible[group] ? "visible" : "none");
        }
      }
    }
    if (map.getLayer(LAYERS.points)) {
      const shown = ROLE_ORDER.filter((role) => visible[role]);
      map.setFilter(LAYERS.points, [
        "all",
        ["==", ["geometry-type"], "Point"],
        ["in", ["get", "role"], ["literal", shown]],
      ]);
    }
    if (map.getLayer(LAYERS.labels)) {
      map.setFilter(LAYERS.labels, labelFilter(ROLE_ORDER.filter((role) => visible[role])));
    }
  }, [mapReady, visible]);

  // Refit when the content or the focus changes, not on every hover or toggle.
  const fitKey = useMemo(() => JSON.stringify(fitBounds), [fitBounds]);
  const firstFit = useRef(true);
  useEffect(() => {
    if (!mapReady || !fitBoundsRef.current) return;
    fitToContent(!firstFit.current);
    firstFit.current = false;
    userMovedRef.current = false;
  }, [mapReady, fitKey, fitToContent]);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !containerRef.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      map.resize();
      if (!userMovedRef.current) fitToContent(false);
    });
    observer.observe(containerRef.current);
    const markMoved = (event: { originalEvent?: unknown }) => {
      if (event.originalEvent) userMovedRef.current = true;
    };
    map.on("movestart", markMoved);
    return () => {
      observer.disconnect();
      map.off("movestart", markMoved);
    };
  }, [mapReady, fitToContent]);

  const bucketCounts = useMemo(() => {
    const counts = DELAY_BUCKETS.map(() => 0);
    for (const flight of flights) {
      if (focusFlightIds && !focusFlightIds.has(flight.flightId)) continue;
      if (flight.delayMinutes > 0) counts[delayBucketIndex(flight.delayMinutes)] += 1;
    }
    return counts;
  }, [flights, focusFlightIds]);

  const roleCounts = useMemo(() => {
    const counts: Record<PlanMapVolumeRole, number> = { regulated: 0, defining: 0, relieved: 0, worsened: 0 };
    for (const volume of volumes) {
      if (focusVolumeIds && !focusVolumeIds.has(volume.trafficVolumeId)) continue;
      counts[volume.role] += 1;
    }
    return counts;
  }, [volumes, focusVolumeIds]);

  const shownFlightCount = focusFlightIds ? focusFlightIds.size : flights.length;
  const missingPaths = flights.length - drawnFlightCount;
  const isEmpty = !loading && !volumesLoading && flights.length === 0 && volumes.length === 0;

  const toggle = (group: LayerGroup) => setVisible((current) => ({ ...current, [group]: !current[group] }));
  const chipClass = (on: boolean) =>
    `flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition ${
      on
        ? "border-white/15 bg-white/10 text-white/85 hover:bg-white/15"
        : "border-white/10 bg-transparent text-white/40 line-through hover:text-white/60"
    }`;

  return (
    <div className={`relative overflow-hidden rounded-xl border border-white/10 bg-slate-950/70 ${className}`}>
      <div ref={containerRef} className="absolute inset-0" />

      <div className="pointer-events-none absolute left-3 top-3 flex max-w-[calc(100%-5rem)] flex-wrap items-center gap-2">
        {focus ? (
          <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-emerald-400/40 bg-slate-950/85 px-2.5 py-1.5 text-xs text-white/90 backdrop-blur">
            <span className="text-[10px] uppercase tracking-wide text-emerald-200/80">Focus</span>
            <span className="font-semibold">{focus.label}</span>
            {onClearFocus && (
              <button
                type="button"
                onClick={onClearFocus}
                className="rounded p-0.5 text-white/60 transition hover:bg-white/10 hover:text-white"
                aria-label="Show the whole plan on the map"
                title="Show the whole plan"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => fitToContent(true)}
          className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-950/85 px-2.5 py-1.5 text-xs text-white/70 backdrop-blur transition hover:border-white/20 hover:text-white"
          title="Fit the map to the traffic volumes shown (a few remote ones may stay outside the view)"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          Fit
        </button>
      </div>

      <div className="absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)] rounded-lg border border-white/10 bg-slate-950/85 px-3 py-2 backdrop-blur">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={chipClass(visible.flights)}
              onClick={() => toggle("flights")}
              aria-pressed={visible.flights}
              title="Show or hide the delayed flights"
            >
              <span className="font-semibold">{shownFlightCount}</span> delayed flights
            </button>
            <div className="flex items-center gap-2 text-[10px] text-white/55" aria-label="Delay in minutes">
              <span>min</span>
              {DELAY_BUCKETS.map((bucket, index) => (
                <span key={bucket.key} className="flex items-center gap-1">
                  <span
                    className="h-[3px] w-4 rounded-full"
                    style={{ backgroundColor: DELAY_BUCKET_COLORS[index] }}
                  />
                  <span className="text-white/75">{bucket.label}</span>
                  <span className="text-white/40">({bucketCounts[index]})</span>
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {roles.map((role) => (
              <button
                key={role}
                type="button"
                className={chipClass(visible[role])}
                onClick={() => toggle(role)}
                aria-pressed={visible[role]}
                title={ROLES[role].title}
              >
                <span
                  className="h-2.5 w-2.5 rounded-sm border"
                  style={{ borderColor: ROLES[role].color, backgroundColor: `${ROLES[role].color}55` }}
                />
                <span className="font-semibold">{roleCounts[role]}</span>
                {ROLES[role].legend}
              </button>
            ))}
          </div>
        </div>
        {missingPaths > 0 && (
          <div className="mt-1 text-[10px] text-white/40">
            {missingPathsNote ??
              `${missingPaths} of ${flights.length} flight paths are not loaded in the current traffic sample.`}
          </div>
        )}
      </div>

      {hover && (
        <div
          className="pointer-events-none absolute z-10 max-w-[260px] rounded-md border border-white/10 bg-slate-900/95 px-2.5 py-1.5 text-[11px] text-white shadow-lg"
          style={{ left: Math.max(8, hover.x + 12), top: Math.max(8, hover.y + 12) }}
        >
          <div className="font-semibold text-white/95">{hover.title}</div>
          {hover.lines.filter(Boolean).map((line) => (
            <div key={line} className="text-white/60">
              {line}
            </div>
          ))}
        </div>
      )}

      {(!mapReady || loading || volumesLoading) && (
        <div className="pointer-events-none absolute right-12 top-3 rounded-md bg-slate-950/80 px-2 py-1">
          <ShimmeringText text="Loading…" className="text-xs text-white/60 font-normal" />
        </div>
      )}
      {mapReady && isEmpty && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 text-xs text-white/60">
          Nothing to show on the map for this selection.
        </div>
      )}
    </div>
  );
}
