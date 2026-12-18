"use client";

import { Search } from "lucide-react";
import type { ReactNode } from "react";

import type { RadJob } from "@/lib/dynamicRad";

// Small pieces that the panels and dialogs of the Dynamic RAD page share.

export const PANEL = "rounded-2xl border border-white/20 bg-white/20 backdrop-blur-md text-white shadow-xl";
export const BUTTON =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40";
export const PRIMARY =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40";
export const FIELD =
  "w-full rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-sm text-white placeholder:text-white/50 focus:border-white/50 focus:outline-none";
export const MUTED = "text-white/60";

export function SearchBox({
  value,
  onChange,
  placeholder,
  label = placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label?: string;
}) {
  return (
    <div className="relative">
      <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className={`${FIELD} pl-8`}
      />
    </div>
  );
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  label,
  className = "",
}: {
  value: T;
  onChange: (value: NoInfer<T>) => void;
  options: { value: NoInfer<T>; label: string }[];
  label: string;
  className?: string;
}) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value as T)}
      aria-label={label}
      className={`min-w-0 rounded-lg border border-white/20 bg-slate-800 px-2 py-1.5 text-xs text-white focus:border-white/50 focus:outline-none ${className}`}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (value: NoInfer<T>) => void;
  options: { value: NoInfer<T>; label: ReactNode; title?: string }[];
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg border border-white/20 bg-white/5 p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          title={option.title}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={`flex-1 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
            option.value === value ? "bg-white/25 text-white" : "text-white/65 hover:text-white"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={label}
      onClick={onChange}
      className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors ${
        on ? "border-blue-400 bg-blue-600" : "border-white/30 bg-white/10"
      }`}
    >
      <span
        className={`absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition-all ${on ? "left-[18px]" : "left-0.5 opacity-70"}`}
      />
    </button>
  );
}

export function Problem({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-red-400/40 bg-red-500/15 px-3 py-2 text-xs text-red-100">
      {children}
      {onRetry && (
        <button type="button" onClick={onRetry} className="ml-2 underline underline-offset-2 hover:text-white">
          Try again
        </button>
      )}
    </div>
  );
}

export function Notes({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <ul className="space-y-1.5 rounded-lg border border-amber-300/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-50">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

/** Where a job stands: its stages, and a bar for the one that is running when it can be counted. */
export function JobProgress({ job }: { job: RadJob }) {
  const counted = job.done !== null && job.total !== null && job.total > 0;
  return (
    <div className="space-y-3" aria-live="polite">
      <ol className="space-y-1.5">
        {job.stages.map((stage) => {
          const running = stage.status === "running";
          return (
            <li key={stage.key} className="flex items-center gap-2 text-sm">
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 shrink-0 rounded-full border ${
                  stage.status === "done"
                    ? "border-emerald-400 bg-emerald-400"
                    : running
                      ? "animate-pulse border-blue-400 bg-blue-400"
                      : stage.status === "failed"
                        ? "border-red-400 bg-red-400"
                        : "border-white/40"
                }`}
              />
              <span className={running ? "text-white" : MUTED}>{stage.label}</span>
              <span className="sr-only">{stage.status}</span>
              {running && job.message && (
                <span className={`ml-auto text-xs tabular-nums ${MUTED}`}>
                  {job.message}
                  {counted && `, ${job.done} of ${job.total}`}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {job.status === "running" && (
        <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
          <div
            className={`h-full rounded-full bg-blue-500 transition-all duration-500 ${counted ? "" : "w-1/4 animate-pulse"}`}
            style={counted ? { width: `${Math.max(1, (100 * (job.done ?? 0)) / (job.total ?? 1))}%` } : undefined}
          />
        </div>
      )}
    </div>
  );
}
