import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const URL_ = "/api/map_data/waypoints";
const file = (text: string, etag: string) => new Response(text, { headers: { ETag: etag } });

describe("fetchMapData", () => {
  const fetchMock = vi.fn();
  let kept: Map<string, Response>;
  const caches = { delete: vi.fn(async () => true), open: vi.fn() };

  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    kept = new Map();
    caches.open.mockReset();
    caches.open.mockResolvedValue({
      match: async (url: string) => kept.get(url)?.clone(),
      put: async (url: string, response: Response) => void kept.set(url, response),
    });
    vi.stubGlobal("window", { caches });
    vi.stubGlobal("fetch", fetchMock);
    vi.doMock("@/components/useSimStore", () => ({ useSimStore: { getState: () => ({ user: { token: "t" }, logout: () => undefined }) } }));
  });

  afterEach(() => vi.unstubAllGlobals());

  const load = async () => (await (await import("./mapData")).fetchMapData(URL_)).text();
  const sent = (call: number) => fetchMock.mock.calls[call][1].headers;

  it("asks with the tag of the kept file, and takes the kept file when it is still the same", async () => {
    fetchMock.mockResolvedValueOnce(file("a", '"1"'));
    fetchMock.mockResolvedValue(new Response(null, { status: 304 }));
    expect(await load()).toBe("a");
    expect(sent(0)).toEqual({ Authorization: "Bearer t" });
    expect(await load()).toBe("a");
    expect(await load()).toBe("a");
    expect(sent(2)).toEqual({ Authorization: "Bearer t", "If-None-Match": '"1"' });
    expect(caches.delete).toHaveBeenCalledWith("project-cortex-v1");
  });

  it("takes a newer file and keeps that one", async () => {
    fetchMock.mockResolvedValueOnce(file("a", '"1"')).mockResolvedValueOnce(file("b", '"2"'));
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 304 }));
    expect([await load(), await load(), await load()]).toEqual(["a", "b", "b"]);
    expect(sent(2)["If-None-Match"]).toBe('"2"');
  });

  it("does not give out a kept file when the server refuses", async () => {
    fetchMock.mockResolvedValueOnce(file("a", '"1"')).mockResolvedValue(new Response("{}", { status: 401 }));
    await load();
    await expect(load()).rejects.toMatchObject({ status: 401 });
  });

  it("works without a cache, and without room in it", async () => {
    caches.open.mockRejectedValueOnce(new Error("SecurityError"));
    fetchMock.mockImplementation(async () => file("a", '"1"'));
    expect(await load()).toBe("a");
    vi.resetModules();
    caches.open.mockResolvedValue({ match: async () => undefined, put: async () => Promise.reject(new Error("QuotaExceededError")) });
    expect(await load()).toBe("a");
  });
});
