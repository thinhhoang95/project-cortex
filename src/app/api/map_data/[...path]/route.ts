import { NextRequest, NextResponse } from "next/server";

import { maybeHandleUnauthorized, withAuth } from "@/app/api/_utils";

// Proxy for the backend's `/map_data` router: the files that the maps draw. They pass through unread. The browser keeps them
// and asks each time whether they are still the same (ETag), so `304` has to pass through as well.

type Context = { params: Promise<{ path: string[] }> };

const PATHS = /^(waypoints|\d{4}-\d{2}-\d{2}\/(flights|traffic_volumes|collapsed_sectors|tv_capacity_ranges))$/;
const PASSED_ON = ["content-type", "cache-control", "etag"];

export async function GET(request: NextRequest, context: Context): Promise<Response> {
  const path = (await context.params).path.join("/");
  if (!PATHS.test(path)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const backend = process.env.BACKEND_URL || "http://localhost:8000";
  const known = request.headers.get("if-none-match");
  try {
    // `?plan=`: the flights of the day of a draft instead of the filed ones
    const upstream = await fetch(`${backend}/map_data/${path}${new URL(request.url).search}`, {
      headers: withAuth(request, known ? { "If-None-Match": known } : undefined),
      cache: "no-store",
      signal: request.signal,
    });
    const unauthorized = await maybeHandleUnauthorized(upstream);
    if (unauthorized) return unauthorized;
    const headers = new Headers();
    for (const name of PASSED_ON) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (!upstream.ok && upstream.status !== 304) headers.set("cache-control", "no-store");
    return new NextResponse(upstream.status === 304 ? null : upstream.body, { status: upstream.status, headers });
  } catch (error) {
    if (request.signal.aborted) return new NextResponse(null, { status: 499 });
    console.error(`Error fetching map_data/${path}:`, error);
    return NextResponse.json({ error: "The map data cannot be reached" }, { status: 502 });
  }
}
