import { NextRequest } from "next/server";

import { forwardToBackend, type ProxyContext } from "@/app/api/_backendProxy";

// The backend's `/regulation_effect` router: what the delays of a regulation do to the complexity counts of the sectors,
// when the server works on the planner routes of a draft.

const POST_PATHS = /^complexity$/;

export async function POST(request: NextRequest, context: ProxyContext) {
  return forwardToBackend("regulation_effect", request, context, POST_PATHS);
}
