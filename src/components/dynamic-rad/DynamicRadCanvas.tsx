"use client";

import maplibregl, { type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";

import FlightDetailsPopup from "@/components/FlightDetailsPopup";
import PlaceTooltip from "@/components/dynamic-rad/PlaceTooltip";
import { useSimStore } from "@/components/useSimStore";
import { useThemeStore } from "@/components/useThemeStore";
import { loadSectors } from "@/lib/airspace";
import { getAirspaceDisplayFilter, getHourBin, getMinuteOfDay, normalizeCollapsedSectors } from "@/lib/airspaceDisplay";
import { createAsyncLoadGuard } from "@/lib/asyncLoadGuard";
import { getResourcePathsForDate } from "@/lib/dataPaths";
import { CIRCLE_MIN_RADIUS, circleRadius, kindGroup, type KindGroup, type RadComponent } from "@/lib/dynamicRad";
import { deriveVisibleFlightLineIds } from "@/lib/flightCatcherPolicy";
import { syncFlightLevelLabelLayer } from "@/lib/flightLineLabelLayer";
import { applyFlightLineLabelVisibility, setFlightLineLabelFilters } from "@/lib/flightLineLabels";
import { getFlightLineVisibilitySnapshot } from "@/lib/flightVisibility";
import { createMapStyle } from "@/lib/mapStyle";
import type { Trajectory } from "@/lib/models";
import {
  addTrafficVolumeLayers,
  addTrafficVolumeSources,
  applyTrafficVolumeFilters,
  applyTrafficVolumeVisibility,
} from "@/lib/trafficVolumeLayers";
import { buildTrajectoryLineFeatureCollection } from "@/lib/trajectoryRender";
import { loadWaypoints } from "@/lib/waypoints";

/** Three hues that stay apart for colour-blind readers on the dark map. */
export const GROUP_COLORS: Record<KindGroup, string> = { area: "#338ced", route: "#e76624", aerodrome: "#00a888" };

const CIRCLES = "rad-components";
const CIRCLE_LABELS = "rad-component-labels";
const OUTLINE = "rad-outline";
const CHANGED_BEFORE = "rad-changed-before";
const CHANGED_AFTER = "rad-changed-after";
const HIGHLIGHT = "rad-highlight";
/** Up to this many places are all drawn at any zoom, e.g. what a search found. */
export const ALWAYS_DRAWN = 300;
const NO_FLIGHTS: Trajectory[] = [];
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

type Props = {
  /** The routes of the plan that is shown. */
  tracks: Trajectory[];
  components: RadComponent[];
  /** The miles of the largest circle of the base plan, so that circles of two plans can be compared. */
  largestNm: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  outline: GeoJSON.Geometry | null;
  /** Routes that an edit replaced, and the new ones. */
  changedBefore?: Trajectory[];
  changedAfter?: Trajectory[];
  /** Flights to bring out, e.g. those that a preview found. */
  highlight?: Trajectory[];
  onReady?: () => void;
};

export default function DynamicRadCanvas({
  tracks,
  components,
  largestNm,
  selectedId,
  onSelect,
  outline,
  changedBefore = NO_FLIGHTS,
  changedAfter = NO_FLIGHTS,
  highlight = NO_FLIGHTS,
  onReady,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const tracksRef = useRef<Trajectory[]>(tracks);
  const openRangesRef = useRef(0);
  const callbacks = useRef({ onSelect, onReady });
  const [ready, setReady] = useState(false);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [flight, setFlight] = useState<Trajectory | null>(null);
  const [popup, setPopup] = useState<{ x: number; y: number } | null>(null);

  const resourceDate = useSimStore((s) => s.resourceDate);
  const t = useSimStore((s) => s.t);
  const playing = useSimStore((s) => s.playing);
  const tick = useSimStore((s) => s.tick);
  const flLower = useSimStore((s) => s.flLowerBound);
  const flUpper = useSimStore((s) => s.flUpperBound);
  const showTrafficVolumes = useSimStore((s) => s.showTrafficVolumes);
  const showWaypoints = useSimStore((s) => s.showWaypoints);
  const showCallsigns = useSimStore((s) => s.showCallsigns);
  const showFlightLines = useSimStore((s) => s.showFlightLines);
  const showFlightLineLabels = useSimStore((s) => s.showFlightLineLabels);
  const flightLineLabelMode = useSimStore((s) => s.flightLineLabelMode);
  const focusMode = useSimStore((s) => s.focusMode);
  const focusFlightIds = useSimStore((s) => s.focusFlightIds);
  const theme = useThemeStore((s) => s.theme);

  const minute = useMemo(() => getMinuteOfDay(t), [t]);
  const byId = useMemo(() => new Map(components.map((item) => [item.id, item])), [components]);

  useEffect(() => {
    callbacks.current = { onSelect, onReady };
  }, [onReady, onSelect]);

  // -- the map itself --------------------------------------------------------------------------------------------------
  useEffect(() => {
    if (!resourceDate || !containerRef.current) return;
    const paths = getResourcePathsForDate(resourceDate);
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: createMapStyle(theme, 512),
      center: [6, 48],
      zoom: 4.2,
    });
    mapRef.current = map;
    setReady(false);
    const guard = createAsyncLoadGuard(
      () => mapRef.current === map && useSimStore.getState().resourceDate === resourceDate,
    );

    map.on("load", async () => {
      const [sectors, waypoints, plane] = await Promise.all([
        loadSectors(paths.collapsedSectorsGeojson).catch(() => null),
        loadWaypoints("/data/Waypoints.txt", [-12, 33, 32, 66]).catch(() => null),
        loadImage("/plane.svg").catch(() => null),
      ]);
      if (!guard.isActive()) return;
      const normalized = sectors ? normalizeCollapsedSectors(sectors) : null;
      openRangesRef.current = normalized?.maxOpenRangeCount ?? 0;
      addTrafficVolumeSources(map, normalized?.collection ?? EMPTY);
      addTrafficVolumeLayers(map, theme, { pointLabelMinZoom: 24 });
      addFlightLayers(map, plane);
      addWaypointLayers(map, waypoints ?? EMPTY);
      addComponentLayers(map);

      const openFlight = (event: maplibregl.MapLayerMouseEvent) => {
        if (map.queryRenderedFeatures(event.point, { layers: [CIRCLES] }).length) return; // the circle on top was meant
        const id = String(event.features?.[0]?.properties?.flightId ?? "");
        const found = tracksRef.current.find((track) => track.flightId === id);
        if (!found) return;
        setFlight(found);
        setPopup({ x: event.point.x, y: event.point.y });
        const sim = useSimStore.getState();
        sim.setFocusMode(true);
        sim.setFocusFlightIds(new Set([id]));
      };
      for (const layer of ["flight-lines", "plane-icons", CHANGED_AFTER, HIGHLIGHT]) {
        map.on("click", layer, openFlight);
        map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
      }
      // the smallest circle under the pointer is drawn last and comes first
      map.on("mousemove", CIRCLES, (event) => {
        map.getCanvas().style.cursor = "pointer";
        const id = String(event.features?.[0]?.properties?.id ?? "");
        if (id) setHover({ id, x: event.point.x, y: event.point.y });
      });
      map.on("mouseleave", CIRCLES, () => {
        map.getCanvas().style.cursor = "";
        setHover(null);
      });
      map.on("click", CIRCLES, (event) => {
        const id = String(event.features?.[0]?.properties?.id ?? "");
        if (id) callbacks.current.onSelect(id);
      });
      setReady(true);
      callbacks.current.onReady?.();
    });

    return () => {
      guard.cancel();
      mapRef.current = null;
      setReady(false);
      map.remove();
    };
  }, [resourceDate, theme]);

  // -- flights -----------------------------------------------------------------------------------------------------------
  useEffect(() => {
    tracksRef.current = tracks;
    const map = mapRef.current;
    if (!ready || !map) return;
    setData(map, "flight-lines", buildTrajectoryLineFeatureCollection(tracks));
    updateFlights(map, tracks);
    setFlight((open) => (open ? (tracks.find((track) => track.flightId === open.flightId) ?? null) : null));
  }, [ready, tracks]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    setData(map, CHANGED_BEFORE, buildTrajectoryLineFeatureCollection(changedBefore));
    setData(map, CHANGED_AFTER, buildTrajectoryLineFeatureCollection(changedAfter));
    setData(map, HIGHLIGHT, buildTrajectoryLineFeatureCollection(highlight));
  }, [changedAfter, changedBefore, highlight, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (ready && map && !playing) updateFlights(map, tracksRef.current);
  }, [flLower, flUpper, flightLineLabelMode, focusFlightIds, focusMode, playing, ready, showFlightLineLabels, showFlightLines, t]);

  useEffect(() => {
    if (!ready || !playing) return;
    let frame = 0;
    let last = performance.now();
    const loop = () => {
      const now = performance.now();
      if (now - last >= 1000 / 30) {
        tick(now - last);
        last = now;
        if (mapRef.current) updateFlights(mapRef.current, tracksRef.current);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing, ready, tick]);

  // -- circles -----------------------------------------------------------------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    setData(map, CIRCLES, {
      type: "FeatureCollection",
      features: components.map((item) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [item.lon, item.lat] },
        properties: {
          id: item.id,
          label: item.kind === "area" ? item.name : item.label,
          nm: item.nm,
          r: circleRadius(item.nm, largestNm),
          always: components.length <= ALWAYS_DRAWN,
          color: GROUP_COLORS[kindGroup(item.kind)],
        },
      })),
    });
    setHover(null);
  }, [components, largestNm, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const marked = selectedId ?? "";
    map.setFilter(CIRCLES, drawnAtZoom(marked));
    map.setPaintProperty(CIRCLES, "circle-stroke-width", ["case", ["==", ["get", "id"], marked], 3, 1.25]);
    map.setPaintProperty(CIRCLES, "circle-stroke-color", ["case", ["==", ["get", "id"], marked], "#ffffff", ["get", "color"]]);
    setData(map, OUTLINE, {
      type: "FeatureCollection",
      features: outline ? [{ type: "Feature", geometry: outline, properties: {} }] : [],
    });
  }, [outline, ready, selectedId]);

  // moves only when the selection changes, not when the circles do
  const centre = useRef(byId);
  centre.current = byId;
  useEffect(() => {
    const map = mapRef.current;
    const item = selectedId ? centre.current.get(selectedId) : undefined;
    if (!ready || !map || !item) return;
    const at = map.project([item.lon, item.lat]);
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    const visible = at.x > 400 && at.x < width - 460 && at.y > 80 && at.y < height - 120;
    if (!visible) map.easeTo({ center: [item.lon, item.lat], duration: 600 });
  }, [ready, selectedId]);

  // -- view options -------------------------------------------------------------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    applyTrafficVolumeVisibility(map, showTrafficVolumes);
    applyTrafficVolumeFilters(
      map,
      getAirspaceDisplayFilter({
        mode: "es",
        flLowerBound: flLower,
        flUpperBound: flUpper,
        currentTrafficVolumeBin: getHourBin(minute * 60),
        currentMinuteOfDay: minute,
        csOpenRangeCount: openRangesRef.current,
        tvCapacityRangeCount: 0,
      }),
    );
  }, [flLower, flUpper, minute, ready, showTrafficVolumes]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const layer of ["wp-points", "wp-labels"]) {
      map.setLayoutProperty(layer, "visibility", showWaypoints ? "visible" : "none");
    }
    map.setPaintProperty("plane-icons", "text-opacity", showCallsigns ? 1 : 0);
    map.setPaintProperty("plane-icons", "text-halo-width", showCallsigns ? 2 : 0);
  }, [ready, showCallsigns, showWaypoints]);

  useEffect(() => {
    const map = mapRef.current;
    if (ready && map) applyFlightLineLabelVisibility(map, showFlightLineLabels, flightLineLabelMode);
  }, [flightLineLabelMode, ready, showFlightLineLabels]);

  // the search box of the header
  useEffect(() => {
    const handle = (event: Event) => {
      const found = (event as CustomEvent<{ flight?: Trajectory }>).detail?.flight;
      const map = mapRef.current;
      const track = found && tracksRef.current.find((item) => item.flightId === found.flightId);
      if (!map || !track) return;
      const middle = track.coords[Math.floor(track.coords.length / 2)];
      map.easeTo({ center: [middle[0], middle[1]], duration: 900 });
      setFlight(track);
      setPopup({ x: map.getContainer().clientWidth / 2, y: 120 });
    };
    window.addEventListener("flight-search-select", handle);
    return () => window.removeEventListener("flight-search-select", handle);
  }, []);

  const hovered = hover ? byId.get(hover.id) : undefined;
  return (
    <>
      <div ref={containerRef} className="absolute inset-0" data-testid="dynamic-rad-map" />
      {hover && hovered && <PlaceTooltip item={hovered} x={hover.x} y={hover.y} />}
      <FlightDetailsPopup
        flight={flight}
        position={popup}
        onClose={() => {
          setFlight(null);
          setPopup(null);
          const sim = useSimStore.getState();
          sim.setFocusMode(false);
          sim.setFocusFlightIds(new Set());
        }}
      />
    </>
  );
}

