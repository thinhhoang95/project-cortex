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
import { boundsOf, CIRCLE_MIN_RADIUS, circleRadius, kindGroup, type KindGroup, type RadComponent } from "@/lib/dynamicRad";
import { deriveVisibleFlightLineIds } from "@/lib/flightCatcherPolicy";
import { syncFlightLevelLabelLayer } from "@/lib/flightLineLabelLayer";
import { applyFlightLineLabelVisibility, setFlightLineLabelFilters } from "@/lib/flightLineLabels";
import { getFlightLineVisibilitySnapshot } from "@/lib/flightVisibility";
import { createMapStyle } from "@/lib/mapStyle";
import type { SectorFeatureProps, Trajectory } from "@/lib/models";
import { shapePictures, SHAPE_PIXEL_RATIO } from "@/lib/ruleShapeImages";
import { shapeLayers, type LegendKey, type RuleShape } from "@/lib/ruleShapes";
import {
  addTrafficVolumeLayers,
  addTrafficVolumeSources,
  applyTrafficVolumeFilters,
  applyTrafficVolumeHighlightList,
  applyTrafficVolumeHotspots,
  applyTrafficVolumeHover,
  applyTrafficVolumeVisibility,
  buildTrafficVolumeSources,
  getTrafficVolumeCenter,
  getTrafficVolumeCenterFromMap,
  setActiveAirspaceSources,
  TRAFFIC_VOLUME_LAYER_IDS,
  TRAFFIC_VOLUME_SOURCE_ID,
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
// the parts of the RAD rules that are drawn: sources, and the layers that answer to the pointer
const SHAPE_AREAS = "rad-shape-areas";
const SHAPE_AREA_LABELS = "rad-shape-area-labels";
const SHAPE_LINKS = "rad-shape-links";
const SHAPE_POINTS = "rad-shape-points";
const SHAPE_POINT_LABELS = `${SHAPE_POINTS}-labels`;
const SHAPE_HIT = [SHAPE_POINTS, `${SHAPE_LINKS}-solid`, `${SHAPE_LINKS}-dashed`, `${SHAPE_LINKS}-dotted`, `${SHAPE_AREAS}-line`, `${SHAPE_AREAS}-tint`];
/** Up to this many points all have their name at any zoom; a free-route area has hundreds. */
const NAMED_AT_ANY_ZOOM = 60;
const NO_SHAPES: RuleShape[] = [];
const NO_ROLES: ReadonlySet<LegendKey> = new Set();
/** Up to this many places are all drawn at any zoom, e.g. what a search found. */
export const ALWAYS_DRAWN = 300;
const NO_FLIGHTS: Trajectory[] = [];
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
type AirspaceSources = ReturnType<typeof buildTrafficVolumeSources>;
// where a traffic volume or a sector answers to the pointer, as on the Monitoring map
const VOLUME_HIT = [TRAFFIC_VOLUME_LAYER_IDS.label, TRAFFIC_VOLUME_LAYER_IDS.pointLabel, TRAFFIC_VOLUME_LAYER_IDS.point];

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
  /** Flights to bring out, e.g. those that a rule makes longer or that a preview found. */
  highlight?: Trajectory[];
  /** Changes when a group was added to `highlight`: the map then moves so that all of `highlight` is in view. */
  fitKey?: string | null;
  /** The circles of the places. */
  showPlaces?: boolean;
  /** RAD rules drawn with their parts, the last one on top; looks in `hiddenRoles` are left out. */
  shapes?: RuleShape[];
  hiddenRoles?: ReadonlySet<LegendKey>;
  /** The names of the points and areas of the rules. */
  showShapeNames?: boolean;
  /** The map moves to these bounds (west, south, east, north) when `key` changes. */
  focus?: { key: string; bounds: [number, number, number, number] } | null;
  /**
   * A click on a traffic volume or a sector selects it (the Airspace Information panel then shows it), and the hotspots
   * of the store are drawn. Without it the map shows the collapsed sectors only, as before.
   */
  airspacePanels?: boolean;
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
  fitKey = null,
  showPlaces = true,
  shapes = NO_SHAPES,
  hiddenRoles = NO_ROLES,
  showShapeNames = true,
  focus = null,
  airspacePanels = false,
  onReady,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const tracksRef = useRef<Trajectory[]>(tracks);
  const openRangesRef = useRef(0);
  const tvSourcesRef = useRef<AirspaceSources | null>(null);
  const csSourcesRef = useRef<AirspaceSources | null>(null);
  const panelsRef = useRef(airspacePanels);
  panelsRef.current = airspacePanels;
  const [hoveredVolume, setHoveredVolume] = useState<string | null>(null);
  const callbacks = useRef({ onSelect, onReady });
  const [ready, setReady] = useState(false);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const [part, setPart] = useState<{ x: number; y: number; rule: string; color: string; tip: string } | null>(null);
  const shapeCount = useRef(0);
  const [flight, setFlight] = useState<Trajectory | null>(null);
  const [popup, setPopup] = useState<{ x: number; y: number } | null>(null);

  const resourceDate = useSimStore((s) => s.resourceDate);
  const t = useSimStore((s) => s.t);
  const playing = useSimStore((s) => s.playing);
  const tick = useSimStore((s) => s.tick);
  const flLower = useSimStore((s) => s.flLowerBound);
  const flUpper = useSimStore((s) => s.flUpperBound);
  const showTrafficVolumes = useSimStore((s) => s.showTrafficVolumes);
  // without the panels the map keeps to the collapsed sectors, whatever another page left in the store
  const storeMode = useSimStore((s) => s.airspaceDisplayMode);
  const mode = airspacePanels ? storeMode : "es";
  const selectedVolumes = useSimStore((s) => s.selectedTrafficVolumes);
  const selectedSector = useSimStore((s) => s.selectedCollapsedSector);
  const hotspots = useSimStore((s) => s.hotspots);
  const showHotspots = useSimStore((s) => s.showHotspots);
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
      const [volumes, sectors, waypoints, plane] = await Promise.all([
        loadSectors(paths.airspaceGeojson).catch(() => null),
        loadSectors(paths.collapsedSectorsGeojson).catch(() => null),
        loadWaypoints([-12, 33, 32, 66]).catch(() => null),
        loadImage("/plane.svg").catch(() => null),
      ]);
      if (!guard.isActive()) return;
      const normalized = sectors ? normalizeCollapsedSectors(sectors) : null;
      openRangesRef.current = normalized?.maxOpenRangeCount ?? 0;
      csSourcesRef.current = normalized ? buildTrafficVolumeSources(normalized.collection) : null;
      tvSourcesRef.current = addTrafficVolumeSources(map, volumes ?? EMPTY);
      addTrafficVolumeLayers(map, theme, { pointLabelMinZoom: 24 });
      addFlightLayers(map, plane);
      addWaypointLayers(map, waypoints ?? EMPTY);
      for (const image of shapePictures()) map.addImage(image.id, image, { pixelRatio: SHAPE_PIXEL_RATIO });
      addShapeAreaLayers(map); // under the circles of the places, which must stay in reach
      addComponentLayers(map);
      addShapeLayers(map);

      const openFlight = (event: maplibregl.MapLayerMouseEvent) => {
        if (map.queryRenderedFeatures(event.point, { layers: [CIRCLES] }).length) return; // the circle on top was meant
        // the name of a traffic volume or a sector was meant: lines of the day's traffic run under nearly every name
        if (panelsRef.current && map.queryRenderedFeatures(event.point, { layers: VOLUME_HIT }).length) return;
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
      // a traffic volume or a sector: under the pointer it is brought out, a click selects it
      const volumeOf = (event: maplibregl.MapLayerMouseEvent) => {
        const found = event.features?.[0]?.properties;
        const id = found?.traffic_volume_id ?? found?.label;
        return id == null ? null : String(id);
      };
      const selectVolume = (event: maplibregl.MapLayerMouseEvent) => {
        if (!panelsRef.current) return;
        if (map.queryRenderedFeatures(event.point, { layers: [CIRCLES] }).length) return; // the circle on top was meant
        const id = volumeOf(event);
        if (!id) return;
        const data = { properties: event.features?.[0]?.properties as unknown as SectorFeatureProps };
        const sim = useSimStore.getState();
        if (sim.airspaceDisplayMode === "es") sim.setSelectedCollapsedSector(id, data);
        else sim.toggleSelectedTrafficVolumeWithMode(id, volumeData(map, id) ?? data, event.originalEvent.ctrlKey || event.originalEvent.metaKey ? "or" : "and");
      };
      for (const layer of VOLUME_HIT) {
        map.on("click", layer, selectVolume);
        map.on("mouseenter", layer, (event) => {
          if (!panelsRef.current) return;
          map.getCanvas().style.cursor = "pointer";
          setHoveredVolume(volumeOf(event));
        });
        map.on("mouseleave", layer, () => {
          if (!panelsRef.current) return;
          map.getCanvas().style.cursor = "";
          setHoveredVolume(null);
        });
      }
      // what a part of a drawn rule is, under the pointer
      map.on("mousemove", (event) => {
        if (!shapeCount.current) return;
        // a few pixels around the pointer, so that a thin line can be met; what lies on top comes first
        const { x, y } = event.point;
        const found = map.queryRenderedFeatures([[x - 4, y - 4], [x + 4, y + 4]], { layers: SHAPE_HIT })[0]?.properties;
        setPart((now) => {
          if (!found) return null;
          const next = { x: event.point.x, y: event.point.y, rule: String(found.rule), color: String(found.color), tip: String(found.tip) };
          return now && now.tip === next.tip && Math.abs(now.x - next.x) + Math.abs(now.y - next.y) < 4 ? now : next;
        });
      });
      map.on("mouseout", () => setPart(null));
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
    // many lines on one another add up: thousands of flights would hide the map under them
    map.setPaintProperty(HIGHLIGHT, "line-opacity", Math.min(0.7, Math.max(0.07, 200 / Math.max(1, highlight.length))));
    // the traffic of the day steps back while flights are brought out, or its many colours would hide them
    map.setPaintProperty("flight-lines", "line-opacity", highlight.length ? 0.025 : 0.1);
  }, [changedAfter, changedBefore, highlight, ready]);

  const brought = useRef(highlight);
  brought.current = highlight;
  useEffect(() => {
    const map = mapRef.current;
    // without the far ends of the long flights: the map stays on the region where most of them are
    const bounds = boundsOf(brought.current, 0.1);
    if (!ready || !map || !fitKey || !bounds) return;
    // the side panels cover the map at both ends
    const { clientWidth: width } = map.getContainer();
    const side = width > 1200 ? { left: 420, right: 480 } : { left: 40, right: 40 };
    map.fitBounds(bounds, { padding: { top: 90, bottom: 150, ...side }, maxZoom: 7, duration: 900 });
  }, [fitKey, ready]);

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

  // -- the parts of RAD rules ----------------------------------------------------------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const layers = shapeLayers(shapes, hiddenRoles);
    shapeCount.current = layers.areas.features.length + layers.links.features.length + layers.points.features.length;
    setData(map, SHAPE_AREAS, layers.areas);
    setData(map, SHAPE_AREA_LABELS, layers.areaLabels);
    setData(map, SHAPE_LINKS, layers.links);
    setData(map, SHAPE_POINTS, layers.points);
    map.setLayerZoomRange(SHAPE_POINT_LABELS, layers.points.features.length <= NAMED_AT_ANY_ZOOM ? 0 : 6.5, 24);
    if (!shapeCount.current) setPart(null);
  }, [hiddenRoles, ready, shapes]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const layer of [SHAPE_POINT_LABELS, SHAPE_AREA_LABELS, `${SHAPE_LINKS}-labels`]) {
      map.setLayoutProperty(layer, "visibility", showShapeNames ? "visible" : "none");
    }
    for (const layer of [CIRCLES, CIRCLE_LABELS]) map.setLayoutProperty(layer, "visibility", showPlaces ? "visible" : "none");
    if (!showPlaces) setHover(null);
  }, [ready, showPlaces, showShapeNames]);

  const focusKey = focus?.key ?? null;
  const focusOn = useRef(focus);
  focusOn.current = focus;
  useEffect(() => {
    const map = mapRef.current;
    const target = focusOn.current;
    if (!ready || !map || !target) return;
    const [west, south, east, north] = target.bounds;
    // a single point still gets some of the map around it
    const pad = Math.max(0, 0.4 - Math.max(east - west, north - south) / 2);
    const { clientWidth: width } = map.getContainer();
    const side = width > 1200 ? { left: 420, right: 480 } : { left: 40, right: 40 };
    map.fitBounds(
      [
        [west - pad, Math.max(-85, south - pad)],
        [east + pad, Math.min(85, north + pad)],
      ],
      { padding: { top: 90, bottom: 200, ...side }, maxZoom: 9, duration: 900 },
    );
  }, [focusKey, ready]);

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
    const volumes = tvSourcesRef.current;
    if (!volumes) return;
    const shown = setActiveAirspaceSources(map, mode, volumes, csSourcesRef.current);
    setHoveredVolume(null);
    if (!panelsRef.current) return;
    // a volume and a sector are not the same thing: what was selected in the other view goes
    const sim = useSimStore.getState();
    if (shown === "es" && sim.selectedTrafficVolumes.length) sim.clearSelectedTrafficVolumes();
    if (shown === "tv" && sim.selectedCollapsedSector) sim.setSelectedCollapsedSector(null);
  }, [mode, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    applyTrafficVolumeVisibility(map, showTrafficVolumes);
    applyTrafficVolumeFilters(
      map,
      getAirspaceDisplayFilter({
        mode: mode === "es" && csSourcesRef.current ? "es" : "tv",
        flLowerBound: flLower,
        flUpperBound: flUpper,
        currentTrafficVolumeBin: getHourBin(minute * 60),
        currentMinuteOfDay: minute,
        csOpenRangeCount: openRangesRef.current,
        tvCapacityRangeCount: tvSourcesRef.current?.maxCapacityRangeCount ?? 0,
      }),
    );
  }, [flLower, flUpper, minute, mode, ready, showTrafficVolumes]);

  // -- the selected volume or sector, the one under the pointer, and the hotspots ---------------------------------------------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    applyTrafficVolumeHighlightList(map, !airspacePanels ? [] : mode === "es" ? (selectedSector ? [selectedSector] : []) : selectedVolumes);
  }, [airspacePanels, mode, ready, selectedSector, selectedVolumes]);

  useEffect(() => {
    const map = mapRef.current;
    if (ready && map) applyTrafficVolumeHover(map, hoveredVolume);
  }, [hoveredVolume, ready]);

  const hotBin = Math.floor(minute / 15); // a hotspot is one quarter of an hour
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const active = airspacePanels && mode === "tv" ? useSimStore.getState().getActiveHotspots() : [];
    applyTrafficVolumeHotspots(map, active, flLower, flUpper, true);
  }, [airspacePanels, flLower, flUpper, hotBin, hotspots, mode, ready, showHotspots]);

  // a row of the hotspot list, or the search box of the header: move to the volume (the panel selected it already)
  useEffect(() => {
    const handle = (event: Event) => {
      const map = mapRef.current;
      const detail = (event as CustomEvent<{ trafficVolume?: GeoJSON.Feature; trafficVolumeId?: string; selectionApplied?: boolean }>).detail ?? {};
      const id = String(detail.trafficVolume?.properties?.traffic_volume_id ?? detail.trafficVolumeId ?? "");
      if (!map || !id || !panelsRef.current) return;
      const sim = useSimStore.getState();
      if (!detail.selectionApplied) {
        if (sim.airspaceDisplayMode === "es") sim.setSelectedCollapsedSector(id, volumeData(map, id));
        else sim.appendSelectedTrafficVolume(id, volumeData(map, id));
      } else if (sim.airspaceDisplayMode === "es") {
        sim.setAirspaceDisplayMode("tv"); // a hotspot is a traffic volume: the map goes to the volumes
      }
      const center = detail.trafficVolume?.geometry ? getTrafficVolumeCenter(detail.trafficVolume.geometry) : getTrafficVolumeCenterFromMap(map, id);
      if (center) map.flyTo({ center, zoom: Math.max(map.getZoom(), 7), duration: 1500 });
    };
    window.addEventListener("traffic-volume-search-select", handle);
    return () => window.removeEventListener("traffic-volume-search-select", handle);
  }, []);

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
      {part && !(hover && hovered) && (
        <div
          role="tooltip"
          style={{ left: part.x + 14, top: part.y + 14 }}
          className="pointer-events-none absolute z-30 max-w-[280px] rounded-lg border border-white/20 bg-slate-900/90 px-2.5 py-1.5 text-[11px] leading-snug text-white shadow-xl backdrop-blur"
        >
          {part.tip.split("\n").map((line, index) => (
            <p key={index} className={index === 0 ? "flex items-center gap-1.5 font-mono text-xs font-semibold" : "text-white/75"}>
              {index === 0 && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: part.color }} />}
              {line}
            </p>
          ))}
          <p className="mt-0.5 font-mono text-white/50">{part.rule}</p>
        </div>
      )}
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
/** The properties of a traffic volume or a sector of the map, as the selection of the store keeps them. */
function volumeData(map: maplibregl.Map, id: string): { properties: SectorFeatureProps } | null {
  const found = map.querySourceFeatures(TRAFFIC_VOLUME_SOURCE_ID, { filter: ["==", "traffic_volume_id", id] })[0];
  return found ? { properties: found.properties as unknown as SectorFeatureProps } : null;
}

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

