import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET, POST } from "@/app/api/solutions/[...path]/route";

const context = (path: string) => ({ params: Promise.resolve({ path: path.split("/") }) });
const request = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) => new NextRequest(`http://localhost/api/solutions/${path}`, init);

describe("/api/solutions", () => {
  const originalFetch = global.fetch;
  const upstream = vi.fn<typeof fetch>();

  beforeEach(() => {
    process.env.BACKEND_URL = "http://backend";
    upstream.mockReset();
    upstream.mockImplementation(async () => Response.json({ ok: true }));
    global.fetch = upstream;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.BACKEND_URL;
  });

  it("passes the read and write paths on, with the query, the body and the login", async () => {
    await GET(request("result?solution=s1", { headers: { Authorization: "Bearer t" } }), context("result"));
    expect(upstream.mock.calls[0][0]).toBe("http://backend/solutions/result?solution=s1");
    expect(upstream.mock.calls[0][1]?.headers).toMatchObject({ Authorization: "Bearer t" });
    expect((await GET(request("regulations?solution=s1"), context("regulations"))).status).toBe(200);
    const body = JSON.stringify({ plan: "p", regulation: null, label: "" });
    await POST(request("build", { method: "POST", body, headers: { "Content-Type": "application/json" } }), context("build"));
    expect(upstream.mock.calls[2]).toMatchObject(["http://backend/solutions/build", { method: "POST", body }]);
  });

  it("knows no other path", async () => {
    expect((await GET(request("build"), context("build"))).status).toBe(404);
    expect((await POST(request("list", { method: "POST", body: "{}" }), context("list"))).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });
});
