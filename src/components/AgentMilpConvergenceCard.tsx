'use client';

import { useMemo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import ShimmeringText from '@/components/ShimmeringText';
import { buildMilpConvergence, type MilpConvergencePoint } from '@/lib/agentMilpReport';
import type { MilpObjectiveHistory } from '@/lib/agentMilpTypes';

const PLAN_COLOR = '#3987e5';
const BOUND_COLOR = 'rgba(255,255,255,0.6)';

const formatValue = (value: number) => Math.round(value).toLocaleString('en-US');

function ConvergenceTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: MilpConvergencePoint }>;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="rounded-lg border border-white/15 bg-slate-900/95 px-3 py-2 text-xs text-white/80 shadow-lg">
      <div className="text-white/50">After {point.minutes.toFixed(1)} min</div>
      <div className="mt-1">
        Best plan <span className="font-semibold text-white">{formatValue(point.improvement)}</span>
      </div>
      <div>
        Proven maximum{' '}
        <span className="font-semibold text-white">
          {point.upperBound === null ? 'none yet' : formatValue(point.upperBound)}
        </span>
      </div>
    </div>
  );
}

interface AgentMilpConvergenceCardProps {
  history: MilpObjectiveHistory | null | undefined;
  loading: boolean;
}

/** Improvement of the best plan against the most any plan can reach, over solve time. */
export default function AgentMilpConvergenceCard({ history, loading }: AgentMilpConvergenceCardProps) {
  const convergence = useMemo(() => buildMilpConvergence(history), [history]);
  return (
    <div className="flex min-w-0 flex-col rounded-2xl border border-white/10 bg-black/25 p-5">
      <h3 className="text-base font-semibold text-white/90">Solver Progress</h3>
      <p className="text-xs text-white/60">
        Improvement of the best plan and the proven maximum for any plan. The run is optimal when they meet.
      </p>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-white/70">
        <span className="flex items-center gap-2">
          <span className="h-0 w-5 border-t-2" style={{ borderColor: PLAN_COLOR }} />
          Best plan
        </span>
        <span className="flex items-center gap-2">
          <span className="h-0 w-5 border-t-2 border-dashed" style={{ borderColor: BOUND_COLOR }} />
          Proven maximum
        </span>
      </div>
      <div className="mt-3 h-[260px]">
        {convergence ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={convergence.points} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.07)" vertical={false} />
              <XAxis
                dataKey="minutes"
                type="number"
                domain={[0, 'dataMax']}
                tickCount={6}
                tickFormatter={(value: number) => `${Math.round(value * 10) / 10}`}
                tick={{ fill: 'rgba(255,255,255,0.55)', fontSize: 11 }}
                axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
                tickLine={false}
                label={{
                  value: 'Solve time (min)',
                  position: 'insideBottomRight',
                  offset: -2,
                  fill: 'rgba(255,255,255,0.45)',
                  fontSize: 11,
                }}
                height={34}
              />
              <YAxis
                domain={[0, convergence.axisMax]}
                ticks={convergence.ticks}
                allowDataOverflow
                width={64}
                tickFormatter={formatValue}
                tick={{ fill: 'rgba(255,255,255,0.55)', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                content={<ConvergenceTooltip />}
                cursor={{ stroke: 'rgba(255,255,255,0.25)', strokeWidth: 1 }}
              />
              <Line
                type="stepAfter"
                dataKey="upperBound"
                stroke={BOUND_COLOR}
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={false}
                activeDot={{ r: 4, fill: '#cbd5e1', strokeWidth: 0 }}
                isAnimationActive={false}
              />
              <Line
                type="stepAfter"
                dataKey="improvement"
                stroke={PLAN_COLOR}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, fill: PLAN_COLOR, strokeWidth: 0 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-white/60">
            {loading ? (
              <ShimmeringText text="Loading solver progress…" className="text-sm font-normal text-white/60" />
            ) : (
              'This run has no solver progress.'
            )}
          </div>
        )}
      </div>
      {convergence?.boundCutOff && (
        <p className="mt-1 text-[11px] text-white/45">
          Early bounds above {formatValue(convergence.axisMax)} are cut off.
        </p>
      )}
    </div>
  );
}
