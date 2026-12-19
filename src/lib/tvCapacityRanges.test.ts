import { beforeEach, describe, expect, it, vi } from "vitest";

describe("tvCapacityRanges", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.resetModules();
    vi.doMock("@/components/useSimStore", () => ({
      useSimStore: { getState: () => ({ resourceDate: "2023-07-16", user: { token: "t" } }) },
    }));
  });

  it("loads and memoizes capacity ranges", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          " TV_A ": { min_capacity: 3, max_capacity: 61 },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const mod = await import("./tvCapacityRanges");
    const first = await mod.loadTvCapacityRanges();
    const second = await mod.loadTvCapacityRanges();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/map_data/2023-07-16/tv_capacity_ranges");
    expect(first).toBe(second);
    expect(first.TV_A).toBeTruthy();
    expect(mod.getCachedTvCapacityRanges()).toBeTruthy();
  });

  it("has no ranges for a date without the file, but reports other failures", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("{}", { status: 502 }));
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    const mod = await import("./tvCapacityRanges");
    await expect(mod.loadTvCapacityRanges()).rejects.toThrow("502");
    await expect(mod.loadTvCapacityRanges()).resolves.toEqual({});
    await expect(mod.getDerivedCapacityRangeForTvAsync("TV_A")).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("formats derived range from valid min/max", async () => {
    const mod = await import("./tvCapacityRanges");
    expect(mod.formatDerivedCapacityRange({ min_capacity: 10, max_capacity: 25 })).toBe("10 to 25");
  });

  it("returns null when min/max are missing or invalid", async () => {
    const mod = await import("./tvCapacityRanges");
    expect(mod.formatDerivedCapacityRange({ min_capacity: null, max_capacity: 25 })).toBeNull();
    expect(mod.formatDerivedCapacityRange({ min_capacity: 3, max_capacity: Number.NaN })).toBeNull();
    expect(mod.formatDerivedCapacityRange(null)).toBeNull();
  });

  it("swaps reversed min/max while formatting", async () => {
    const mod = await import("./tvCapacityRanges");
    expect(mod.formatDerivedCapacityRange({ min_capacity: 80, max_capacity: 20 })).toBe("20 to 80");
  });

  it("supports async and sync TV lookup helpers", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          EBBUEEC1: { min_capacity: 3, max_capacity: 61 },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const mod = await import("./tvCapacityRanges");
    expect(mod.getDerivedCapacityRangeForTv("EBBUEEC1")).toBeNull();

    const asyncValue = await mod.getDerivedCapacityRangeForTvAsync("EBBUEEC1");
    const syncValue = mod.getDerivedCapacityRangeForTv("EBBUEEC1");

    expect(asyncValue).toBe("3 to 61");
    expect(syncValue).toBe("3 to 61");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not repopulate cache when a cleared in-flight load resolves later", async () => {
    let resolveFetch: ((value: Response) => void) | null = null;
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const mod = await import("./tvCapacityRanges");
    const pending = mod.loadTvCapacityRanges();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());

    mod.clearTvCapacityRangesCache();
    resolveFetch?.(
      new Response(
        JSON.stringify({
          TV_A: { min_capacity: 3, max_capacity: 61 },
        }),
        { status: 200 },
      ),
    );

    const resolved = await pending;

    expect(resolved.TV_A).toBeTruthy();
    expect(mod.getCachedTvCapacityRanges()).toBeNull();
  });
});
