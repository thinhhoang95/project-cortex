"use client";

import { createContext, useContext } from "react";

import { FLIGHTS_ICON, Waiting } from "@/components/dynamic-rad/ui";
import { formatCount } from "@/lib/dynamicRad";
import type { Trajectory } from "@/lib/models";

// The flights behind a number of flights, drawn on the map. Every "N flights" of a rule or of a place is a button that
// puts them there and takes them away again; the page keeps what is shown.

/** Whose flights: those of one rule of a plan, or of all rules of one place. `label` is what the map legend calls them. */
export type FlightTarget = { plan: string; label: string } & ({ rule: string } | { componentId: string });

/** One group of flights on the map. */
export interface FlightMark {
  key: string;
  label: string;
  ids: string[];
}

const MEASURE = "measure|";

/** The flights of one change of the draft. While they are on the map, the old and new routes are drawn for them alone. */
export function withMeasureMark(marks: FlightMark[], rule: string, label: string, ids: string[]): FlightMark[] {
  return [...marks.filter((mark) => !mark.key.startsWith(MEASURE)), { key: `${MEASURE}${rule}`, label, ids }];
}

/** The old and new routes to draw: all of the draft, or those of the change that was brought out. */
export function routesOfMarks(routes: { before: Trajectory[]; after: Trajectory[] }, marks: FlightMark[]) {
  const mark = marks.find((item) => item.key.startsWith(MEASURE));
  if (!mark) return routes;
  const ids = new Set(mark.ids);
  const own = (tracks: Trajectory[]) => tracks.filter((track) => ids.has(track.flightId));
  return { before: own(routes.before), after: own(routes.after) };
}

export function flightKey(target: FlightTarget): string {
  return "rule" in target ? `${target.plan}|rule|${target.rule}` : `${target.plan}|place|${target.componentId}`;
}

type FlightMarks = {
  /** The keys of what is on the map. */
  shown: ReadonlySet<string>;
  /** The key whose flights are being asked for. */
  loading: string | null;
  toggle: (target: FlightTarget) => void;
};

export const FlightMarksContext = createContext<FlightMarks>({ shown: new Set(), loading: null, toggle: () => undefined });

type Props = {
  target: FlightTarget;
  count: number;
  /** Only the number, where there is no room for the word. */
  compact?: boolean;
  className?: string;
  /** After the click, e.g. to close the dialog that hides the map. */
  onToggled?: () => void;
};

/** "N flights" as a switch for these flights on the map. Without flights it is plain text. */
export function FlightsButton({ target, count, compact = false, className = "", onToggled }: Props) {
  const marks = useContext(FlightMarksContext);
  const key = flightKey(target);
  const on = marks.shown.has(key);
  const loading = marks.loading === key;
  const text = compact ? formatCount(count) : `${formatCount(count)} ${count === 1 ? "flight" : "flights"}`;
  if (!count) {
    return (
      <span className={`inline-flex items-center gap-1 whitespace-nowrap tabular-nums ${className}`}>
        <FLIGHTS_ICON aria-hidden="true" className="h-[1.1em] w-[1.1em] shrink-0 opacity-75" />
        {text}
      </span>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-busy={loading}
      disabled={loading}
      title={on ? `Hide the flights of ${target.label} on the map` : `Show the flights that ${target.label} makes longer on the map`}
      onClick={(event) => {
        event.stopPropagation();
        marks.toggle(target);
        onToggled?.();
      }}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-px tabular-nums transition-colors ${
        on
          ? "border-amber-300/70 bg-amber-400/25 text-amber-50 hover:bg-amber-400/35"
          : "border-white/20 bg-white/5 text-white/85 hover:border-white/40 hover:bg-white/15 hover:text-white"
      } ${className}`}
    >
      <FLIGHTS_ICON aria-hidden="true" className="h-[1.1em] w-[1.1em] shrink-0" />
      {loading ? <Waiting>{compact ? "…" : "finding…"}</Waiting> : text}
    </button>
  );
}
