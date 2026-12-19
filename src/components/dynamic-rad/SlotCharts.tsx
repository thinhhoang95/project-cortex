"use client";

import { ArrowDown, ArrowUp, ChartColumn, Clock, Minus, MousePointer2, Table2 } from "lucide-react";
import { useMemo, useState, type PointerEvent } from "react";

import { BUTTON, IconText, MUTED, metricIcon } from "@/components/dynamic-rad/ui";
import { useSimStore } from "@/components/useSimStore";
import { formatCount, formatSigned, slotAt, type Metric, type Slot, type SlotCounts } from "@/lib/dynamicRad";

// Nine small charts over the day, one per count. The counts have different meanings, so each has its own scale and
// nothing is added up over them. A red line marks the time of the clock that also moves the aircraft on the map, and
// cards above the charts give the counts of that half hour.

const WIDTH = 120;
const HEIGHT = 40;
const STRIP = 12;
const BEFORE = "#94a3b8";
const AFTER = "#338ced";
/** Red is the clock and nothing else. More is orange and less is blue, here and in the tables of the results. */
export const CLOCK = "#ef4444";
export const MORE = "#e76624";
export const LESS = "#338ced";

type Props = {
  metrics: Metric[];
  slots: Slot[];
  base: SlotCounts;
  edited?: SlotCounts;
  /** Samples per slot in which the sector was open; a slot with none is left blank. */
  open: number[];
  columns?: string;
  /** Large charts have a time axis; small ones fit the side panel. */
  size?: "small" | "large";
};

type Series = { metric: Metric; before: number[]; after: number[] | null; top: number; swing: number; was: number; is: number | null };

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

