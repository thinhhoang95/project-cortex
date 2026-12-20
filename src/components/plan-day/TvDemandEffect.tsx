"use client";

import { ArrowDownToLine, ArrowUpFromLine, Flame, Gauge, Play, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import OccupancyPrePostPanel, { type OccupancyPrePostSortMode } from "@/components/OccupancyPrePostPanel";
import TimeScaleControl from "@/components/TimeScaleControl";
import { LESS, MORE } from "@/components/dynamic-rad/SlotCharts";
import { IconText, JobProgress, MUTED, Notes, PRIMARY, Problem, Select, Waiting } from "@/components/dynamic-rad/ui";
import { errorText, isActive, useRadJob } from "@/components/dynamic-rad/useRadJob";
import { formatCount, formatSigned } from "@/lib/dynamicRad";
import { planDayApi, type TvEffect, type TvGroup, type TvPending, type TvRow } from "@/lib/planDay";

const SORTS: { value: OccupancyPrePostSortMode; label: string }[] = [
  { value: "abs_change", label: "Largest change first" },
  { value: "total_excess_reduced", label: "Most excess taken away first" },
  { value: "total_excess_induced", label: "Most excess added first" },
  { value: "exceedance", label: "Most over capacity first" },
  { value: "total", label: "Most traffic first" },
];

const isReady = (found: TvEffect | TvPending): found is TvEffect => found.ready;

/**
 * What the edits of a plan did to the traffic volumes: hourly demand, excess over capacity and hotspots, before and after.
 * The same for a plan with reroute scenarios and one with other RAD rule edits; only the former has the part about the
 * areas of the scenarios. `what` names the edits in the title of the map, e.g. "the scenarios".
 */
export default function TvDemandEffect({ plan, what = "the edits" }: { plan: string; what?: string }) {
  const [found, setFound] = useState<TvEffect | TvPending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const job = useRadJob<{ plan: string }>((ended) => {
    if (ended.status === "done") setAttempt((n) => n + 1);
  });
  const { adopt, start } = job;

  useEffect(() => {
    const abort = new AbortController();
    setError(null);
    planDayApi
      .tv(plan, abort.signal)
      .then((next) => {
        setFound(next);
        if (isReady(next)) return;
        if (next.job) adopt(next.job);
        // Counting the rerouted flights takes a few minutes; it starts as soon as somebody wants to see it
        else if (next.base_counted) void start(() => planDayApi.tvStart(plan));
      })
      .catch((reason) => {
        if (!abort.signal.aborted) setError(errorText(reason));
      });
    return () => abort.abort();
  }, [adopt, attempt, plan, start]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  if (error) return <Problem onRetry={retry}>{error}</Problem>;
  if (!found)
    return (
      <p className="text-sm">
        <Waiting>Loading the traffic volumes…</Waiting>
      </p>
    );
  if (isReady(found)) return <Effect key={plan} effect={found} what={what} />;
  const running = job.job && isActive(job.job);
  return (
    <div className="max-w-2xl space-y-3 rounded-xl border border-white/10 bg-slate-900/40 p-4 text-sm">
      {job.error && <Problem onRetry={retry}>{job.error}</Problem>}
      {job.job?.status === "failed" && <Problem onRetry={retry}>{job.job.error ?? "The count failed."}</Problem>}
      {job.job && running && <JobProgress job={job.job} />}
      {!running && !found.base_counted && (
        <>
          <p>
            The base plan has no count of traffic-volume entries yet. Every flight of the day is counted once on its planner
            route, by the counting stages of the case; after that a simulation only counts the flights it rerouted.
          </p>
          <button type="button" className={PRIMARY} onClick={() => void start(() => planDayApi.countBase(plan))}>
            <Play aria-hidden="true" className="h-4 w-4" />
            Count the base plan, about 20 minutes
          </button>
        </>
      )}
      {running && <p className={`text-xs ${MUTED}`}>You can close this window. The count goes on.</p>}
    </div>
  );
}

function Effect({ effect, what }: { effect: TvEffect; what: string }) {
  const [viewFrom, setViewFrom] = useState("00:00");
  const [viewTo, setViewTo] = useState("23:59");
  const [sortMode, setSortMode] = useState<OccupancyPrePostSortMode>("abs_change");
  const { network, occupancy } = effect;
  const scenarios = Object.keys(effect.activations ?? {});
  const hot = useMemo(
    () => ({
      new_hotspots: occupancy.new_hotspots,
      extinguished_hotspots: occupancy.extinguished_hotspots,
      hotspot_change_summary: occupancy.hotspot_change_summary,
    }),
    [occupancy],
  );
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile
          icon={Gauge}
          label="Excess over capacity, whole network"
          value={formatCount(network.excess_after)}
          change={network.excess_change}
          note={`${formatCount(network.excess_before)} before (${formatSigned(network.excess_change, formatCount)}); flights over the hourly capacity, summed over volumes and time bins`}
        />
        <Tile
          icon={Flame}
          label="Hotspot periods"
          value={formatCount(effect.hotspot_segments_after)}
          change={effect.hotspot_segments_after - effect.hotspot_segments_before}
          note={`${formatCount(effect.hotspot_segments_before)} before; ${formatCount(occupancy.extinguished_hotspots?.length ?? 0)} gone or shorter, ${formatCount(occupancy.new_hotspots?.length ?? 0)} new or longer`}
        />
        <Tile
          icon={TrendingUp}
          label="Highest excess in one hour"
          value={formatCount(network.peak_excess_after)}
          change={network.peak_excess_after - network.peak_excess_before}
          note={`${formatCount(network.peak_excess_before)} before`}
        />
        <Tile
          icon={ArrowDownToLine}
          label="Volumes with a change"
          value={formatCount(occupancy.tv_ids_order.length)}
          note={`${formatCount(effect.flights.rerouted)} flights rerouted`}
        />
      </dl>
      <Notes
        items={[
          ...(effect.base_made_by_other_planner_code
            ? ["The planner code changed since the base plan was made, so a new route can differ for that reason too."]
            : []),
          ...(effect.volumes_newly_hot.length ? [`Volumes that are over capacity only after: ${effect.volumes_newly_hot.join(", ")}.`] : []),
          ...(effect.volumes_no_longer_hot.length ? [`Volumes that are no longer over capacity: ${effect.volumes_no_longer_hot.join(", ")}.`] : []),
        ]}
      />

      {scenarios.length > 0 && (
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">The areas of the scenarios</h3>
        <p className={`text-xs ${MUTED}`}>
          Excess of the traffic volumes that stand for the off-load and on-load areas. Only volumes with a declared capacity count.
        </p>
        <div className="grid gap-3 lg:grid-cols-2">
          {scenarios.map((id) => (
            <ScenarioSides key={id} id={id} effect={effect} />
          ))}
        </div>
      </section>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <Ranked title="Most relieved volumes" icon={TrendingDown} rows={effect.most_relieved} empty="No volume lost excess." />
        <Ranked title="Most loaded volumes" icon={TrendingUp} rows={effect.most_loaded} empty="No volume gained excess." />
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-sm font-semibold">Hourly demand of the changed volumes, before and after</h3>
          <div className="ml-auto w-64">
            <Select label="Order of the volumes" value={sortMode} onChange={setSortMode} options={SORTS} />
          </div>
        </div>
        {occupancy.tv_ids_order.length ? (
          <>
            <TimeScaleControl
              time_from={viewFrom}
              time_to={viewTo}
              onCommit={(from, to) => {
                setViewFrom(from);
                setViewTo(to);
              }}
            />
            <OccupancyPrePostPanel
              postCounts={occupancy.rolling_hour.post_counts}
              preCounts={occupancy.rolling_hour.pre_counts}
              capacity={occupancy.capacity}
              hotspotDiffs={hot}
              tvOrder={occupancy.tv_ids_order}
              binMinutes={occupancy.time_bin_minutes}
              viewFrom={viewFrom}
              viewTo={viewTo}
              sortMode={sortMode}
              defaultSortMode="abs_change"
              initialLimit={12}
              compact
              showReliefMap
              reliefMapTitle={`Where ${what} relieve and load`}
            />
          </>
        ) : (
          <p className={`text-sm ${MUTED}`}>The demand of no traffic volume changed.</p>
        )}
      </section>
      <p className={`text-[11px] ${MUTED}`}>
        Entries are counted by the counting stages of the case, on the planner routes before and after; only the rerouted flights are
        counted again{effect.counted_by === "memory" ? ", in the memory of the RAD engine" : ""}. Demand is per hour, every{" "}
        {occupancy.time_bin_minutes} minutes.
      </p>
    </div>
  );
}

function ScenarioSides({ id, effect }: { id: string; effect: TvEffect }) {
  const did = effect.activations[id];
  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/40 p-3 text-xs">
      <p className="text-sm">
        <span className="font-mono font-semibold">{id}</span>{" "}
        <span className={MUTED}>
          on {did.window[0]}–{did.window[1]} UTC
        </span>
      </p>
      <p className={`mt-1 ${MUTED}`}>
        {formatCount(did.rerouted_that_were_in_offload_in_window)} rerouted flights were in an off-load area in that time:{" "}
        {formatCount(did.of_them_now_in_an_onload_area)} now pass an on-load area, {formatCount(did.of_them_still_in_offload_in_window)} are still
        in an off-load area.
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Side icon={ArrowUpFromLine} label="Off-load" tone="text-red-200" group={effect.groups[`${id}.offload`]} />
        <Side icon={ArrowDownToLine} label="On-load" tone="text-emerald-200" group={effect.groups[`${id}.onload`]} />
      </div>
    </div>
  );
}

function Side({ icon, label, tone, group }: { icon: LucideIcon; label: string; tone: string; group: TvGroup | undefined }) {
  const changed = (group?.per_volume ?? []).filter((row) => row.excess_after !== row.excess_before);
  return (
    <div className="rounded-lg border border-white/10 px-2.5 py-2">
      <p className={tone}>
        <IconText icon={icon}>{label}</IconText>
      </p>
      {!group?.volumes ? (
        <p className={`mt-1 ${MUTED}`}>No traffic volume with a declared capacity stands for these areas.</p>
      ) : (
        <>
          <p className="mt-1 text-base font-semibold tabular-nums">
            {formatCount(group.excess_before)} → {formatCount(group.excess_after)}{" "}
            <Change value={group.excess_change} />
          </p>
          <p className={MUTED}>
            excess of {formatCount(group.volumes)} {group.volumes === 1 ? "volume" : "volumes"}; highest in one hour {formatCount(group.peak_excess_before)} →{" "}
            {formatCount(group.peak_excess_after)}
          </p>
          {changed.length > 0 && (
            <p className="mt-1 break-words font-mono text-[11px]">
              {changed
                .slice(0, 8)
                .map((row) => `${row.traffic_volume_id} ${formatSigned(row.excess_after - row.excess_before, formatCount)}`)
                .join(", ")}
              {changed.length > 8 ? ` and ${changed.length - 8} more` : ""}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Ranked({ title, icon, rows, empty }: { title: string; icon: LucideIcon; rows: TvRow[]; empty: string }) {
  return (
    <section className="rounded-xl border border-white/10 bg-slate-900/40 p-3">
      <h3 className="text-sm font-semibold">
        <IconText icon={icon}>{title}</IconText>
      </h3>
      {!rows.length ? (
        <p className={`mt-2 text-xs ${MUTED}`}>{empty}</p>
      ) : (
        <table className="mt-2 w-full text-xs tabular-nums">
          <thead className={`text-left ${MUTED}`}>
            <tr>
              <th className="py-1 pr-3 font-medium">Traffic volume</th>
              <th className="py-1 pr-3 text-right font-medium">Excess before</th>
              <th className="py-1 pr-3 text-right font-medium">After</th>
              <th className="py-1 pr-3 text-right font-medium">Change</th>
              <th className="py-1 text-right font-medium">Highest hour</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {rows.map((row) => (
              <tr key={row.traffic_volume_id}>
                <td className="py-1 pr-3 font-mono">{row.traffic_volume_id}</td>
                <td className="py-1 pr-3 text-right">{formatCount(row.excess_before)}</td>
                <td className="py-1 pr-3 text-right">{formatCount(row.excess_after)}</td>
                <td className="py-1 pr-3 text-right">
                  <Change value={row.excess_after - row.excess_before} />
                </td>
                <td className="py-1 text-right">
                  {formatCount(row.peak_excess_before)} → {formatCount(row.peak_excess_after)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Change({ value }: { value: number }) {
  if (!value) return <span className={MUTED}>no change</span>;
  return (
    <span className="rounded px-1 text-xs font-medium" style={{ backgroundColor: `${value > 0 ? MORE : LESS}59` }}>
      {formatSigned(value, formatCount)}
    </span>
  );
}

function Tile({ icon, label, value, note, change }: { icon: LucideIcon; label: string; value: string; note: string; change?: number }) {
  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/40 px-4 py-3">
      <dt className={`text-xs ${MUTED}`}>
        <IconText icon={icon}>{label}</IconText>
      </dt>
      <dd className="flex items-center gap-2 text-2xl font-semibold tabular-nums">
        {value}
        {change !== undefined && change !== 0 && (
          <span className="rounded p-0.5" style={{ backgroundColor: `${change > 0 ? MORE : LESS}59` }} title={change > 0 ? "More than before" : "Less than before"}>
            {change > 0 ? <TrendingUp aria-hidden="true" className="h-4 w-4" /> : <TrendingDown aria-hidden="true" className="h-4 w-4" />}
          </span>
        )}
      </dd>
      <dd className={`text-xs ${MUTED}`}>{note}</dd>
    </div>
  );
}
