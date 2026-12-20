import { NextRequest } from "next/server";

import { forwardToBackend, type ProxyContext } from "@/app/api/_backendProxy";

// All endpoints of the backend's `/drafts` router: the stored plans of the day with what is computed for each, and
// renaming and removing one.

const GET_PATHS = /^list$/;
const POST_PATHS = /^(rename|delete)$/;

export async function GET(request: NextRequest, context: ProxyContext) {
  return forwardToBackend("drafts", request, context, GET_PATHS);
}

export async function POST(request: NextRequest, context: ProxyContext) {
  return forwardToBackend("drafts", request, context, POST_PATHS);
}
