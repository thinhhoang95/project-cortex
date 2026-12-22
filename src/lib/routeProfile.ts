import type { Trajectory } from "@/lib/models";

// The height of a route along its way, so that the route before and after an edit can be laid over each other.

/** `nm`: distance flown since the start; `fl`: flight level. */
export interface ProfilePoint {
  nm: number;
  fl: number;
}

const EARTH_NM = 3440.065;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

function distanceNm(a: Trajectory["coords"][number], b: Trajectory["coords"][number]): number {
  const h = Math.sin(rad(b[1] - a[1]) / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(rad(b[0] - a[0]) / 2) ** 2;
  return 2 * EARTH_NM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Empty when the track has no heights. */
export function profileOf(track: Trajectory | undefined): ProfilePoint[] {
  if (!track || track.coords.some((point) => typeof point[2] !== "number")) return [];
  let nm = 0;
  return track.coords.map((point, i) => {
    if (i) nm += distanceNm(track.coords[i - 1], point);
    return { nm, fl: (point[2] as number) / 100 };
  });
}

/** The level at a distance, between the two points around it; null beyond the ends. */
export function levelAt(profile: ProfilePoint[], nm: number): number | null {
  if (!profile.length || nm < 0 || nm > profile[profile.length - 1].nm) return null;
  const at = profile.findIndex((point) => point.nm >= nm);
  if (at <= 0) return profile[0].fl;
  const [a, b] = [profile[at - 1], profile[at]];
  return b.nm === a.nm ? b.fl : a.fl + ((b.fl - a.fl) * (nm - a.nm)) / (b.nm - a.nm);
}

export function highestLevel(profile: ProfilePoint[]): number | null {
  return profile.length ? Math.round(Math.max(...profile.map((point) => point.fl))) : null;
}

/** Both profiles as one table for a chart: a row at every point of either, with the level of both there. */
export function comparedProfile(before: ProfilePoint[], after: ProfilePoint[]): { nm: number; before: number | null; after: number | null }[] {
  const stops = [...new Set([...before, ...after].map((point) => point.nm))].sort((a, b) => a - b);
  return stops.map((nm) => ({ nm, before: levelAt(before, nm), after: levelAt(after, nm) }));
}
