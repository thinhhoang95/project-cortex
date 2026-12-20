import { NextRequest, NextResponse } from "next/server";

import { maybeHandleUnauthorized, withAuth } from "@/app/api/_utils";

// One proxy for all endpoints of a router of the backend, e.g. `/dynamic_rad`. The answers pass through unread: the
// trajectories of a whole day are a binary block of some 18 MB. The browser keeps that block and asks whether it is
// still the same (ETag), so `If-None-Match` goes on to the backend and `304` comes back.

export type ProxyContext = { params: Promise<{ path: string[] }> };

/** Pass a request on to `<backend>/<router>/<path>` when `allowed` knows the path. */
export async function forwardToBackend(router: string, request: NextRequest, context: ProxyContext, allowed: RegExp): Promise<Response> {
  const path = (await context.params).path.join("/");
  if (!allowed.test(path)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const backend = process.env.BACKEND_URL || "http://localhost:8000";
  const known = request.headers.get("if-none-match");
  try {
    const upstream = await fetch(`${backend}/${router}/${path}${new URL(request.url).search}`, {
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
    console.error(`Error fetching ${router}/${path}:`, error);
    return NextResponse.json({ error: "The RAD service cannot be reached" }, { status: 502 });
  }
}
