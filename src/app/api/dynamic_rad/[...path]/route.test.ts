import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET, POST } from "@/app/api/dynamic_rad/[...path]/route";

const context = (path: string) => ({ params: Promise.resolve({ path: path.split("/") }) });
const request = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) =>
  new NextRequest(`http://localhost/api/dynamic_rad/${path}`, init);

describe("/api/dynamic_rad", () => {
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

  it("passes the query and the login on, and the answer back as it is", async () => {
    const block = new Uint8Array([0x52, 0x54, 0x52, 0x4a, 0, 255]);
    upstream.mockResolvedValue(new Response(block, { headers: { "Content-Type": "application/octet-stream" } }));

    const response = await GET(request("trajectories?plan=a%20b", { headers: { Authorization: "Bearer t" } }), context("trajectories"));

    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe("http://backend/dynamic_rad/trajectories?plan=a%20b");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer t" });
    expect(response.headers.get("content-type")).toBe("application/octet-stream");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(block);
  });

  it("sends the edits of a preview and keeps the status of an error", async () => {
    upstream.mockResolvedValue(Response.json({ detail: "there is no active edit" }, { status: 400 }));

    const body = JSON.stringify({ plan: "p", edits: [] });
    const response = await POST(request("preview", { method: "POST", body }), context("preview"));

    expect(upstream.mock.calls[0][1]).toMatchObject({ method: "POST", body });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ detail: "there is no active edit" });
  });

  it("reaches only the endpoints of the RAD service", async () => {
    for (const path of ["../users", "jobs/../../token", "jobs/XYZ", "preview", "nothing"]) {
      expect((await GET(request("x"), context(path))).status).toBe(404);
    }
    expect((await POST(request("x", { method: "POST", body: "{}" }), context("status"))).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
    upstream.mockImplementation(async () => Response.json({}));
    expect((await GET(request("jobs/0af3"), context("jobs/0af3"))).status).toBe(200);
    expect((await POST(request("jobs/0af3/cancel", { method: "POST", body: "{}" }), context("jobs/0af3/cancel"))).status).toBe(200);
  });

  it("says so when the login has ended or the backend is down", async () => {
    upstream.mockResolvedValueOnce(Response.json({ detail: "expired" }, { status: 401 }));
    expect((await GET(request("status"), context("status"))).status).toBe(401);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    upstream.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const down = await GET(request("status"), context("status"));
    expect(down.status).toBe(502);
    await expect(down.json()).resolves.toEqual({ error: "The RAD service cannot be reached" });
  });
});
