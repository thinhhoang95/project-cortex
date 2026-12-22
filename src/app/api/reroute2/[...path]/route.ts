import { NextRequest } from "next/server";

import { forwardToBackend, type ProxyContext } from "@/app/api/_backendProxy";

// All endpoints of the backend's `/reroute2` router: the reroute scenarios, and switching them on. Jobs, routes and
// results of a plan come from `/api/dynamic_rad`, its traffic volumes from `/api/plan_day`.

const GET_PATHS = /^(status|scenarios|scenario|shape|complexity|custom|airspaces)$/;
const POST_PATHS = /^(preview|compute|directive_shape|custom_check|custom_save|custom_delete)$/;

export async function GET(request: NextRequest, context: ProxyContext) {
  return forwardToBackend("reroute2", request, context, GET_PATHS);
}

export async function POST(request: NextRequest, context: ProxyContext) {
  return forwardToBackend("reroute2", request, context, POST_PATHS);
}
