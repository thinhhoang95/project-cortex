"use client";

import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { BEFORE_LINE, PICKED_LINE, type PatternSide } from "@/components/dynamic-rad/RoutePatternMap";
import { MUTED } from "@/components/dynamic-rad/ui";
import { formatCount } from "@/lib/dynamicRad";
import type { Trajectory } from "@/lib/models";
import { comparedProfile, highestLevel, profileOf } from "@/lib/routeProfile";

type Props = {
  before: Trajectory | undefined;
  after: Trajectory | undefined;
  show: PatternSide;
};

const level = (fl: number | null | undefined) => (fl === null || fl === undefined ? "–" : `FL${String(Math.round(fl)).padStart(3, "0")}`);

/** The heights of one flight before and after, over the distance flown; in the line styles of the map above it. */
export default function RouteProfiles({ before, after, show }: Props) {
  const [old, now] = useMemo(() => [profileOf(before), profileOf(after)], [after, before]);
  const rows = useMemo(() => comparedProfile(old, now), [now, old]);
  if (!rows.length) return <p className={`text-xs ${MUTED}`}>The heights of this flight are not known.</p>;
  const [was, is] = [highestLevel(old), highestLevel(now)];
  const top = Math.ceil(Math.max(was ?? 0, is ?? 0) / 50) * 50 || 50;
  return (
    <figure className="rounded-xl border border-white/10 bg-slate-900/60 p-2" aria-label="Altitude before and after">
      <figcaption className="flex flex-wrap items-baseline gap-x-3 px-1 text-[11px]">
        <span className="font-semibold">Altitude</span>
        <span className="tabular-nums">
          {was !== null && is !== null
            ? was === is
              ? `highest level ${level(is)}, before and after`
              : `highest level ${level(was)} before, ${level(is)} after`
            : `highest level ${level(is ?? was)}${is === null ? "; no route after" : "; no route before"}`}
        </span>
        <span className={MUTED}>over the distance flown, in NM</span>
      </figcaption>
      <ResponsiveContainer width="100%" height={130}>
        <LineChart data={rows} margin={{ top: 8, right: 10, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" />
          <XAxis dataKey="nm" type="number" domain={[0, "dataMax"]} tickFormatter={(nm) => formatCount(Number(nm))} stroke="#cbd5e1" tick={{ fontSize: 10 }} />
          <YAxis domain={[0, top]} tickFormatter={(fl) => `FL${fl}`} stroke="#cbd5e1" width={46} tick={{ fontSize: 10 }} />
          <Tooltip
            isAnimationActive={false}
            labelFormatter={(nm) => `${formatCount(Number(nm))} NM from the start`}
            formatter={(fl, name) => [level(Number(fl)), name]}
            contentStyle={{ backgroundColor: "rgba(15,23,42,0.95)", border: "1px solid rgba(255,255,255,0.2)", borderRadius: 6, fontSize: 11 }}
            labelStyle={{ color: "#f8fafc" }}
            itemStyle={{ color: "#f8fafc" }}
          />
          {show !== "after" && old.length > 0 && (
            <Line dataKey="before" name="Before" type="linear" stroke={BEFORE_LINE} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
          )}
          {show !== "before" && now.length > 0 && (
            <Line dataKey="after" name="After" type="linear" stroke={PICKED_LINE} strokeWidth={2} dot={false} isAnimationActive={false} />
          )}
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}
