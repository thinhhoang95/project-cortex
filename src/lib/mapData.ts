import { authFetch } from "@/lib/auth";

// The browser's own cache does not take files as large as a day of flights, so they are kept in the Cache Storage.
const CACHE = "cortex-map-data-v1";
// Of earlier versions: some 230 MB a day, and nothing noticed a newer file.
const OLD_CACHE = "project-cortex-v1";

export class MapDataError extends Error {
  constructor(
    url: string,
    readonly status: number,
  ) {
    super(`Failed to load ${url} (${status})`);
    this.name = "MapDataError";
  }
}

let opened: Promise<Cache | null> | null = null;

/** Null where there is no Cache Storage: on the server, in private windows of some browsers, and over plain http. */
function openCache(): Promise<Cache | null> {
  opened ??= (async () => {
    if (typeof window === "undefined" || !("caches" in window)) return null;
    try {
      await window.caches.delete(OLD_CACHE);
      return await window.caches.open(CACHE);
    } catch {
      return null;
    }
  })();
  return opened;
}

/** Forgets the kept files whose address starts with `prefix`, except those in `keep`: e.g. the routes of plans that are gone. */
export async function dropMapData(prefix: string, keep: string[]): Promise<void> {
  const cache = await openCache();
  if (!cache || typeof cache.keys !== "function") return;
  const wanted = new Set(keep);
  try {
    for (const request of await cache.keys()) {
      const url = new URL(request.url);
      const address = url.pathname + url.search;
      if (address.startsWith(prefix) && !wanted.has(address)) await cache.delete(request);
    }
  } catch {
    // the files only take room
  }
}

/**
 * A large file of the backend that seldom changes: those of `/map_data`, and the planned routes of `/dynamic_rad`. It is
 * kept, but the server is asked each time whether it is still the same.
 */
export async function fetchMapData(url: string, signal?: AbortSignal): Promise<Response> {
  const cache = await openCache();
  const kept = (await cache?.match(url).catch(() => undefined)) ?? null;
  const etag = kept?.headers.get("etag");
  const response = await authFetch(url, { cache: "no-store", headers: etag ? { "If-None-Match": etag } : undefined, signal });
  if (kept && response.status === 304) return kept;
  if (!response.ok) throw new MapDataError(url, response.status);
  if (cache && response.headers.get("etag")) {
    // not awaited: the page does not wait for the copy, and does without it when there is no room
    cache.put(url, response.clone()).catch(() => undefined);
  }
  return response;
}
