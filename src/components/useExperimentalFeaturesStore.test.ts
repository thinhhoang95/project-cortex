import { describe, expect, it } from "vitest";
import { isExperimentalRoute, useExperimentalFeaturesStore } from "@/components/useExperimentalFeaturesStore";

describe("experimental features flag", () => {
  it("is off by default and can be switched", () => {
    expect(useExperimentalFeaturesStore.getState().enabled).toBe(false);
    useExperimentalFeaturesStore.getState().setEnabled(true);
    expect(useExperimentalFeaturesStore.getState().enabled).toBe(true);
    useExperimentalFeaturesStore.getState().setEnabled(false);
  });

  it("gates the older pages but not the default ones", () => {
    for (const path of ["/predictions", "/rad-preview", "/complexity", "/reroute", "/flows", "/flows/abc", "/solution-comparison", "/reroute/"]) {
      expect(isExperimentalRoute(path)).toBe(true);
    }
    for (const path of ["/", "/dynamic-rad", "/reroute-scenarios", "/regulations", "/original_count", "/login", null]) {
      expect(isExperimentalRoute(path)).toBe(false);
    }
  });
});