// -- layers ---------------------------------------------------------------------------------------------------------------
function setData(map: maplibregl.Map, source: string, data: GeoJSON.FeatureCollection) {
  (map.getSource(source) as GeoJSONSource | undefined)?.setData(data);
}

function addFlightLayers(map: maplibregl.Map, plane: HTMLImageElement | null) {
  map.addSource("flight-lines", { type: "geojson", data: EMPTY });
  map.addLayer({
    id: "flight-lines",
    type: "line",
    source: "flight-lines",
    paint: { "line-color": ["get", "lineColor"], "line-width": 1, "line-opacity": 0.1 },
  });
  map.addLayer({
    id: "flight-line-labels",
    type: "symbol",
    source: "flight-lines",
    layout: {
      "symbol-placement": "line",
      "text-field": ["get", "callSign"],
      "text-size": 11,
      "text-font": ["Noto Sans Regular"],
    },
    paint: { "text-color": "#34d399", "text-halo-color": "#0f172a", "text-halo-width": 2 },
  });
  for (const id of [CHANGED_BEFORE, CHANGED_AFTER, HIGHLIGHT]) map.addSource(id, { type: "geojson", data: EMPTY });
  map.addLayer({
    id: HIGHLIGHT,
    type: "line",
    source: HIGHLIGHT,
    paint: { "line-color": "#fbbf24", "line-width": 1.5, "line-opacity": 0.55 },
  });
  map.addLayer({
    id: CHANGED_BEFORE,
    type: "line",
    source: CHANGED_BEFORE,
    paint: { "line-color": "#94a3b8", "line-width": 1.5, "line-opacity": 0.8, "line-dasharray": [2, 2] },
  });
  map.addLayer({
    id: CHANGED_AFTER,
    type: "line",
    source: CHANGED_AFTER,
    paint: { "line-color": "#f8fafc", "line-width": 2, "line-opacity": 0.9 },
  });
  if (plane) map.addImage("plane", plane, { pixelRatio: 2 });
  map.addSource("planes", { type: "geojson", data: EMPTY });
  map.addLayer({
    id: "plane-icons",
    type: "symbol",
    source: "planes",
    layout: {
      "icon-image": "plane",
      "icon-size": 0.6,
      "icon-rotate": ["get", "bearing"],
      "icon-rotation-alignment": "map",
      "icon-allow-overlap": true,
      "text-field": ["get", "labelText"],
      "text-offset": [0, 1],
      "text-size": 11,
      "text-font": ["Noto Sans Regular"],
    },
    paint: { "text-color": "#ffffff", "text-halo-color": "#0f172a", "text-halo-width": 2 },
  });
}

