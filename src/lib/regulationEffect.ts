import { backendApi, type RadJob, type ResultPayload } from "@/lib/dynamicRad";

// What the delays of a regulation do to the complexity counts of the sectors. The backend counts them when it works on
// the planner routes of a draft (`server_tailwind.regulation_effect`); the answer has the form of the comparison of an
// edited plan with its base, so the same table and charts show it.

export interface DelaySummary {
  /** Flights that the regulation delays, and their delay in minutes. */
  flights: number;
  total_min: number;
  max_min: number;
  /** What the regulations applied so far had delayed already: the "before" side. */
  flights_delayed_before: number;
  total_min_before: number;
  /** Delayed flights without a trajectory in the draft. */
  not_counted: string[];
  /** Delayed flights that now fly past midnight; the counts stop there. */
  past_midnight: string[];
}

export type ComplexityEffect = Omit<ResultPayload, "meta"> & {
  available: true;
  ready: true;
  meta: ResultPayload["meta"] & { delay: DelaySummary };
};

export type ComplexityAnswer =
  | ComplexityEffect
  | { available: true; ready: false; job: RadJob | null }
  /** The server works on the filed traffic: there are no planner routes to count. */
  | { available: false; ready: false; reason: string };

const { post } = backendApi("regulation_effect");

export const regulationEffectApi = {
  /** The comparison, or the job that makes it (started unless `start` is false). */
  complexity: (delays: Record<string, number>, start = true) => post<ComplexityAnswer>("complexity", { delays_min: delays, start }),
};

/** The flights with a delay, as the backend wants them: flight -> minutes. */
export function delayedFlights(delays: Record<string, number> | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [flight, minutes] of Object.entries(delays ?? {})) {
    const value = Number(minutes);
    if (flight.trim() && Number.isFinite(value) && value > 0) out[flight.trim()] = value;
  }
  return out;
}

/** Equal for equal delays, whatever the order of the flights. */
export function delaysKey(delays: Record<string, number>): string {
  return Object.keys(delays)
    .sort()
    .map((flight) => `${flight}:${delays[flight]}`)
    .join("|");
}
