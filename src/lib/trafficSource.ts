"use client";

import { create } from "zustand";

// Which traffic the airspace panels read (hotspots, the entries and flights of a traffic volume or a sector).
// Nothing set: the traffic of the day as the server has it, i.e. the filed trajectories (Monitoring and most pages).
// A plan: the planner routes of that stored plan (Dynamic RAD, Reroute Scenarios), from `/api/plan_day`.
// A page sets it while it is open (`useTrafficSource`); the panels need no change besides `trafficUrl` around their URLs.

type TrafficSourceState = {
  /** Folder name of the plan whose routes are the traffic, or null for the filed traffic. */
  plan: string | null;
  setPlan: (plan: string | null) => void;
};

export const useTrafficSourceStore = create<TrafficSourceState>((set) => ({
  plan: null,
  setPlan: (plan) => set((state) => (state.plan === plan ? state : { plan })),
}));

/** For cache keys and React keys: another traffic, another key. */
export function trafficSourceKey(): string {
  return useTrafficSourceStore.getState().plan ?? "";
}

/**
 * The URL of an airspace endpoint for the traffic that is set: `/api/tv_flights?x=1` stays as it is for the filed
 * traffic and becomes `/api/plan_day/tv_flights?x=1&plan=<plan>` for a plan.
 */
export function trafficUrl(url: string): string {
  const plan = useTrafficSourceStore.getState().plan;
  if (!plan || !url.startsWith("/api/")) return url;
  const [path, query = ""] = url.slice("/api/".length).split("?", 2);
  const params = new URLSearchParams(query);
  params.set("plan", plan);
  return `/api/plan_day/${path}?${params.toString()}`;
}
