import { NextRequest, NextResponse } from "next/server";

import { maybeHandleUnauthorized, withAuth } from "@/app/api/_utils";

// One proxy for all endpoints of the backend's `/dynamic_rad` router. The answers pass through unread: the trajectories
// of a whole day are a binary block of some 18 MB. The browser keeps that block and asks whether it is still the same
// (ETag), so `If-None-Match` goes on to the backend and `304` comes back.

type Context = { params: Promise<{ path: string[] }> };

const GET_PATHS = /^(status|components|component|trajectories|rule_flights|rule_shape|flight|rules|rule|result|jobs\/[0-9a-f]+)$/;
const POST_PATHS = /^(prepare|preview|compute|jobs\/[0-9a-f]+\/cancel)$/;

async function forward(request: NextRequest, context: Context, allowed: RegExp): Promise<Response> {
  const path = (await context.params).path.join("/");
  if (!allowed.test(path)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const backend = process.env.BACKEND_URL || "http://localhost:8000";
  const known = request.headers.get("if-none-match");
  try {
    const upstream = await fetch(`${backend}/dynamic_rad/${path}${new URL(request.url).search}`, {
      method: request.method,
      headers: withAuth(request, { "Content-Type": "application/json", ...(known ? { "If-None-Match": known } : {}) }),
      body: request.method === "POST" ? await request.text() : undefined,
      cache: "no-store",
      signal: request.signal,
    });
    const unauthorized = await maybeHandleUnauthorized(upstream);
    if (unauthorized) return unauthorized;
    const etag = upstream.headers.get("etag");
    const kept = etag !== null && (upstream.ok || upstream.status === 304);
    const headers = new Headers({ "cache-control": kept ? (upstream.headers.get("cache-control") ?? "private, no-cache") : "no-store" });
    if (kept) headers.set("etag", etag);
    const type = upstream.headers.get("content-type");
    if (type) headers.set("content-type", type);
    return new NextResponse(upstream.status === 304 ? null : upstream.body, { status: upstream.status, headers });
  } catch (error) {
    if (request.signal.aborted) return new NextResponse(null, { status: 499 });
    console.error(`Error fetching dynamic_rad/${path}:`, error);
    return NextResponse.json({ error: "The RAD service cannot be reached" }, { status: 502 });
  }
}

export async function GET(request: NextRequest, context: Context) {
  return forward(request, context, GET_PATHS);
}

export async function POST(request: NextRequest, context: Context) {
  return forward(request, context, POST_PATHS);
}
