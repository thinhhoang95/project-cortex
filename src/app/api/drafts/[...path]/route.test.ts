import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET, POST } from "@/app/api/drafts/[...path]/route";

const context = (path: string) => ({ params: Promise.resolve({ path: path.split("/") }) });
const request = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) =>
  new NextRequest(`http://localhost/api/drafts/${path}`, init);

describe("/api/drafts", () => {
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

  it("asks the backend for the drafts of the day, with the login", async () => {
    upstream.mockResolvedValue(Response.json({ drafts: [] }));

    const response = await GET(request("list", { headers: { Authorization: "Bearer t" } }), context("list"));

    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe("http://backend/drafts/list");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer t" });
    expect(await response.json()).toEqual({ drafts: [] });
  });

  it("renames and removes a draft", async () => {
    upstream.mockImplementation(async () => Response.json({ plan: "a" }));
    const body = JSON.stringify({ plan: "a", name: "Marseille closed" });

    await POST(request("rename", { method: "POST", body, headers: { "Content-Type": "application/json" } }), context("rename"));
    expect(upstream.mock.calls[0][0]).toBe("http://backend/drafts/rename");
    expect(upstream.mock.calls[0][1]).toMatchObject({ method: "POST", body });

    await POST(request("delete", { method: "POST", body: JSON.stringify({ plan: "a" }) }), context("delete"));
    expect(upstream.mock.calls[1][0]).toBe("http://backend/drafts/delete");
  });

  it("knows no other path", async () => {
    expect((await GET(request("delete"), context("delete"))).status).toBe(404);
    expect((await POST(request("list", { method: "POST", body: "{}" }), context("list"))).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });
});
