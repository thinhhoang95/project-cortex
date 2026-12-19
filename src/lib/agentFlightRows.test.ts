import { describe, expect, it } from "vitest";

import {
  buildPlanFlightRows,
  groupFlightRows,
  sortFlightRows,
  type AgentFlightRow,
} from "./agentFlightRows";
import type { Trajectory } from "./models";

const row = (
  flightId: string,
  delayMinutes: number,
  origin = "LFPG",
  destination = "EGLL",
  targeted = false,
): AgentFlightRow => ({
  flightId,
  callsign: flightId,
  origin,
  destination,
  delayMinutes,
  targeted,
});

describe("sortFlightRows", () => {
  it("sorts by delay with targeted flights first", () => {
    const rows = [row("A", 5), row("B", 40), row("C", 10, "LFPG", "EGLL", true)];
    expect(sortFlightRows(rows, "delay").map((r) => r.flightId)).toEqual(["C", "B", "A"]);
  });

  it("sorts by origin, then delay", () => {
    const rows = [row("A", 5, "LFPG"), row("B", 40, "EDDF"), row("C", 10, "EDDF")];
    expect(sortFlightRows(rows, "origin").map((r) => r.flightId)).toEqual(["B", "C", "A"]);
  });
});

describe("groupFlightRows", () => {
  it("returns one unnamed group without grouping", () => {
    const groups = groupFlightRows([row("A", 5), row("B", 40)], "none", "delay");
    expect(groups).toHaveLength(1);
    expect(groups[0].rows.map((r) => r.flightId)).toEqual(["B", "A"]);
    expect(groups[0].totalDelayMinutes).toBe(45);
  });

  it("orders airport groups by total delay", () => {
    const groups = groupFlightRows(
      [row("A", 5, "LFPG"), row("B", 40, "EDDF"), row("C", 10, "LFPG")],
      "origin",
      "delay",
    );
    expect(groups.map((g) => [g.label, g.totalDelayMinutes])).toEqual([
      ["From EDDF", 40],
      ["From LFPG", 15],
    ]);
  });

  it("orders delay classes from longest to shortest", () => {
    const groups = groupFlightRows([row("A", 5), row("B", 70), row("C", 0)], "delay_class", "delay");
    expect(groups.map((g) => g.label)).toEqual([">60 min", "≤15 min", "No delay"]);
  });

  it("lists a flight under each regulation that holds it", () => {
    const regs = new Map([
      ["A", [{ key: "s1", label: "Step 1" }, { key: "s2", label: "Step 2" }]],
      ["B", [{ key: "s2", label: "Step 2" }]],
    ]);
    const groups = groupFlightRows([row("A", 10), row("B", 30), row("C", 99)], "regulation", "delay", regs);
    expect(groups.map((g) => [g.label, g.rows.map((r) => r.flightId)])).toEqual([
      ["Step 2", ["B", "A"]],
      ["Step 1", ["A"]],
      ["Other flights", ["C"]],
    ]);
  });

  it("builds rows of a plan with direct delays, also for flights that are not loaded", () => {
    const loaded = new Map([
      ["1", { flightId: "1", callSign: "AFR1", origin: "LFPG", destination: "LEMD" } as Trajectory],
    ]);
    const rows = buildPlanFlightRows(
      {
        delays_by_flight: { "1": 5, "2": 20 },
        flight_metadata_by_flight: { "2": { origin: "EDDF", destination: "LIRF" } },
      },
      loaded,
    );
    expect(rows.map((r) => [r.callsign, r.origin, r.destination, r.delayMinutes])).toEqual([
      ["2", "EDDF", "LIRF", 20],
      ["AFR1", "LFPG", "LEMD", 5],
    ]);
    expect(buildPlanFlightRows(null, loaded)).toEqual([]);
  });
});
