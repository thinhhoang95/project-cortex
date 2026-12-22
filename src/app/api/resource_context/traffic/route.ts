import { NextRequest, NextResponse } from "next/server";

import { maybeHandleUnauthorized, withAuth } from "@/app/api/_utils";

const API_BASE_URL = process.env.BACKEND_URL || "http://localhost:8000";

// Switches the traffic that the backend works on: `{plan: null}` for the filed traffic, `{plan: "<draft>"}` for the
// planner routes of a draft. `restart: true` drops the applied regulations when the traffic stays the same. Loading a day takes up to a minute.
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const plan = typeof body?.plan === "string" && body.plan.trim() ? body.plan.trim() : null;

    const upstream = await fetch(`${API_BASE_URL}/resource_context/traffic`, {
      method: "POST",
      headers: withAuth(request, { "Content-Type": "application/json" }),
      body: JSON.stringify({ plan, restart: body?.restart === true }),
      cache: "no-store",
    });

    const unauthorized = await maybeHandleUnauthorized(upstream, "Unauthorized");
    if (unauthorized) return unauthorized;

    const raw = await upstream.text();
    const payload = raw ? JSON.parse(raw) : {};

    if (!upstream.ok) {
      const detail = payload?.detail;
      const message = (typeof detail === "object" ? detail?.message : detail) || payload?.error || `Failed to switch the traffic (${upstream.status})`;
      return NextResponse.json({ error: message, code: typeof detail === "object" ? detail?.code : undefined }, { status: upstream.status });
    }

    return NextResponse.json(payload);
  } catch (error) {
    console.error("Error switching the traffic:", error);
    return NextResponse.json({ error: "Failed to switch the traffic" }, { status: 500 });
  }
}
