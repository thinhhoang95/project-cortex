"use client";

import { useMemo, useState } from "react";

import { BUTTON, MUTED } from "@/components/dynamic-rad/ui";
import { formatCount, formatSigned, type Metric, type Slot, type SlotCounts } from "@/lib/dynamicRad";

// Nine small charts over the day, one per count. The counts have different meanings, so each has its own scale and
// nothing is added up over them.

const WIDTH = 120;
const HEIGHT = 40;
const BEFORE = "#94a3b8";
const AFTER = "#338ced";

type Props = {
  metrics: Metric[];
  slots: Slot[];
  base: SlotCounts;
  edited?: SlotCounts;
  /** Samples per slot in which the sector was open; a slot with none is left blank. */
  open: number[];
  columns?: string;
};

function stepPath(values: number[], open: number[], top: number): string {
  const step = WIDTH / values.length;
  let path = "";
  let drawing = false;
  values.forEach((value, i) => {
    if (!open[i]) {
      drawing = false;
      return;
    }
    const y = (HEIGHT - (value / top) * (HEIGHT - 2) - 1).toFixed(1);
    path += `${drawing ? "L" : "M"}${(i * step).toFixed(1)} ${y}L${((i + 1) * step).toFixed(1)} ${y}`;
    drawing = true;
  });
  return path;
}

export default function SlotCharts({ metrics, slots, base, edited, open, columns = "grid-cols-3" }: Props) {
  const [slot, setSlot] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const series = useMemo(
    () =>
      metrics.map((metric, m) => {
        const before = slots.map((_, i) => base[i]?.[m] ?? 0);
        const after = edited ? slots.map((_, i) => edited[i]?.[m] ?? 0) : null;
        const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
        return { metric, before, after, top: Math.max(1, ...before, ...(after ?? [])), was: sum(before), is: after && sum(after) };
      }),
    [base, edited, metrics, slots],
  );
  return (
    <div className="space-y-2">
      <div className={`flex items-center gap-4 text-[11px] ${MUTED}`}>
        {edited && (
          <>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-0.5 w-4" style={{ backgroundColor: BEFORE }} /> Before
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-0.5 w-4" style={{ backgroundColor: AFTER }} /> After
            </span>
          </>
        )}
        <span className="tabular-nums" aria-live="off">
          {slot === null ? "Whole day" : slots[slot].label}
          {slot !== null && !open[slot] && ", closed"}
        </span>
        <button type="button" className={`${BUTTON} ml-auto !px-2 !py-0.5`} onClick={() => setTable(!table)}>
          {table ? "Show charts" : "Show table"}
        </button>
      </div>
      {table ? (
        <SlotTable series={series} slots={slots} open={open} />
      ) : (
        <div className={`grid gap-2 ${columns}`} onMouseLeave={() => setSlot(null)}>
          {series.map(({ metric, before, after, top, was, is }) => {
            const a = slot === null ? was : before[slot];
            const b = slot === null ? is : after && after[slot];
            return (
              <figure key={metric.key} className="rounded-lg border border-white/10 bg-slate-900/40 p-2" title={metric.counts}>
                <figcaption className="truncate text-[11px] text-white/70">{metric.short}</figcaption>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-sm font-semibold tabular-nums">{formatCount(b ?? a)}</span>
                  {b !== null && (
                    <span className={`text-[11px] tabular-nums ${b === a ? MUTED : "text-white/90"}`}>
                      {b === a ? "no change" : formatSigned(b - a)}
                    </span>
                  )}
                </div>
                <svg
                  viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                  preserveAspectRatio="none"
                  className="mt-1 block h-10 w-full"
                  role="img"
                  aria-label={`${metric.label}: ${formatCount(was)} over the day${is === null ? "" : `, ${formatCount(is)} after the edits`}`}
                  onMouseMove={(event) => {
                    const box = event.currentTarget.getBoundingClientRect();
                    const at = Math.floor(((event.clientX - box.left) / box.width) * slots.length);
                    setSlot(Math.min(slots.length - 1, Math.max(0, at)));
                  }}
                >
                  <line x1={0} x2={WIDTH} y1={HEIGHT - 0.5} y2={HEIGHT - 0.5} stroke="rgba(255,255,255,0.2)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                  {slot !== null && (
                    <rect x={(slot * WIDTH) / slots.length} width={WIDTH / slots.length} y={0} height={HEIGHT} fill="rgba(255,255,255,0.18)" />
                  )}
                  <path d={stepPath(before, open, top)} fill="none" stroke={after ? BEFORE : AFTER} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                  {after && (
                    <path d={stepPath(after, open, top)} fill="none" stroke={AFTER} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                  )}
                </svg>
              </figure>
            );
          })}
        </div>
      )}
    </div>
  );
}

type Series = { metric: Metric; before: number[]; after: number[] | null };

function SlotTable({ series, slots, open }: { series: Series[]; slots: Slot[]; open: number[] }) {
  return (
    <div className="modal-scrollbar max-h-72 overflow-auto rounded-lg border border-white/10">
      <table className="w-full text-right text-[11px] tabular-nums">
        <thead className="sticky top-0 bg-slate-800">
          <tr>
            <th className="px-2 py-1 text-left font-medium">Time</th>
            {series.map(({ metric }) => (
              <th key={metric.key} title={metric.counts} className="px-2 py-1 font-medium">
                {metric.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {slots.map((slot, i) => (
            <tr key={slot.index} className="border-t border-white/5">
              <th className="whitespace-nowrap px-2 py-0.5 text-left font-normal text-white/70">{slot.label}</th>
              {series.map(({ metric, before, after }) => (
                <td key={metric.key} className="whitespace-nowrap px-2 py-0.5">
                  {!open[i] ? (
                    <span className="text-white/40">closed</span>
                  ) : after && after[i] !== before[i] ? (
                    `${before[i]} → ${after[i]}`
                  ) : (
                    before[i]
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
