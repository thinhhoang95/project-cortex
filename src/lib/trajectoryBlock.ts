import type { Trajectory } from "./models";

export interface TrajectoryBlock {
  /** `flight_id`, `callsign`, `origin` and `destination` hold one value per flight; the sender may add more. */
  header: Record<string, any>;
  flights: Trajectory[];
}

/**
 * Reads the block that `server_tailwind.core.trajectory_block` writes: `RTRJ`, header length, header, offsets, then the
 * longitudes, latitudes, altitudes and times of all points. A flight with fewer than two points is left out.
 */
export function readTrajectoryBlock(buffer: ArrayBuffer): TrajectoryBlock {
  const view = new DataView(buffer);
  if (buffer.byteLength < 8 || view.getUint32(0, false) !== 0x5254524a) {
    throw new Error("The trajectories cannot be read");
  }
  const headerLength = view.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, headerLength)));
  const n: number = header.flights;
  const points: number = header.points;
  let at = 8 + headerLength;
  const offsets = new Uint32Array(buffer, at, n + 1);
  at += offsets.byteLength;
  const column = (k: number) => new Float32Array(buffer, at + k * points * 4, points);
  const [lon, lat, alt, time] = [column(0), column(1), column(2), column(3)];
  const flights: Trajectory[] = [];
  for (let i = 0; i < n; i += 1) {
    const [from, to] = [offsets[i], offsets[i + 1]];
    if (to - from < 2) continue;
    const coords: Trajectory["coords"] = [];
    for (let p = from; p < to; p += 1) coords.push([lon[p], lat[p], alt[p]]);
    const times = Array.from(time.subarray(from, to));
    flights.push({
      flightId: header.flight_id[i],
      callSign: header.callsign[i] || undefined,
      origin: header.origin[i],
      destination: header.destination[i],
      coords,
      times,
      t0: times[0],
      t1: times[times.length - 1],
    });
  }
  return { header, flights };
}
