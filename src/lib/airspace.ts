import { fetchMapData } from "./mapData";

export async function loadSectors(url: string): Promise<GeoJSON.FeatureCollection> {
  return (await fetchMapData(url)).json();
}
