import type {
  SaPosthocAnalysisResponse,
  SaPosthocOccupancyResponse,
} from "@/lib/agentSaTypes";

/** Best plan and proven bound over solve time. Null where the solver gave no value. */
export interface MilpObjectiveHistory {
  series: string;
  elapsed_s: number[];
  phase: Array<string | null>;
  total_improvement: number[];
  improvement_upper_bound: Array<number | null>;
  delay_component_delta: Array<number | null>;
  capacity_component_delta: Array<number | null>;
}

export interface MilpSolver {
  name?: string | null;
  method?: string | null;
  status?: string | null;
  termination_reason?: string | null;
  lower_bound?: number | null;
  absolute_gap?: number | null;
  relative_gap?: number | null;
  improvement_upper_bound?: number | null;
  random_seed?: number | null;
  time_limit_s?: number | null;
  statistics?: Record<string, number | null>;
}

export interface MilpLimits {
  delayed_flights?: number | null;
  total_delay_min?: number | null;
  delay_per_flight_min?: number | null;
}

export interface MilpPosthocAnalysisResponse
  extends Omit<SaPosthocAnalysisResponse, "objective_history"> {
  case?: string | null;
  traffic?: string | null;
  objective_history?: MilpObjectiveHistory;
  solver?: MilpSolver;
  limits?: MilpLimits;
  eligibility?: { mode?: string | null; eligible_flight_count?: number | null };
}

export type MilpPosthocOccupancyResponse = SaPosthocOccupancyResponse;
