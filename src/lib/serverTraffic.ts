import { create } from "zustand";

// Which traffic the backend works on: the filed traffic of the selected date, or the planner routes of a draft (a stored
// plan of the Dynamic RAD and Reroute Scenarios pages). There is one for the whole server; the Regulation page switches it
// (`POST /resource_context/traffic`). Every page reads it from the resource context when it opens.

export interface ServerTraffic {
  /** Folder name of the draft; null for the filed traffic. */
  plan: string | null;
  /** Its name for the pages. */
  label: string | null;
}

type TrafficContext = { traffic_plan?: string | null; traffic_label?: string | null } | null | undefined;

export const useServerTraffic = create<ServerTraffic>(() => ({ plan: null, label: null }));

/** Take over what the resource context of the backend says. */
export function takeServerTraffic(context: TrafficContext): void {
  const plan = context?.traffic_plan || null;
  const label = plan ? context?.traffic_label || plan : null;
  const now = useServerTraffic.getState();
  if (now.plan !== plan || now.label !== label) useServerTraffic.setState({ plan, label });
}

export function serverTrafficPlan(): string | null {
  return useServerTraffic.getState().plan;
}