/** Areas of RAD rules: a tint, stripes where the area is closed or only partly open, and the outline. */
function addShapeAreaLayers(map: maplibregl.Map) {
  map.addSource(SHAPE_AREAS, { type: "geojson", data: EMPTY });
  const filled: any = ["!=", ["get", "fill"], "none"];
  const striped: any = ["in", ["get", "fill"], ["literal", ["cross", "stripe"]]];
  map.addLayer({
    id: `${SHAPE_AREAS}-tint`,
    type: "fill",
    source: SHAPE_AREAS,
    filter: filled,
    paint: { "fill-color": ["get", "color"], "fill-opacity": ["match", ["get", "fill"], "tint", 0.16, 0.08] },
  });
  map.addLayer({
    id: `${SHAPE_AREAS}-stripes`,
    type: "fill",
    source: SHAPE_AREAS,
    filter: striped,
    paint: { "fill-pattern": ["concat", "rad-stripes-", ["get", "key"]], "fill-opacity": 0.65 },
  });
  for (const hollow of [false, true]) {
    map.addLayer({
      id: `${SHAPE_AREAS}-line${hollow ? "-dashed" : ""}`,
      type: "line",
      source: SHAPE_AREAS,
      filter: hollow ? ["!", filled] : filled,
      paint: {
        "line-color": ["get", "color"],
        "line-width": ["match", ["get", "key"], "banned", 2.5, 1.75],
        "line-opacity": 0.95,
        ...(hollow ? { "line-dasharray": [3, 2] } : {}),
      },
    });
  }
}

