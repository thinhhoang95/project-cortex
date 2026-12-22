import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SolutionRegulations from "@/components/regulation/SolutionRegulations";
import ContinueFrom from "@/components/solutions/ContinueFrom";
import { usePendingSolution } from "@/components/solutions/usePendingSolution";
import { committedRegulations } from "@/lib/regulationStateCommit";
import { planOfSolution, type SolutionRegulations as Regulations, type SolutionResult } from "@/lib/solutions";

vi.mock("@/components/solutions/usePendingSolution", async () => {
  const { create } = await import("zustand");
  return { usePendingSolution: create(() => ({ date: null, solution: null, open: vi.fn(), clear: vi.fn() })) };
});

const BAN = { op: "remove", annex: "2B", rule_id: "LS2863" };
const DIRECTIVE = { op: "add", annex: "2B", rule_id: "RR2F_1", fields: {} };
const SCENARIO = { op: "add", annex: "2B", rule_id: "RR2_RN1LFSIK", fields: { time_applicability: "12:00-16:00 (scenario)" } };
const show = (edits: object[], regulations: boolean, plan: string | null = "mix") =>
  renderToStaticMarkup(
    <ContinueFrom
      result={{ solution: "s", meta: { edits, traffic_day: "2023-07-16" }, record: { parts: { rad: true, reroutes: true, regulations }, sources: { plan } } } as unknown as SolutionResult}
    />,
  );

describe("going on from a solution", () => {
  beforeEach(() => usePendingSolution.setState({ date: null, solution: null }));

  it("offers the page of each part that is there", () => {
    const all = show([BAN, DIRECTIVE, SCENARIO], true);
    expect(all).toContain("Edit 1 rule change<");
    expect(all).toContain("Edit 2 reroutes");
    expect(all).toContain("Open the regulations");
    expect(show([BAN], false)).not.toContain("Open the regulations");
    expect(show([], false)).toContain("Show the new routes on the map"); // chosen without a rule
    expect(show([], true, null)).toContain("Open the regulations");
  });

  it("puts the regulations into the plan of the page and says what differs there", () => {
    const row = { traffic_volume: "LFMGG", time_window: "12:00-13:00", rate: 2, num_target_flights: 2, flight_ids: ["F1", "F2"], flights_known: true, not_there: [] };
    const found = {
      regulations: [{ ...row, flight_ids: [...row.flight_ids, "X1", "X2", "X3"], not_there: ["X1", "X2", "X3"] }, { ...row, time_window: "23:30-00:30", rate: 0 }, { ...row, flight_ids: ["F1"], flights_known: false }, { ...row, rate: null }],
    } satisfies Pick<Regulations, "regulations">;
    const { regulations, notes } = planOfSolution(found, { resourceDate: "2023-07-16", resourceStateId: "s0" });
    expect(regulations.map((item) => [item.activeTimeWindowFrom, item.activeTimeWindowTo, item.rate])).toEqual([
      [43200, 46800, 2],
      [84600, 86400, 0],
      [43200, 46800, 2],
    ]);
    expect(regulations[0]).toMatchObject({ trafficVolume: "LFMGG", flightIds: ["F1", "F2"], resourceStateId: "s0" });
    expect(notes).toHaveLength(4);
    expect(notes[0]).toContain("1 of them have rate 0");
    expect(notes[1]).toContain("3 flights are left out");
    // and back: what the page stores again is what it took up
    expect(committedRegulations(regulations)[0]).toEqual({ order: 1, traffic_volume: "LFMGG", rate: 2, time_window: "12:00-13:00", num_target_flights: 2, flight_ids: ["F1", "F2"] });
  });

  it("shows nothing on the Regulation page when no solution waits", () => {
    expect(renderToStaticMarkup(<SolutionRegulations onTraffic={() => undefined} busy={false} />)).toBe("");
  });
});
