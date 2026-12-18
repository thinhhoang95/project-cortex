"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { dynamicRadApi, DynamicRadError, type RadJob } from "@/lib/dynamicRad";

const POLL_MS = 1000;

export function isActive(job: RadJob | null | undefined): boolean {
  return job?.status === "queued" || job?.status === "running";
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * One job of the backend, followed until it ends. `onEnd` is called once for a job that was seen active and then ended
 * (or that had already ended when it was started). A poll that fails is tried again; only a job the backend no longer
 * knows, e.g. after a restart, counts as failed.
 */
export function useRadJob<T>(onEnd?: (job: RadJob<T>) => void) {
  const [job, setJob] = useState<RadJob<T> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const callback = useRef(onEnd);
  callback.current = onEnd;
  const ended = useRef<string | null>(null);

  const take = useCallback((next: RadJob<T>) => {
    setJob(next);
    if (!isActive(next) && ended.current !== next.job_id) {
      ended.current = next.job_id;
      callback.current?.(next);
    }
  }, []);

  const start = useCallback(
    async (request: () => Promise<RadJob<T>>) => {
      setError(null);
      setJob(null);
      ended.current = null;
      try {
        take(await request());
      } catch (reason) {
        setError(errorText(reason));
      }
    },
    [take],
  );

  const reset = useCallback(() => {
    setJob(null);
    setError(null);
  }, []);

  const id = job?.job_id ?? null;
  const active = isActive(job);
  useEffect(() => {
    if (!id || !active) return;
    let stopped = false;
    let timer = 0;
    const poll = async () => {
      try {
        const next = await dynamicRadApi.job<T>(id);
        if (stopped) return;
        take(next);
        if (!isActive(next)) return;
      } catch (reason) {
        if (stopped) return;
        if (reason instanceof DynamicRadError && reason.status === 404) {
          setJob(null);
          setError("The server no longer knows this job. It was probably restarted.");
          return;
        }
      }
      timer = window.setTimeout(poll, POLL_MS);
    };
    timer = window.setTimeout(poll, POLL_MS);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [active, id, take]);

  const cancel = useCallback(async () => {
    if (!id) return;
    try {
      take(await dynamicRadApi.cancel(id) as RadJob<T>);
    } catch (reason) {
      setError(errorText(reason));
    }
  }, [id, take]);

  return { job, error, active, start, adopt: take, cancel, reset };
}
