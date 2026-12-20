import { NextRequest } from "next/server";

import { forwardToBackend, type ProxyContext } from "@/app/api/_backendProxy";

// All endpoints of the backend's `/dynamic_rad` router (see `_backendProxy`).

const GET_PATHS = /^(status|components|component|trajectories|rule_flights|rule_shape|flight|rules|rule|result|jobs\/[0-9a-f]+)$/;
const POST_PATHS = /^(prepare|preview|compute|jobs\/[0-9a-f]+\/cancel)$/;

export async function GET(request: NextRequest, context: ProxyContext) {
  return forwardToBackend("dynamic_rad", request, context, GET_PATHS);
}

export async function POST(request: NextRequest, context: ProxyContext) {
  return forwardToBackend("dynamic_rad", request, context, POST_PATHS);
}
