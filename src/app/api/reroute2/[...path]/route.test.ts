import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET, POST } from "@/app/api/reroute2/[...path]/route";

const context = (path: string) => ({ params: Promise.resolve({ path: path.split("/") }) });
const request = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) =>
  new NextRequest(`http://localhost/api/reroute2/${path}`, init);

describe("/api/reroute2", () => {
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

  it("asks the backend for scenarios, with the query and the login", async () => {
    upstream.mockResolvedValue(Response.json({ total: 1, scenarios: [] }));

    const response = await GET(request("scenarios?q=lfmm&activatable=true", { headers: { Authorization: "Bearer t" } }), context("scenarios"));

    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe("http://backend/reroute2/scenarios?q=lfmm&activatable=true");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer t" });
    expect(await response.json()).toEqual({ total: 1, scenarios: [] });
  });

  it("starts a simulation and the check of the affected flights", async () => {
    upstream.mockImplementation(async () => Response.json({ job_id: "j" }));
    const body = JSON.stringify({ plan: "base", activations: [{ scenario_id: "RN1", start: "12:00", end: "16:00" }] });

    await POST(request("compute", { method: "POST", body, headers: { "Content-Type": "application/json" } }), context("compute"));
    expect(upstream.mock.calls[0][0]).toBe("http://backend/reroute2/compute");
    expect(upstream.mock.calls[0][1]).toMatchObject({ method: "POST", body });

    expect((await POST(request("preview", { method: "POST", body: "{}" }), context("preview"))).status).toBe(200);
    expect((await POST(request("directive_shape", { method: "POST", body: "{}" }), context("directive_shape"))).status).toBe(200);
  });

  it("knows no other path", async () => {
    expect((await GET(request("compute"), context("compute"))).status).toBe(404);
    expect((await POST(request("scenarios", { method: "POST", body: "{}" }), context("scenarios"))).status).toBe(404);
    expect((await GET(request("jobs/1"), context("jobs/1"))).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });
});
