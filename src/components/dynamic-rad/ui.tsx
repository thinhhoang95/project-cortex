"use client";

import {
  CircleAlert,
  CircleDot,
  CornerUpRight,
  Gauge,
  Hexagon,
  MoveVertical,
  Plane,
  Radar,
  RefreshCw,
  Ruler,
  ScrollText,
  Search,
  Target,
  TowerControl,
  TriangleAlert,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import AppSelect from "@/components/Select";
import ShimmeringText from "@/components/ShimmeringText";
import type { KindGroup, RadJob } from "@/lib/dynamicRad";

// Small pieces that the panels and dialogs of the Dynamic RAD page share.

export const PANEL = "rounded-2xl border border-white/20 bg-white/20 backdrop-blur-md text-white shadow-xl";
export const BUTTON =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40";
export const PRIMARY =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40";
export const FIELD =
  "w-full rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-sm text-white placeholder:text-white/50 focus:border-white/50 focus:outline-none";
export const MUTED = "text-white/60";

/** One icon per quantity and per kind of place, the same one everywhere on the page. */
export const NM_ICON = Ruler;
export const FLIGHTS_ICON = Plane;
export const RULES_ICON = ScrollText;
export const GROUP_ICONS: Record<KindGroup, LucideIcon> = { area: Hexagon, route: Waypoints, aerodrome: TowerControl };
/** One icon per complexity count, by its key. The three conflict counts share one, as the two nearness counts do. */
const METRIC_ICONS: Record<string, LucideIcon> = {
  td: Plane,
  hc: CornerUpRight,
  sc_groundspeed_proxy: Gauge,
  ac_segment: MoveVertical,
  md5_raw: Target,
  md10_raw: CircleDot,
};

export function metricIcon(key: string): LucideIcon {
  return METRIC_ICONS[key] ?? Radar;
}

/** Text for something that takes time: a band of shade runs through it while the page waits. */
export function Waiting({ children, className = "" }: { children: string; className?: string }) {
  return <ShimmeringText text={children} className={`![font-weight:inherit] ${className}`} />;
}

/** A small icon and the text it belongs to, kept on one line. */
export function IconText({ icon: Icon, children, className = "", title }: { icon: LucideIcon; children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap ${className}`}>
      <Icon aria-hidden="true" className="h-[1.1em] w-[1.1em] shrink-0 opacity-75" />
      <span>{children}</span>
    </span>
  );
}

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
    <AppSelect size="sm" value={value} onChange={(event) => onChange(event.target.value as T)} aria-label={label} className={className}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </AppSelect>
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
  options: { value: NoInfer<T>; label: ReactNode; icon?: LucideIcon; title?: string }[];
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
          className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
            option.value === value ? "bg-white/25 text-white" : "text-white/65 hover:text-white"
          }`}
        >
          {option.icon && <option.icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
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
      <div className="flex items-start gap-2">
        <CircleAlert aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
        <div className="min-w-0">
          {children}
          {onRetry && (
            <button type="button" onClick={onRetry} className="ml-2 inline-flex items-center gap-1 underline underline-offset-2 hover:text-white">
              <RefreshCw aria-hidden="true" className="h-3 w-3" />
              Try again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function Notes({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <ul className="space-y-1.5 rounded-lg border border-amber-300/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-50">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2">
          <TriangleAlert aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0">{item}</span>
        </li>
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
              {running ? <Waiting>{stage.label}</Waiting> : <span className={MUTED}>{stage.label}</span>}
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
