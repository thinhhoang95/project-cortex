import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/map_data/[...path]/route";

const get = (path: string, headers?: Record<string, string>) =>
  GET(new NextRequest("http://localhost/api/map_data/x", { headers }), { params: Promise.resolve({ path: path.split("/") }) });

describe("/api/map_data", () => {
  const originalFetch = global.fetch;
  const upstream = vi.fn<typeof fetch>();

  beforeEach(() => {
    process.env.BACKEND_URL = "http://backend";
    upstream.mockReset();
    global.fetch = upstream;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.BACKEND_URL;
    vi.restoreAllMocks();
  });

  it("passes the file on as it is, with what the browser needs to keep it", async () => {
    const block = new Uint8Array([0x52, 0x54, 0x52, 0x4a, 0, 255]);
    const headers = { "Content-Type": "application/octet-stream", ETag: '"1"', "Cache-Control": "private, no-cache", "X-Other": "1" };
    upstream.mockResolvedValue(new Response(block, { headers }));

    const response = await get("2023-07-16/flights", { Authorization: "Bearer t" });

    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe("http://backend/map_data/2023-07-16/flights");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer t" });
    expect(response.headers.get("etag")).toBe('"1"');
    expect(response.headers.get("cache-control")).toBe("private, no-cache");
    expect(response.headers.get("x-other")).toBeNull();
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(block);
  });

  it("asks whether a kept file is still the same", async () => {
    upstream.mockResolvedValue(new Response(null, { status: 304, headers: { ETag: '"1"' } }));
    const response = await get("waypoints", { "If-None-Match": '"1"' });
    expect(upstream.mock.calls[0][1]?.headers).toMatchObject({ "If-None-Match": '"1"' });
    expect(response.status).toBe(304);
    expect(response.headers.get("etag")).toBe('"1"');
  });

  it("reaches only the map files", async () => {
    for (const path of ["../token", "2023-07-16", "2023-07-16/so6", "x/flights", "2023-07-16/flights/x", "waypoints/.."]) {
      expect((await get(path)).status).toBe(404);
    }
    expect(upstream).not.toHaveBeenCalled();
  });

  it("says so when a file is missing, the login has ended or the backend is down", async () => {
    upstream.mockResolvedValueOnce(Response.json({ detail: "none" }, { status: 404, headers: { "Cache-Control": "private" } }));
    const missing = await get("2023-07-17/tv_capacity_ranges");
    expect([missing.status, missing.headers.get("cache-control")]).toEqual([404, "no-store"]);
    upstream.mockResolvedValueOnce(Response.json({ detail: "expired" }, { status: 401 }));
    expect((await get("waypoints")).status).toBe(401);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    upstream.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    expect((await get("waypoints")).status).toBe(502);
  });
});
