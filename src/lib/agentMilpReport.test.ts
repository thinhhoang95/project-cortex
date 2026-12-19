import { describe, expect, it } from "vitest";
import {
  axisTicks,
  buildMilpConvergence,
  describeOptimality,
  volumesOfHotspotChanges,
} from "@/lib/agentMilpReport";

const history = (bounds: Array<number | null>, gains: number[]) => ({
  series: "incumbent",
  elapsed_s: gains.map((_, index) => index * 60),
  phase: gains.map(() => "solving"),
  total_improvement: gains,
  improvement_upper_bound: bounds,
  delay_component_delta: gains.map(() => null),
  capacity_component_delta: gains.map(() => null),
});

describe("agentMilpReport", () => {
  it("cuts early bounds that would flatten the curve", () => {
    const result = buildMilpConvergence(history([null, 334040, 48000, 44588], [0, 0, 0, 43641]));
    expect(result?.points.map((p) => p.minutes)).toEqual([0, 1, 2, 3]);
    expect(result?.points[0].upperBound).toBeNull();
    expect(result?.axisMax).toBe(80000);
    expect(result?.boundCutOff).toBe(true);
  });

  it("keeps every bound when they are close to the plan", () => {
    const result = buildMilpConvergence(history([null, 70, 65], [0, 50, 60]));
    expect(result).toMatchObject({ axisMax: 80, boundCutOff: false });
    expect(buildMilpConvergence(undefined)).toBeNull();
  });

  it("spaces round ticks evenly", () => {
    expect(axisTicks(127000)).toEqual([0, 50000, 100000, 150000]);
    expect(axisTicks(66882)).toEqual([0, 20000, 40000, 60000, 80000]);
    expect(axisTicks(95)).toEqual([0, 20, 40, 60, 80, 100]);
    expect(axisTicks(0)).toHaveLength(6);
  });

  it("states what is proven", () => {
    expect(describeOptimality({ absolute_gap: 946.8, relative_gap: 0.00326 })).toEqual({
      value: "0.3%",
      detail: "a better plan gains at most 947 more",
    });
    expect(describeOptimality({ absolute_gap: 0, relative_gap: 0 }).value).toBe("Optimal");
    expect(describeOptimality({ absolute_gap: null }).value).toBe("No bound");
  });

  it("splits volumes by the change of overloaded bins", () => {
    const entry = (id: string, removed: number, added: number) => ({
      traffic_volume_id: id,
      extinguished_hotspot_bin_count: removed,
      new_hotspot_bin_count: added,
      net_hotspot_bin_delta: added - removed,
      extinguished_hotspot_segment_count: 0,
      new_hotspot_segment_count: 0,
    });
    expect(volumesOfHotspotChanges([entry("A", 1, 0), entry("B", 0, 2), entry("C", 3, 3)])).toEqual([
      { trafficVolumeId: "A", role: "relieved", details: ["1 overloaded bin removed, 0 new"] },
      { trafficVolumeId: "B", role: "worsened", details: ["0 overloaded bins removed, 2 new"] },
    ]);
  });
});
