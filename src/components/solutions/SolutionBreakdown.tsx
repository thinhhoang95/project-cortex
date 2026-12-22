"use client";

import { Building2, Clock, PlaneTakeoff, Route, TowerControl } from "lucide-react";
import { useMemo, useState } from "react";

import { SortHead } from "@/components/dynamic-rad/ResultRoutes";
import { Change } from "@/components/dynamic-rad/SlotCharts";
import { MUTED, Segmented } from "@/components/dynamic-rad/ui";
import { formatCount, formatNm, formatSigned } from "@/lib/dynamicRad";
import type { SolutionSummary } from "@/lib/solutions";

type By = keyof SolutionSummary["breakdowns"];
type Row = Record<string, string | number | null>;
interface Column {
  key: string;
  label: string;
  show?: (value: number) => React.ReactNode;
}

const FLIGHT_COLUMNS: Column[] = [
  { key: "flights", label: "Flights touched" },
  { key: "new_routes", label: "New routes" },
  { key: "extra_nm", label: "Extra NM", show: (value) => formatSigned(value, formatNm) },
  { key: "delayed", label: "Delayed" },
  { key: "delay_min", label: "Delay, min" },
  { key: "max_delay_min", label: "Longest" },
];
const PER_FLIGHT: Column[] = [
  { key: "flights_in_day", label: "Flights of the day" },
  { key: "delay_per_flight_of_day", label: "Delay per flight of the day", show: (value) => value.toFixed(2) },
];
const ACC_COLUMNS: Column[] = [
  { key: "delay_min", label: "Delay it causes, min" },
  { key: "excess_before", label: "Excess before" },
  { key: "excess_after", label: "After" },
  { key: "excess_change", label: "Change", show: (value) => <Change value={value} /> },
];

/** Who carries the cost, and where the gain is: the same figures per aerodrome, city pair, hour, airline and ACC. */
export default function SolutionBreakdown({ summary }: { summary: SolutionSummary }) {
  const [by, setBy] = useState<By>("departure");
  const [sort, setSort] = useState<{ by: string; descending: boolean } | null>(null);
  const found = summary.breakdowns[by];
  const columns = by === "acc" ? ACC_COLUMNS : by === "departure" || by === "operator" ? [...FLIGHT_COLUMNS, ...PER_FLIGHT] : FLIGHT_COLUMNS;
  const rows = useMemo(() => {
    const all = ((found?.rows ?? []) as unknown as Row[]).map((row) =>
      by === "acc" ? { ...row, excess_change: row.excess_after === null || row.excess_before === null ? null : Number(row.excess_after) - Number(row.excess_before) } : row,
    );
    if (!sort) return by === "hour" ? all.sort((a, b) => String(a.name).localeCompare(String(b.name))) : all;
    return all.sort((a, b) => {
      const [x, y] = [a[sort.by as keyof typeof a], b[sort.by as keyof typeof b]] as (string | number | null)[];
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1; // what is not known goes last
      return (x < y ? -1 : x > y ? 1 : 0) * (sort.descending ? -1 : 1);
    });
  }, [by, found, sort]);
  return (
    <div className="space-y-3">
      <div className="w-[44rem] max-w-full">
        <Segmented
          label="Break down by"
          value={by}
          onChange={(next) => {
            setBy(next);
            setSort(null);
          }}
          options={[
            { value: "departure", label: "Departure", icon: PlaneTakeoff },
            { value: "od", label: "From and to", icon: Route },
            { value: "hour", label: "Off-block hour", icon: Clock },
            { value: "acc", label: "ACC", icon: TowerControl },
            { value: "operator", label: "Airline", icon: Building2 },
          ]}
        />
      </div>
      {!found ? (
        <p className={`rounded-xl border border-white/10 bg-slate-900/40 p-4 text-sm ${MUTED}`}>The airlines are not known: the callsigns of this traffic are anonymous, or were not read.</p>
      ) : !rows.length ? (
        <p className={`py-6 text-center text-sm ${MUTED}`}>Nothing changes here.</p>
      ) : (
        <>
          <p className={`text-xs ${MUTED}`}>
            {by === "acc"
              ? "Delay is given to the ACCs that a delayed flight crosses, by its time in each. Only ACCs with a delay or another excess are listed."
              : "Only flights with a new route or a delay are counted."}
            {found.total > found.rows.length && ` The ${found.rows.length} with the largest cost, of ${formatCount(found.total)}.`}
          </p>
          <div className="modal-scrollbar overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full min-w-[560px] text-right text-xs tabular-nums">
              <thead className="bg-slate-800">
                <tr>
                  {[{ key: "name", label: "Name" }, ...columns].map((column) => (
                    <SortHead
                      key={column.key}
                      left={column.key === "name"}
                      active={sort?.by === column.key}
                      descending={sort?.descending ?? true}
                      onSort={() => setSort({ by: column.key, descending: sort?.by === column.key ? !sort.descending : column.key !== "name" })}
                    >
                      {column.label}
                    </SortHead>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {rows.map((row) => (
                  <tr key={String(row.name)}>
                    <td className="px-2 py-1.5 text-left font-mono">{row.name === null ? "not known" : by === "hour" ? `${row.name}:00` : row.name}</td>
                    {columns.map((column) => {
                      const value = (row as Row)[column.key];
                      return (
                        <td key={column.key} className="px-2 py-1.5">
                          {value === null || value === undefined ? "–" : (column.show ?? formatCount)(Number(value))}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
