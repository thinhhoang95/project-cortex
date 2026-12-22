"use client";

import { useSimStore } from "@/components/useSimStore";
import { clearResourceCaches } from "@/lib/resourceCache";
import { fetchResourceStateHistory, selectResourceTraffic } from "@/lib/resourceContextClient";
import { buildResourceStateSyncPayload } from "@/lib/resourceStates";
import { takeServerTraffic } from "@/lib/serverTraffic";
import { clearTvApiCache } from "@/lib/tvApiCache";

/**
 * Makes the backend work on another traffic (`plan` null: the filed traffic) and brings the page in line with it.
 * Everything the page holds of the old traffic goes: flights, regulations, results. The regulations applied on
 * the server go too; `restart` does only that when the traffic stays the same. Loading a day takes up to a minute.
 */
export async function switchServerTraffic(plan: string | null, restart = false): Promise<void> {
  const context = await selectResourceTraffic(plan, restart);
  clearResourceCaches();
  clearTvApiCache();
  const sim = useSimStore.getState();
  sim.setResourceDate(context.selected_date ?? sim.resourceDate);
  takeServerTraffic(context);
  const history = await fetchResourceStateHistory().catch(() => null);
  useSimStore.getState().syncResourceState(buildResourceStateSyncPayload(context, history));
}