function hhmm(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** The change of a count: an arrow, the signed number, and the colour of its direction. */
export function Change({ value, className = "" }: { value: number; className?: string }) {
  const Icon = value > 0 ? ArrowUp : value < 0 ? ArrowDown : Minus;
  return (
    <span
      className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded px-1 tabular-nums ${value ? "text-white" : MUTED} ${className}`}
      style={value ? { backgroundColor: value > 0 ? `${MORE}59` : `${LESS}59` } : undefined}
    >
      <Icon aria-hidden="true" className="h-[1em] w-[1em] shrink-0" />
      {value ? formatSigned(value) : "no change"}
    </span>
  );
}

export default function SlotCharts({ metrics, slots, base, edited, open, columns = "grid-cols-3", size = "small" }: Props) {
  const [slot, setSlot] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  // by the minute: the clock runs many times a second while the traffic plays
  const minute = useSimStore((state) => Math.floor(state.t / 60));
  const large = size === "large";
  const series = useMemo<Series[]>(
    () =>
      metrics.map((metric, m) => {
        const before = slots.map((_, i) => base[i]?.[m] ?? 0);
        const after = edited ? slots.map((_, i) => edited[i]?.[m] ?? 0) : null;
        const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
        const swing = after ? Math.max(0, ...after.map((value, i) => Math.abs(value - before[i]))) : 0;
        return { metric, before, after, top: Math.max(1, ...before, ...(after ?? [])), swing, was: sum(before), is: after && sum(after) };
      }),
    [base, edited, metrics, slots],
  );
  if (!slots.length) return null;

  const [dayStart, dayEnd] = [slots[0].start_s, slots[slots.length - 1].end_s];
  const now = slotAt(slots, minute * 60);
  const clockX = now === null ? null : (WIDTH * (minute * 60 - dayStart)) / (dayEnd - dayStart);
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = Math.floor(((event.clientX - box.left) / box.width) * slots.length);
    setSlot(Math.min(slots.length - 1, Math.max(0, at)));
  };

  return (
    <div className="space-y-2">
      <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] ${MUTED}`}>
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
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-3 w-0.5" style={{ backgroundColor: CLOCK }} /> Clock {hhmm(minute * 60)}
        </span>
        <span className="tabular-nums" aria-live="off">
          <IconText icon={slot === null ? Clock : MousePointer2}>
            {slot === null ? "Whole day" : slots[slot].label}
            {slot !== null && !open[slot] && ", closed"}
          </IconText>
        </span>
        <button type="button" className={`${BUTTON} ml-auto !px-2 !py-0.5`} onClick={() => setTable(!table)}>
          {table ? <ChartColumn aria-hidden="true" className="h-3.5 w-3.5 shrink-0" /> : <Table2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
          {table ? "Show charts" : "Show table"}
        </button>
      </div>
      <AtTheClock series={series} slots={slots} open={open} now={now} minute={minute} large={large} columns={columns} />
      {table ? (
        <SlotTable series={series} slots={slots} open={open} now={now} />
      ) : (
        <div className={`grid gap-2 ${columns}`} onPointerLeave={() => setSlot(null)}>
          {series.map(({ metric, before, after, top, swing, was, is }) => {
            const a = slot === null ? was : before[slot];
            const b = slot === null ? is : after && after[slot];
            const Icon = metricIcon(metric.key);
            return (
              <figure key={metric.key} className="rounded-lg border border-white/10 bg-slate-900/40 p-2" title={metric.counts}>
                <figcaption className="flex items-center gap-1 text-[11px] text-white/70">
                  <Icon aria-hidden="true" className="h-3 w-3 shrink-0" />
                  <span className="truncate">{large ? metric.label : metric.short}</span>
                </figcaption>
                <div className="flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
                  {b !== null && b !== a && <span className={`text-[11px] ${MUTED}`}>{formatCount(a)} →</span>}
                  <span className="text-sm font-semibold">{formatCount(b ?? a)}</span>
                  {b !== null && <Change value={b - a} className="text-[11px]" />}
                </div>
                <div className="mt-1 cursor-crosshair touch-none" onPointerMove={point} onPointerDown={point}>
                  <svg
                    viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
                    preserveAspectRatio="none"
                    className={`block w-full ${large ? "h-24" : "h-10"}`}
                    role="img"
                    aria-label={`${metric.label}: ${formatCount(was)} over the day${is === null ? "" : `, ${formatCount(is)} after the edits`}`}
                  >
                    <line x1={0} x2={WIDTH} y1={HEIGHT - 0.5} y2={HEIGHT - 0.5} stroke="rgba(255,255,255,0.2)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                    {slot !== null && (
                      <rect x={(slot * WIDTH) / slots.length} width={WIDTH / slots.length} y={0} height={HEIGHT} fill="rgba(255,255,255,0.18)" />
                    )}
                    <path d={stepPath(before, open, top)} fill="none" stroke={after ? BEFORE : AFTER} strokeWidth={after ? 1.5 : 2} vectorEffect="non-scaling-stroke" />
                    {after && <path d={stepPath(after, open, top)} fill="none" stroke={AFTER} strokeWidth={2} vectorEffect="non-scaling-stroke" />}
                    {clockX !== null && <line x1={clockX} x2={clockX} y1={0} y2={HEIGHT} stroke={CLOCK} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
                  </svg>
                  {after && swing > 0 && (
                    <svg
                      viewBox={`0 0 ${WIDTH} ${STRIP}`}
                      preserveAspectRatio="none"
                      className={`mt-0.5 block w-full ${large ? "h-6" : "h-3.5"}`}
                      role="img"
                      aria-label={`Change of ${metric.label} per half hour, at most ${formatCount(swing)}`}
                    >
                      <line x1={0} x2={WIDTH} y1={STRIP / 2} y2={STRIP / 2} stroke="rgba(255,255,255,0.2)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                      {after.map((value, i) => {
                        const delta = value - before[i];
                        if (!delta || !open[i]) return null;
                        const height = Math.max(1, (Math.abs(delta) / swing) * (STRIP / 2 - 0.5));
                        const step = WIDTH / slots.length;
                        return (
                          <rect
                            key={i}
                            x={i * step + step * 0.12}
                            width={step * 0.76}
                            y={delta > 0 ? STRIP / 2 - height : STRIP / 2}
                            height={height}
                            fill={delta > 0 ? MORE : LESS}
                          />
                        );
                      })}
                      {clockX !== null && <line x1={clockX} x2={clockX} y1={0} y2={STRIP} stroke={CLOCK} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
                    </svg>
                  )}
                  {after && swing === 0 && <p className={`mt-0.5 text-[10px] ${MUTED}`}>no change over the day</p>}
                </div>
                {large && (
                  <div className={`mt-0.5 flex justify-between text-[10px] tabular-nums ${MUTED}`} aria-hidden="true">
                    {[0, 0.25, 0.5, 0.75, 1].map((part) => (
                      <span key={part}>{hhmm(dayStart + part * (dayEnd - dayStart))}</span>
                    ))}
                  </div>
                )}
              </figure>
            );
          })}
        </div>
      )}
      {!table && edited && (
        <p className={`flex flex-wrap items-center gap-x-3 text-[10px] ${MUTED}`}>
          <span className="flex items-center gap-1">
            <span aria-hidden="true" className="h-2 w-2 rounded-sm" style={{ backgroundColor: MORE }} /> more than before
          </span>
          <span className="flex items-center gap-1">
            <span aria-hidden="true" className="h-2 w-2 rounded-sm" style={{ backgroundColor: LESS }} /> less
          </span>
          <span>The bars under a chart show the change per half hour, on their own scale. Move the pointer along a chart for the numbers.</span>
        </p>
      )}
    </div>
  );
}

