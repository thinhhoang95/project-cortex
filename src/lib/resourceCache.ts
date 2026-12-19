import { clearTrafficVolumeCache } from "@/lib/trafficVolumes";
import { clearTvCapacityRangesCache } from "@/lib/tvCapacityRanges";

export function clearResourceCaches(): void {
  clearTrafficVolumeCache();
  clearTvCapacityRangesCache();
}