function addWaypointLayers(map: maplibregl.Map, data: GeoJSON.FeatureCollection) {
  map.addSource("waypoints", { type: "geojson", data });
  const important: any = [
    ">=",
    ["get", "importance"],
    ["interpolate", ["linear"], ["zoom"], 3, 3, 5, 3, 7, 2, 9, 1, 11, 0],
  ];
  map.addLayer({
    id: "wp-points",
    type: "circle",
    source: "waypoints",
    filter: important,
    paint: {
      "circle-color": "#f59e0b",
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 2, 8, 3, 12, 4],
      "circle-opacity": 0.7,
      "circle-stroke-color": "#0f172a",
      "circle-stroke-width": 1,
    },
  });
  map.addLayer({
    id: "wp-labels",
    type: "symbol",
    source: "waypoints",
    minzoom: 6,
    filter: important,
    layout: {
      "text-field": ["get", "name"],
      "text-size": ["interpolate", ["linear"], ["zoom"], 6, 9, 12, 11],
      "text-offset": [0, -1.2],
      "text-anchor": "bottom",
      "text-font": ["Noto Sans Regular"],
    },
    paint: { "text-color": "#fbbf24", "text-halo-color": "#0f172a", "text-halo-width": 2 },
  });
}

/**
 * Small places come in as the map is zoomed in. On a full day two thirds of the circles have the smallest size and
 * cover a twentieth of the miles: all at once they would only hide the rest.
 */