/** Links and points of RAD rules, over everything else: what must be passed in order has an arrow head. */
function addShapeLayers(map: maplibregl.Map) {
  map.addSource(SHAPE_LINKS, { type: "geojson", data: EMPTY });
  const width: any = ["match", ["get", "kind"], "airway", 3, 2.2];
  map.addLayer({
    id: `${SHAPE_LINKS}-casing`,
    type: "line",
    source: SHAPE_LINKS,
    layout: { "line-cap": "round" },
    paint: { "line-color": "#0f172a", "line-width": ["+", width, 2.5], "line-opacity": 0.55 },
  });
  const lines: [string, any, number[] | null][] = [
    ["solid", ["in", ["get", "kind"], ["literal", ["airway", "direct"]]], null],
    ["dashed", ["==", ["get", "kind"], "then"], [2.5, 1.5]],
    ["dotted", ["==", ["get", "kind"], "any"], [0.3, 2]],
  ];
  for (const [name, filter, dash] of lines) {
    map.addLayer({
      id: `${SHAPE_LINKS}-${name}`,
      type: "line",
      source: SHAPE_LINKS,
      filter,
      layout: { "line-cap": name === "dotted" ? "round" : "butt" },
      paint: { "line-color": ["get", "color"], "line-width": width, ...(dash ? { "line-dasharray": dash } : {}) },
    });
  }
  // a route that is closed is striped, like an area that is closed
  map.addLayer({
    id: `${SHAPE_LINKS}-closed`,
    type: "line",
    source: SHAPE_LINKS,
    filter: ["==", ["get", "key"], "banned"],
    paint: { "line-color": "#0f172a", "line-width": width, "line-dasharray": [0.5, 0.9] },
  });
  map.addLayer({
    id: `${SHAPE_LINKS}-arrows`,
    type: "symbol",
    source: SHAPE_LINKS,
    filter: ["get", "arrow"],
    layout: {
      "symbol-placement": "line-center",
      "icon-image": ["concat", "rad-arrow-", ["get", "key"]],
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "icon-rotation-alignment": "map",
    },
  });
  map.addLayer({
    id: `${SHAPE_LINKS}-labels`,
    type: "symbol",
    source: SHAPE_LINKS,
    minzoom: 5,
    filter: ["!=", ["get", "label"], ""],
    layout: {
      "symbol-placement": "line",
      "text-field": ["get", "label"],
      "text-size": 10,
      "text-font": ["Noto Sans Regular"],
      "text-offset": [0, -0.9],
    },
    paint: { "text-color": "#f8fafc", "text-halo-color": "#0f172a", "text-halo-width": 1.5 },
  });

  map.addSource(SHAPE_AREA_LABELS, { type: "geojson", data: EMPTY });
  map.addLayer({
    id: SHAPE_AREA_LABELS,
    type: "symbol",
    source: SHAPE_AREA_LABELS,
    layout: { "text-field": ["get", "label"], "text-size": 11, "text-font": ["Noto Sans Regular"], "text-max-width": 9 },
    paint: { "text-color": ["get", "color"], "text-halo-color": "#0f172a", "text-halo-width": 2 },
  });
  map.addSource(SHAPE_POINTS, { type: "geojson", data: EMPTY });
  map.addLayer({
    id: SHAPE_POINTS,
    type: "symbol",
    source: SHAPE_POINTS,
    layout: {
      "icon-image": ["get", "image"],
      "icon-size": ["interpolate", ["linear"], ["zoom"], 3, 0.6, 6, 0.85, 9, 1],
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "symbol-sort-key": ["-", 1, ["get", "rank"]],
    },
  });
  map.addLayer({
    id: SHAPE_POINT_LABELS,
    type: "symbol",
    source: SHAPE_POINTS,
    layout: {
      "text-field": ["get", "label"],
      "text-size": 10.5,
      "text-font": ["Noto Sans Regular"],
      "text-offset": [0, 1],
      "text-anchor": "top",
      "symbol-sort-key": ["get", "rank"],
    },
    paint: { "text-color": "#f8fafc", "text-halo-color": "#0f172a", "text-halo-width": 1.75 },
  });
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
