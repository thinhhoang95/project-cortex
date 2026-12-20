import { afterEach, describe, expect, it } from "vitest";

import { trafficSourceKey, trafficUrl, useTrafficSourceStore } from "@/lib/trafficSource";

describe("trafficUrl", () => {
  afterEach(() => useTrafficSourceStore.getState().setPlan(null));

  it("leaves the endpoints of the filed traffic alone when no plan is set", () => {
    expect(trafficUrl("/api/tv_flights?traffic_volume_id=EGCHAN&ref_time_str=120000")).toBe(
      "/api/tv_flights?traffic_volume_id=EGCHAN&ref_time_str=120000",
    );
    expect(trafficSourceKey()).toBe("");
  });

  it("asks the day of the plan for the same thing, and keeps the query", () => {
    useTrafficSourceStore.getState().setPlan("20261220-014338_RN1LFSIK_3670e4f7300e");
    expect(trafficUrl("/api/tv_flights?traffic_volume_id=EG CHAN&ref_time_str=120000")).toBe(
      "/api/plan_day/tv_flights?traffic_volume_id=EG+CHAN&ref_time_str=120000&plan=20261220-014338_RN1LFSIK_3670e4f7300e",
    );
    expect(trafficUrl("/api/hotspot?threshold=0")).toBe("/api/plan_day/hotspot?threshold=0&plan=20261220-014338_RN1LFSIK_3670e4f7300e");
    expect(trafficUrl("/api/sector_metadata")).toBe("/api/plan_day/sector_metadata?plan=20261220-014338_RN1LFSIK_3670e4f7300e");
    expect(trafficSourceKey()).toBe("20261220-014338_RN1LFSIK_3670e4f7300e");
  });
});