function drawnAtZoom(selectedId: string): any {
  return [
    "any",
    ["get", "always"],
    ["==", ["get", "id"], selectedId],
    [">=", ["get", "r"], ["step", ["zoom"], 5, 5, 3.5, 6, CIRCLE_MIN_RADIUS + 0.01, 7, 0]],
  ];
}

function addComponentLayers(map: maplibregl.Map) {
  map.addSource(OUTLINE, { type: "geojson", data: EMPTY });
  map.addLayer({
    id: `${OUTLINE}-fill`,
    type: "fill",
    source: OUTLINE,
    paint: { "fill-color": GROUP_COLORS.area, "fill-opacity": 0.12 },
  });
  map.addLayer({
    id: `${OUTLINE}-line`,
    type: "line",
    source: OUTLINE,
    paint: { "line-color": "#ffffff", "line-width": 1.5, "line-opacity": 0.75 },
  });
  map.addSource(CIRCLES, { type: "geojson", data: EMPTY });
  const radius: any = [
    "interpolate",
    ["linear"],
    ["zoom"],
    3,
    ["*", ["get", "r"], 0.7],
    5,
    ["get", "r"],
    8,
    ["*", ["get", "r"], 1.5],
  ];
  map.addLayer({
    id: CIRCLES,
    type: "circle",
    source: CIRCLES,
    filter: drawnAtZoom(""),
    layout: { "circle-sort-key": ["-", 0, ["get", "nm"]] },
    paint: {
      "circle-radius": radius,
      "circle-color": ["get", "color"],
      "circle-opacity": 0.3,
      "circle-stroke-color": ["get", "color"],
      "circle-stroke-width": 1.25,
      "circle-stroke-opacity": 0.95,
    },
  });
  map.addLayer({
    id: CIRCLE_LABELS,
    type: "symbol",
    source: CIRCLES,
    filter: [">=", ["get", "r"], ["step", ["zoom"], 16, 5, 11, 6, 7, 7, 0]],
    layout: {
      "text-field": ["get", "label"],
      "text-size": 11,
      "text-font": ["Noto Sans Regular"],
      "text-max-width": 9,
      "symbol-sort-key": ["-", 0, ["get", "nm"]],
    },
    paint: { "text-color": "#f8fafc", "text-halo-color": "#0f172a", "text-halo-width": 1.5 },
  });
}

