"use client";

import maplibregl, { type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Maximize2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { BUTTON } from "@/components/dynamic-rad/ui";
import { useThemeStore } from "@/components/useThemeStore";
import { boundsOf } from "@/lib/dynamicRad";
import { createMapStyle } from "@/lib/mapStyle";
import type { Trajectory } from "@/lib/models";

// The routes that an edit replaced and the routes it gave, on one map: where the traffic was, and where it is now.

/** The same line styles as on the main map. */
export const BEFORE_LINE = "#94a3b8";
export const AFTER_LINE = "#f8fafc";
export const PICKED_LINE = "#fbbf24";

const BEFORE = "pattern-before";
const AFTER = "pattern-after";
const PICKED_BEFORE = "pattern-picked-before";
const PICKED_AFTER = "pattern-picked-after";
const ENDS = "pattern-picked-ends";
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export type PatternSide = "both" | "before" | "after";

type Props = {
  before: Trajectory[];
  after: Trajectory[];
  show: PatternSide;
  /** One flight to bring out; the map moves to it. */
  pickedId: string | null;
  onPick: (flightId: string | null) => void;
  className?: string;
};

function lines(tracks: Trajectory[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: tracks.map((track) => ({
      type: "Feature",
      geometry: { type: "LineString", coordinates: track.coords.map(([lon, lat]) => [lon, lat]) },
      properties: { flightId: track.flightId },
    })),
  };
}

/** Many lines on one another add up, so each one is fainter the more there are; where many run together it gets bright. */
function opacity(count: number): number {
  return Math.min(0.9, Math.max(0.18, 45 / Math.max(1, count)));
}

export default function RoutePatternMap({ before, after, show, pickedId, onPick, className = "" }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  const [ready, setReady] = useState(false);
  const theme = useThemeStore((state) => state.theme);

  const all = useMemo(() => boundsOf([...before, ...after]), [after, before]);
  const picked = useMemo(
    () => ({
      before: before.filter((track) => track.flightId === pickedId),
      after: after.filter((track) => track.flightId === pickedId),
    }),
    [after, before, pickedId],
  );

  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: createMapStyle(theme, 512),
      center: [6, 48],
      zoom: 3.6,
      attributionControl: false,
      dragRotate: false,
      touchPitch: false,
      pitchWithRotate: false,
      renderWorldCopies: false,
    });
    mapRef.current = map;
    setReady(false);
    map.on("load", () => {
      for (const id of [BEFORE, AFTER, PICKED_BEFORE, PICKED_AFTER, ENDS]) map.addSource(id, { type: "geojson", data: EMPTY });
      map.addLayer({
        id: BEFORE,
        type: "line",
        source: BEFORE,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": BEFORE_LINE, "line-width": 1.5, "line-dasharray": [2, 2] },
      });
      map.addLayer({
        id: AFTER,
        type: "line",
        source: AFTER,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": AFTER_LINE, "line-width": 1.75 },
      });
      // a dark line under the picked ones keeps them apart from the pattern they lie on
      for (const [id, dash] of [[PICKED_BEFORE, true], [PICKED_AFTER, false]] as const) {
        map.addLayer({ id: `${id}-case`, type: "line", source: id, paint: { "line-color": "#0f172a", "line-width": 7, "line-opacity": 0.85 } });
        map.addLayer({
          id,
          type: "line",
          source: id,
          paint: { "line-color": dash ? BEFORE_LINE : PICKED_LINE, "line-width": 3.5, ...(dash ? { "line-dasharray": [2, 1.5] } : {}) },
        });
      }
      map.addLayer({
        id: ENDS,
        type: "circle",
        source: ENDS,
        paint: { "circle-radius": 5, "circle-color": PICKED_LINE, "circle-stroke-color": "#0f172a", "circle-stroke-width": 2 },
      });
      map.addLayer({
        id: `${ENDS}-names`,
        type: "symbol",
        source: ENDS,
        layout: { "text-field": ["get", "name"], "text-size": 12, "text-font": ["Noto Sans Regular"], "text-offset": [0, -1.1], "text-anchor": "bottom", "text-allow-overlap": true },
        paint: { "text-color": "#f8fafc", "text-halo-color": "#0f172a", "text-halo-width": 2 },
      });
      for (const layer of [BEFORE, AFTER]) {
        map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
      }
      map.on("click", (event) => {
        const around: [maplibregl.PointLike, maplibregl.PointLike] = [
          [event.point.x - 4, event.point.y - 4],
          [event.point.x + 4, event.point.y + 4],
        ];
        const found = map.queryRenderedFeatures(around, { layers: [AFTER, BEFORE] })[0];
        pick.current(found ? String(found.properties?.flightId ?? "") || null : null);
      });
      setReady(true);
      map.resize();
    });
    // the dialog gets its size after the map was made
    const watcher = new ResizeObserver(() => map.resize());
    watcher.observe(containerRef.current);
    return () => {
      watcher.disconnect();
      mapRef.current = null;
      setReady(false);
      map.remove();
    };
  }, [theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource(BEFORE) as GeoJSONSource).setData(lines(before));
    (map.getSource(AFTER) as GeoJSONSource).setData(lines(after));
  }, [after, before, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const dim = pickedId ? 0.45 : 1;
    map.setLayoutProperty(BEFORE, "visibility", show === "after" ? "none" : "visible");
    map.setLayoutProperty(AFTER, "visibility", show === "before" ? "none" : "visible");
    map.setPaintProperty(BEFORE, "line-opacity", opacity(before.length) * dim);
    map.setPaintProperty(AFTER, "line-opacity", opacity(after.length) * dim);
  }, [after.length, before.length, pickedId, ready, show]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource(PICKED_BEFORE) as GeoJSONSource).setData(lines(picked.before));
    (map.getSource(PICKED_AFTER) as GeoJSONSource).setData(lines(picked.after));
    const track = picked.after[0] ?? picked.before[0];
    const ends = track ? [{ at: track.coords[0], name: track.origin ?? "" }, { at: track.coords[track.coords.length - 1], name: track.destination ?? "" }] : [];
    (map.getSource(ENDS) as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: ends.map((end) => ({ type: "Feature", geometry: { type: "Point", coordinates: [end.at[0], end.at[1]] }, properties: { name: end.name } })),
    });
    const bounds = boundsOf([...picked.before, ...picked.after]);
    map.resize(); // the map is lower while the altitude is shown under it
    if (bounds) map.fitBounds(bounds, { padding: 70, maxZoom: 8, duration: 700 });
  }, [picked, ready]);

  const fitAll = () => {
    if (all) mapRef.current?.fitBounds(all, { padding: 50, maxZoom: 8, duration: 700 });
  };
  const fitted = useRef(false);
  useEffect(() => {
    if (!ready || !all || fitted.current) return;
    fitted.current = true;
    mapRef.current?.fitBounds(all, { padding: 50, maxZoom: 8, duration: 0 });
  }, [all, ready]);

  return (
    <div className={`relative overflow-hidden rounded-xl border border-white/10 bg-slate-900 ${className}`}>
      <div ref={containerRef} className="absolute inset-0" data-testid="route-pattern-map" />
      <button type="button" className={`${BUTTON} absolute right-2 top-2 !bg-slate-900/80`} onClick={fitAll} title="Show all routes">
        <Maximize2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        All routes
      </button>
    </div>
  );
}