/** The counts of the half hour that holds the time of the clock, one card per count. */
function AtTheClock({
  series,
  slots,
  open,
  now,
  minute,
  large,
  columns,
}: {
  series: Series[];
  slots: Slot[];
  open: number[];
  now: number | null;
  minute: number;
  large: boolean;
  columns: string;
}) {
  if (now === null) {
    return (
      <p className={`text-[11px] ${MUTED}`}>
        <IconText icon={Clock}>The clock ({hhmm(minute * 60)}) is outside the day of these counts.</IconText>
      </p>
    );
  }
  const samples = open[now] ?? 0;
  return (
    <section aria-label="Counts at the time of the clock" className="rounded-lg border border-red-400/30 bg-red-500/5 p-2">
      <h4 className="flex flex-wrap items-center gap-x-2 text-[11px] font-medium">
        <Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0" style={{ color: CLOCK }} />
        <span>At the clock, {hhmm(minute * 60)}</span>
        <span className={`font-normal ${MUTED}`}>
          half hour {slots[now].label}
          {samples ? `, counted ${samples} times` : ", the sector is closed"}
        </span>
      </h4>
      <dl className={`mt-1.5 grid gap-1.5 ${large ? "grid-cols-3 lg:grid-cols-9" : columns}`}>
        {series.map(({ metric, before, after }) => {
          const Icon = metricIcon(metric.key);
          const [a, b] = [before[now], after ? after[now] : null];
          const value = b ?? a;
          return (
            <div key={metric.key} className="min-w-0 rounded-md border border-white/10 bg-slate-900/50 px-2 py-1.5" title={`${metric.label}: ${metric.counts}`}>
              <dt className="flex items-center gap-1 text-[10px] text-white/70">
                <Icon aria-hidden="true" className="h-3 w-3 shrink-0" />
                <span className="truncate">{metric.short}</span>
              </dt>
              <dd className="flex flex-wrap items-baseline gap-x-1 tabular-nums">
                <span className="text-base font-semibold leading-tight">{samples ? formatCount(value) : "–"}</span>
                {samples > 0 && b !== null && b !== a && <Change value={b - a} className="text-[10px]" />}
              </dd>
              <dd className={`truncate text-[10px] tabular-nums ${MUTED}`}>
                {!samples
                  ? "closed"
                  : b !== null && b !== a
                    ? `was ${formatCount(a)}`
                    : `${(value / samples).toFixed(1)} at a time`}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

function SlotTable({ series, slots, open, now }: { series: Series[]; slots: Slot[]; open: number[]; now: number | null }) {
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
            <tr key={slot.index} className={`border-t border-white/5 ${i === now ? "bg-red-500/10" : ""}`} aria-current={i === now ? "time" : undefined}>
              <th
                className="whitespace-nowrap px-2 py-0.5 text-left font-normal text-white/70"
                style={i === now ? { boxShadow: `inset 2px 0 0 ${CLOCK}` } : undefined}
              >
                {slot.label}
              </th>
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