// -- flights at the time of the clock ------------------------------------------------------------------------------------
function updateFlights(map: maplibregl.Map, tracks: Trajectory[]) {
  if (!map.getLayer("flight-lines")) return;
  const sim = useSimStore.getState();
  const features: GeoJSON.Feature[] = [];
  for (const track of tracks) {
    if (sim.t < track.t0 || sim.t > track.t1) continue;
    const at = positionAt(track, sim.t);
    const level = Math.round(at.alt / 100);
    if (level < sim.flLowerBound || level > sim.flUpperBound) continue;
    const callSign = track.callSign ?? track.flightId;
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [at.lon, at.lat] },
      properties: {
        flightId: track.flightId,
        callSign,
        bearing: at.bearing,
        labelText: `${callSign} · FL${String(level).padStart(3, "0")}`,
      },
    });
  }
  setData(map, "planes", { type: "FeatureCollection", features });

  const visibility = getFlightLineVisibilitySnapshot(tracks, sim.t, sim.flLowerBound, sim.flUpperBound);
  const ids = deriveVisibleFlightLineIds({
    activeInsideRangeFlightIds: visibility.activeInsideRangeIds,
    listDrivenEligibleFlightIds: visibility.listDrivenEligibleIds,
    focusMode: sim.focusMode,
    focusFlightIds: sim.focusFlightIds,
  });
  const filter: any = ["in", ["get", "flightId"], ["literal", ids.length ? ids : ["__none__"]]];
  map.setFilter("flight-lines", filter);
  map.setFilter("plane-icons", filter);
  syncFlightLevelLabelLayer({
    map,
    tracks,
    visibleFlightIds: ids,
    showFlightLineLabels: sim.showFlightLineLabels,
    flightLineLabelMode: sim.flightLineLabelMode,
  });
  setFlightLineLabelFilters(map, filter);
  map.setPaintProperty("flight-lines", "line-opacity", sim.focusMode ? 0.8 : sim.showFlightLines ? 0.12 : 0);
}

function positionAt(track: Trajectory, t: number): { lon: number; lat: number; alt: number; bearing: number } {
  let low = 0;
  let high = track.times.length - 2;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (track.times[middle] <= t) low = middle;
    else high = middle - 1;
  }
  const [a, b] = [track.coords[low], track.coords[low + 1]];
  const span = track.times[low + 1] - track.times[low];
  const u = span > 0 ? (t - track.times[low]) / span : 0;
  const rad = Math.PI / 180;
  const dLon = (b[0] - a[0]) * rad;
  const y = Math.sin(dLon) * Math.cos(b[1] * rad);
  const x = Math.cos(a[1] * rad) * Math.sin(b[1] * rad) - Math.sin(a[1] * rad) * Math.cos(b[1] * rad) * Math.cos(dLon);
  return {
    lon: a[0] + (b[0] - a[0]) * u,
    lat: a[1] + (b[1] - a[1]) * u,
    alt: (a[2] ?? 0) + ((b[2] ?? 0) - (a[2] ?? 0)) * u,
    bearing: ((Math.atan2(y, x) / rad) + 360) % 360,
  };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}
