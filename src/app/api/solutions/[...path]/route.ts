import { NextRequest } from "next/server";

import { forwardToBackend, type ProxyContext } from "@/app/api/_backendProxy";

// All endpoints of the backend's `/solutions` router: the network solutions. Their jobs come from `/api/dynamic_rad`.

const GET_PATHS = /^(list|result|demand|tracks|draft|regulations)$/;
const POST_PATHS = /^(build|delete)$/;

export async function GET(request: NextRequest, context: ProxyContext) {
  return forwardToBackend("solutions", request, context, GET_PATHS);
}

export async function POST(request: NextRequest, context: ProxyContext) {
  return forwardToBackend("solutions", request, context, POST_PATHS);
}
