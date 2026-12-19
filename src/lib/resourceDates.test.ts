import { describe, expect, it } from "vitest";

import { getResourcePathsForDate } from "@/lib/dataPaths";
import { isResourceDateReady, listResourceDates } from "@/lib/resourceDates";

const context = {
  selected_date: "2023-07-16",
  available_dates: ["2023-07-29", "2023-07-16", "not a date"],
  manifest_path: "/srv/resource_manifest.json",
  generation: 4,
  resolved_paths: {},
};

describe("resourceDates", () => {
  it("offers the dates of the server, in order", () => {
    expect(listResourceDates(context, null)).toEqual([
      { date: "2023-07-16", status: "ready", isActive: true },
      { date: "2023-07-29", status: "ready", isActive: false },
    ]);
    expect(listResourceDates(null, "2023-07-16")).toEqual([]);
  });

  it("is ready for a date of the server only", () => {
    expect(isResourceDateReady("2023-07-29", context)).toBe(true);
    expect(isResourceDateReady("2023-07-17", context)).toBe(false);
    expect(isResourceDateReady("2023-07-16", null)).toBe(false);
    expect(isResourceDateReady(null, context)).toBe(false);
  });

  it("asks the backend for the files of a date, and refuses anything else", () => {
    expect(getResourcePathsForDate("2023-07-16").flights).toBe("/api/map_data/2023-07-16/flights");
    expect(() => getResourcePathsForDate("")).toThrow("No map data");
    expect(() => getResourcePathsForDate("../token")).toThrow("No map data");
  });
});
