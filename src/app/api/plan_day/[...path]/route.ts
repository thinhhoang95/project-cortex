import { NextRequest } from "next/server";

import { forwardToBackend, type ProxyContext } from "@/app/api/_backendProxy";

// All endpoints of the backend's `/plan_day` router: what the airspace panels show (hotspots, the entries and the
// flights of a traffic volume or a sector), for the planner routes of a stored plan instead of the filed traffic.
// The data paths have the names of the API routes of the filed traffic (`/api/hotspot`, `/api/tv_flights`, ...).
// `tv` is the comparison of a plan with its base: demand, excess and hotspots of the traffic volumes, before and after.

const GET_PATHS = /^(status|tv|hotspot|tv_count_with_capacity|tv_flights|tv_flight_level_bin_flights|sector_metadata|sector_count_with_capacity|sector_flights)$/;
const POST_PATHS = /^(prepare|tv|count_base)$/;

export async function GET(request: NextRequest, context: ProxyContext) {
  return forwardToBackend("plan_day", request, context, GET_PATHS);
}

export async function POST(request: NextRequest, context: ProxyContext) {
  return forwardToBackend("plan_day", request, context, POST_PATHS);
}
