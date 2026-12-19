import { fetchMapData } from "./mapData";
import type { Trajectory } from "./models";
import { readTrajectoryBlock } from "./trajectoryBlock";

/** The flown trajectories of a day, one per flight. */
export async function loadTrajectories(url: string): Promise<Trajectory[]> {
  return readTrajectoryBlock(await (await fetchMapData(url)).arrayBuffer()).flights;
}
