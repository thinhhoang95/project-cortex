"use client";

import { authFetch } from "@/lib/auth";
import type { ResourceContextResponse } from "@/lib/resourceDates";
import type {
  ResourceStateHistoryCommitRequest,
  ResourceStateHistoryResponse,
} from "@/lib/resourceStates";

async function parseJsonResponse(response: Response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const record = payload as Record<string, unknown>;
    const message =
      record?.detail ||
      record?.error ||
      record?.message ||
      `Request failed (${response.status})`;
    throw new Error(String(message));
  }
  return payload;
}

export async function fetchResourceContext(): Promise<ResourceContextResponse> {
  const response = await authFetch("/api/resource_context");
  return parseJsonResponse(response) as Promise<ResourceContextResponse>;
}

export async function selectResourceDate(date: string): Promise<ResourceContextResponse> {
  const response = await authFetch("/api/resource_context/select", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ date }),
  });
  return parseJsonResponse(response) as Promise<ResourceContextResponse>;
}

/** `plan` null: the filed traffic. The regulations applied on the server go. For the traffic it has already nothing happens, unless `restart`. */
export async function selectResourceTraffic(plan: string | null, restart = false): Promise<ResourceContextResponse> {
  const response = await authFetch("/api/resource_context/traffic", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ plan, restart }),
  });
  return parseJsonResponse(response) as Promise<ResourceContextResponse>;
}

export async function fetchResourceStateHistory(): Promise<ResourceStateHistoryResponse> {
  const response = await authFetch("/api/resource_state_history");
  return parseJsonResponse(response) as Promise<ResourceStateHistoryResponse>;
}

export async function commitResourceStateHistory(
  payload: ResourceStateHistoryCommitRequest,
): Promise<unknown> {
  const response = await authFetch("/api/resource_state_history_commit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(response);
}

export async function fetchResourceStateBundle(): Promise<{
  context: ResourceContextResponse;
  history: ResourceStateHistoryResponse;
}> {
  const [context, history] = await Promise.all([fetchResourceContext(), fetchResourceStateHistory()]);
  return { context, history };
}
