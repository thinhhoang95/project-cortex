import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET, POST } from "@/app/api/plan_day/[...path]/route";

const context = (path: string) => ({ params: Promise.resolve({ path: path.split("/") }) });
const request = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) =>
  new NextRequest(`http://localhost/api/plan_day/${path}`, init);

describe("/api/plan_day", () => {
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

  it("asks the backend for the panels of a plan, with the query and the login", async () => {
    upstream.mockImplementation(async () => Response.json({ hotspots: [], count: 0, metadata: {} }));

    const response = await GET(request("hotspot?threshold=0&plan=p", { headers: { Authorization: "Bearer t" } }), context("hotspot"));

    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe("http://backend/plan_day/hotspot?threshold=0&plan=p");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer t" });
    expect(await response.json()).toEqual({ hotspots: [], count: 0, metadata: {} });
    for (const path of ["status", "tv", "tv_count_with_capacity", "tv_flights", "tv_flight_level_bin_flights", "sector_metadata", "sector_count_with_capacity", "sector_flights"]) {
      expect((await GET(request(`${path}?plan=p`), context(path))).status).toBe(200);
    }
  });

  it("starts the jobs", async () => {
    upstream.mockImplementation(async () => Response.json({ job_id: "j" }));
    for (const path of ["prepare", "tv", "count_base"]) {
      const response = await POST(request(path, { method: "POST", body: '{"plan":"p"}' }), context(path));
      expect(response.status).toBe(200);
      expect(upstream.mock.lastCall?.[0]).toBe(`http://backend/plan_day/${path}`);
    }
  });

  it("answers 404 for a path the backend does not have, without asking it", async () => {
    expect((await GET(request("prepare"), context("prepare"))).status).toBe(404);
    expect((await POST(request("hotspot", { method: "POST", body: "{}" }), context("hotspot"))).status).toBe(404);
    expect((await GET(request("../admin"), context("../admin"))).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });
});
