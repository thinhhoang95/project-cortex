export type AgentRunMethodology = "rz" | "sa" | "ga" | "milp";

export interface AgentRunRef {
  runId: string;
  methodology: AgentRunMethodology;
  runKey: string;
}

export interface AgentSolListRun {
  run_id: string;
  methodology: AgentRunMethodology | string;
  best_total_improvement: number | null;
  status: "completed" | "ongoing" | string;
  case?: string | null;
  /** Traffic file the run was solved on: "standard", "rnest" or "custom". */
  traffic?: string | null;
}

/** Label of a run on other traffic than the one the app shows; null for the standard traffic. */
export function trafficLabel(traffic: string | null | undefined): string | null {
  const value = traffic?.trim().toLowerCase();
  if (!value || value === "standard") return null;
  return value === "rnest" ? "RNEST traffic" : "Custom traffic";
}

export function normalizeAgentRunMethodology(
  value: unknown,
): AgentRunMethodology | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "rz" || normalized === "sa" || normalized === "ga" || normalized === "milp") {
    return normalized;
  }
  return null;
}

export function buildAgentRunKey(
  methodology: AgentRunMethodology,
  runId: string,
): string {
  return `${methodology}:${runId}`;
}

export function createAgentRunRef(
  methodology: AgentRunMethodology,
  runId: string,
): AgentRunRef {
  return {
    runId,
    methodology,
    runKey: buildAgentRunKey(methodology, runId),
  };
}

export function toAgentRunRef(
  run:
    | {
        run_id?: string | null;
        runId?: string | null;
        methodology?: string | null;
      }
    | null
    | undefined,
): AgentRunRef | null {
  if (!run) return null;
  const methodology = normalizeAgentRunMethodology(run.methodology);
  const runId = typeof run.run_id === "string"
    ? run.run_id.trim()
    : typeof run.runId === "string"
      ? run.runId.trim()
      : "";

  if (!methodology || !runId) return null;
  return createAgentRunRef(methodology, runId);
}
