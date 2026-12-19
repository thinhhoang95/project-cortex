"use client";

import { PlaneTakeoff, Timer } from "lucide-react";
import { useMemo, useState, type MouseEvent } from "react";

import { CLOCK } from "@/components/dynamic-rad/SlotCharts";
import { useSimStore } from "@/components/useSimStore";
import { formatCount } from "@/lib/dynamicRad";
import { windowCounts } from "@/lib/dynamicRadFlights";

// In the side panel, when the flights that are brought out on the map fly: one bar per window of one hour, every 15 minutes, as the entry
// and occupancy counts of the traffic volumes are summed. The red line is the clock; a click on a bar moves it there.

type Measure = "present" | "entering";

const MEASURES: { key: Measure; icon: typeof Timer; label: string; hint: string }[] = [
  { key: "present", icon: Timer, label: "In the air", hint: "Flights in the air at some moment of the hour (occupancy)" },
  { key: "entering", icon: PlaneTakeoff, label: "Taking off", hint: "Flights that take off within the hour (entries)" },
];
const WIDTH = 348;
const HEIGHT = 60;
const BAR = "#fbbf24"; // the colour of these flights on the map

function hhmm(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** `label` says whose flights these are. */
export default function FlightTimeChart({ flights, label }: { flights: readonly { t0: number; t1: number }[]; label: string }) {
  const now = useSimStore((state) => state.t);
  const setT = useSimStore((state) => state.setT);
  const [measure, setMeasure] = useState<Measure>("present");
  const [over, setOver] = useState<number | null>(null);
  const counts = useMemo(() => windowCounts(flights), [flights]);
  const values = counts[measure];
  const top = Math.max(1, ...values);
  const stride = counts.starts[1] - counts.starts[0];
  const end = counts.starts.length * stride;
  const x = (seconds: number) => (WIDTH * seconds) / end;
  const step = WIDTH / values.length;
  // the window that the clock is at the start of, or the one under the pointer
  const at = over ?? Math.min(values.length - 1, Math.max(0, Math.floor(now / stride)));
  const peak = values.indexOf(top);
  const windowAt = (event: MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.min(values.length - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * values.length)));
  };
  const chosen = MEASURES.find((item) => item.key === measure) ?? MEASURES[0];
  const hours = Array.from({ length: Math.floor(end / 10800) + 1 }, (_, index) => index * 10800);

  return (
    <div data-testid="rad-flight-times">
      <div className="flex items-center gap-2 text-[11px]">
        <span role="group" aria-label="What is counted" className="inline-flex rounded-lg border border-white/15 bg-black/20 p-0.5">
          {MEASURES.map(({ key, icon: Icon, label, hint }) => (
            <button
              key={key}
              type="button"
              aria-pressed={measure === key}
              aria-label={`${label}: ${hint}`}
              title={`${label}: ${hint}`}
              onClick={() => setMeasure(key)}
              className={`rounded-md p-1 transition-colors ${measure === key ? "bg-amber-400/30 text-amber-50" : "text-white/50 hover:text-white"}`}
            >
              <Icon aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          ))}
        </span>
        <span className="font-semibold">{chosen.label}</span>
        <span className="ml-auto tabular-nums" aria-live="polite">
          <span className={over === null ? "text-red-300" : "text-white/70"}>
            {hhmm(counts.starts[at])}–{hhmm(counts.starts[at] + counts.window)}
          </span>{" "}
          <span className="text-sm font-semibold">{formatCount(values[at])}</span>
        </span>
      </div>
      <p className="mb-1 mt-0.5 flex justify-between text-[11px] text-white/60">
        <span>
          {label}: per hour, every 15 min
        </span>
        <span className="tabular-nums">
          peak {formatCount(top)} at {hhmm(counts.starts[peak])}
        </span>
      </p>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT + 12}`}
        className="block w-full cursor-pointer"
        role="img"
        aria-label={`${chosen.label}: ${formatCount(flights.length)} flights over the day, at most ${formatCount(top)} in the hour from ${hhmm(counts.starts[peak])}`}
        onMouseMove={(event) => setOver(windowAt(event))}
        onMouseLeave={() => setOver(null)}
        onClick={(event) => setT(counts.starts[windowAt(event)])}
      >
        <title>Click to move the clock to the start of a window</title>
        {hours.map((hour) => (
          <g key={hour}>
            <line x1={x(hour)} x2={x(hour)} y1={0} y2={HEIGHT} stroke="#ffffff" strokeOpacity={0.08} />
            {hour % 21600 === 0 && x(hour) < WIDTH - 24 && (
              <text x={x(hour) + 2} y={HEIGHT + 10} fontSize={8.5} fill="#ffffff" fillOpacity={0.55}>
                {hhmm(hour)}
              </text>
            )}
          </g>
        ))}
        {over !== null && <rect x={x(counts.starts[over])} y={0} width={x(counts.window)} height={HEIGHT} fill="#ffffff" fillOpacity={0.08} />}
        {values.map((value, index) =>
          value ? (
            <rect
              key={index}
              x={index * step + 0.5}
              y={HEIGHT - Math.max(1.5, (HEIGHT * value) / top)}
              width={Math.max(1, step - 1)}
              height={Math.max(1.5, (HEIGHT * value) / top)}
              rx={1}
              fill={BAR}
              fillOpacity={index === over ? 1 : 0.75}
            />
          ) : null,
        )}
        <line x1={0} x2={WIDTH} y1={HEIGHT} y2={HEIGHT} stroke="#ffffff" strokeOpacity={0.3} />
        {now >= 0 && now <= end && <line x1={x(now)} x2={x(now)} y1={0} y2={HEIGHT} stroke={CLOCK} strokeWidth={1.5} />}
      </svg>
    </div>
  );
}
