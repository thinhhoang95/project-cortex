'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import Select from '@/components/Select';
import ShimmeringText from '@/components/ShimmeringText';
import {
  groupFlightRows,
  type AgentFlightRow,
  type FlightGroupMode,
  type FlightSortMode,
} from '@/lib/agentFlightRows';
import type { Trajectory } from '@/lib/models';

/** A whole-network plan can delay thousands of flights; this many rows are drawn at first. */
const ROW_LIMIT = 500;

interface AgentPlanFlightsPaneProps {
  rows: AgentFlightRow[];
  /** Flights of the loaded traffic sample: their rows can be clicked to find them on the main map. */
  flightsById: Map<string, Trajectory>;
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  loading: boolean;
  error: string | null;
  description: string;
}

/** Delayed flights of a whole plan, with sorting and grouping. */
export default function AgentPlanFlightsPane({
  rows,
  flightsById,
  open,
  onOpenChange,
  loading,
  error,
  description,
}: AgentPlanFlightsPaneProps) {
  const [sortMode, setSortMode] = useState<FlightSortMode>('delay');
  const [groupMode, setGroupMode] = useState<FlightGroupMode>('none');
  const [showAll, setShowAll] = useState(false);
  const groups = useMemo(
    () => groupFlightRows(rows, groupMode, sortMode),
    [rows, groupMode, sortMode],
  );

  // Groups with the rows that fit in the limit.
  const shownGroups = useMemo(() => {
    if (showAll) return groups.map((group) => ({ group, shown: group.rows }));
    let left = ROW_LIMIT;
    return groups.flatMap((group) => {
      if (left <= 0) return [];
      const shown = group.rows.slice(0, left);
      left -= shown.length;
      return [{ group, shown }];
    });
  }, [groups, showAll]);

  const selectFlight = (flight: Trajectory) => {
    window.dispatchEvent(new CustomEvent('flight-search-select', { detail: { flight } }));
  };

  return (
    <aside className="agent-result-summary__flights-pane relative flex min-w-0 flex-col overflow-hidden border-l border-white/5">
      {!open ? (
        <button
          type="button"
          onClick={() => onOpenChange?.(true)}
          className="group flex h-full w-full flex-col items-center gap-3 bg-white/[0.02] py-4 text-white/55 transition hover:bg-white/[0.06] hover:text-white/90"
          aria-label={`Show flight assignments (${rows.length} flights)`}
          title="Show flight assignments"
        >
          <ChevronRight className="h-5 w-5 shrink-0 transition-transform group-hover:translate-x-0.5" strokeWidth={1.8} />
          <span className="rounded-full bg-white/10 px-1.5 py-1 text-[10px] font-semibold text-white/75">
            {rows.length}
          </span>
          <span className="mt-4 rotate-90 whitespace-nowrap text-xs font-medium text-white/65">
            Flights
          </span>
        </button>
      ) : (
        <>
          <div className="border-b border-white/10 px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-white/85">Flights (Whole Plan)</h3>
                <p className="text-xs text-white/55">{description}</p>
              </div>
              <div className="flex shrink-0 items-start gap-2">
                <span className="whitespace-nowrap text-[11px] uppercase tracking-wide text-white/45">
                  {rows.length.toLocaleString('en-US')} flights
                </span>
                <button
                  type="button"
                  onClick={() => onOpenChange?.(false)}
                  className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-white/55 transition hover:border-white/20 hover:bg-white/10 hover:text-white"
                  aria-label="Collapse flight assignments"
                  title="Collapse flight assignments"
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={2} />
                </button>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Select
                size="sm"
                value={sortMode}
                aria-label="Sort flights"
                onChange={(e) => setSortMode(e.currentTarget.value as FlightSortMode)}
              >
                <option value="delay">Sort: delay</option>
                <option value="callsign">Sort: callsign</option>
                <option value="origin">Sort: origin</option>
                <option value="destination">Sort: destination</option>
              </Select>
              <Select
                size="sm"
                value={groupMode}
                aria-label="Group flights"
                onChange={(e) => setGroupMode(e.currentTarget.value as FlightGroupMode)}
              >
                <option value="none">No grouping</option>
                <option value="origin">Group: origin</option>
                <option value="destination">Group: destination</option>
                <option value="delay_class">Group: delay class</option>
              </Select>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto no-scrollbar px-4 py-4">
            {loading && rows.length === 0 ? (
              <div className="flex h-full justify-center">
                <ShimmeringText text="Loading flights…" className="text-sm text-white/60 font-normal" />
              </div>
            ) : error && rows.length === 0 ? (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                {error}
              </div>
            ) : rows.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-5 text-sm text-white/60">
                This plan delays no flight.
              </div>
            ) : (
              <div className="space-y-4">
                {shownGroups.map(({ group, shown }) => (
                  <div
                    key={group.key}
                    className="overflow-hidden rounded-2xl border border-white/10 bg-white/5"
                  >
                    {groupMode !== 'none' && (
                      <div className="flex items-center justify-between gap-3 bg-white/[0.08] px-3 py-2 text-xs">
                        <span className="font-semibold text-white/85">{group.label}</span>
                        <span className="text-white/50">
                          {group.rows.length} flight{group.rows.length === 1 ? '' : 's'} ·{' '}
                          {Math.round(group.totalDelayMinutes).toLocaleString('en-US')} min
                        </span>
                      </div>
                    )}
                    <table className="w-full table-fixed text-xs text-white/80">
                      <thead>
                        <tr className="bg-white/10 text-[11px] uppercase tracking-wide text-white/55">
                          <th className="w-28 px-3 py-2 text-left">Callsign</th>
                          <th className="w-16 px-3 py-2 text-left">Origin</th>
                          <th className="w-16 px-3 py-2 text-left">Dest</th>
                          <th className="px-3 py-2 text-right">Delay (min)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shown.map((row, index) => {
                          const flight = flightsById.get(row.flightId);
                          return (
                          <tr
                            key={row.flightId}
                            onClick={flight ? () => selectFlight(flight) : undefined}
                            className={`border-t border-white/10 text-sm ${
                              flight ? 'cursor-pointer transition hover:bg-white/15' : ''
                            } ${index % 2 === 0 ? 'bg-white/5' : 'bg-white/10'}`}
                          >
                            <td className="truncate px-3 py-2 font-mono text-white" title={row.callsign}>
                              {row.callsign}
                            </td>
                            <td className="px-3 py-2">{row.origin}</td>
                            <td className="px-3 py-2">{row.destination}</td>
                            <td className="px-3 py-2 text-right font-mono">{Math.round(row.delayMinutes)}</td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ))}
                {!showAll && rows.length > ROW_LIMIT && (
                  <button
                    type="button"
                    onClick={() => setShowAll(true)}
                    className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/70 transition hover:bg-white/10 hover:text-white"
                  >
                    First {ROW_LIMIT} shown. Show all {rows.length.toLocaleString('en-US')}
                  </button>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
