"use client";

import { useMemo } from "react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  summarizeRewardHistory,
  type RewardHistoryEntry,
  type RewardHistoryPoint,
} from "@/lib/agentPlanStats";

interface AgentRewardHistoryCardProps {
  history: RewardHistoryEntry[] | null | undefined;
  className?: string;
}

const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function formatGain(value: number): string {
  return `+${numberFormat.format(value)}`;
}

function formatDuration(minutes: number): string {
  if (minutes < 1) return "<1 min";
  if (minutes < 90) return `${Math.round(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes - hours * 60);
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

function RewardTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: RewardHistoryPoint }> }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  const clock = new Date(point.timestampMs).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <div className="rounded-md border border-white/10 bg-slate-900/90 px-2.5 py-1.5 text-[11px] text-white shadow-md backdrop-blur">
      <div className="font-semibold text-white/90">{formatGain(point.value)}</div>
      <div className="text-white/55">
        {formatDuration(point.elapsedMinutes)} into the run · {clock}
      </div>
    </div>
  );
}

/**
 * Compact search-progress card: best total improvement against run time.
 * The line is a step function because the best value only changes when the
 * search finds a better plan.
 */
export default function AgentRewardHistoryCard({ history, className = "" }: AgentRewardHistoryCardProps) {
  const summary = useMemo(() => summarizeRewardHistory(history), [history]);
  if (!summary) return null;

  const { points } = summary;
  const converged = summary.minutesSinceLastImprovement;
  const share = summary.durationMinutes > 0 ? converged / summary.durationMinutes : 0;

  return (
    <div
      className={`flex min-w-0 flex-col rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 ${className}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-xs font-semibold text-white/80">Historical Reward</h3>
        <div className="text-right">
          <span className="text-sm font-semibold text-emerald-300">
            {formatGain(summary.latestValue)}
          </span>
          <span className="ml-1.5 text-[10px] uppercase tracking-wide text-white/40">best</span>
        </div>
      </div>
      <div className="mt-1 h-[72px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <XAxis
              dataKey="elapsedMinutes"
              type="number"
              domain={[0, "dataMax"]}
              tickLine={false}
              axisLine={{ stroke: "rgba(255,255,255,0.12)" }}
              tickCount={4}
              tickFormatter={(value: number) => `${Math.round(value)}m`}
              tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 10 }}
              height={16}
            />
            <YAxis
              width={34}
              domain={["dataMin", "dataMax"]}
              ticks={[summary.firstValue, summary.latestValue]}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value: number) =>
                Math.abs(value) >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(Math.round(value))
              }
              tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 10 }}
            />
            <Tooltip
              content={<RewardTooltip />}
              cursor={{ stroke: "rgba(255,255,255,0.25)", strokeWidth: 1 }}
            />
            <Line
              type="stepAfter"
              dataKey="value"
              stroke="rgb(52, 211, 153)"
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
              activeDot={{ r: 4, fill: "rgb(52, 211, 153)", stroke: "rgba(15, 23, 42, 0.9)", strokeWidth: 2 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-white/50">
        <span>
          <span className="font-semibold text-white/75">{summary.improvementCount}</span>{" "}
          improvement{summary.improvementCount === 1 ? "" : "s"} in{" "}
          {formatDuration(summary.durationMinutes)}
        </span>
        {summary.lastGain !== null && (
          <span title="Gain of the last improvement, and how long the search ran after it without finding better.">
            last {formatGain(summary.lastGain)},{" "}
            {converged < 1
              ? "at the end of the run"
              : `${formatDuration(converged)} before the end (${Math.round(share * 100)}% of the run)`}
          </span>
        )}
      </div>
    </div>
  );
}
