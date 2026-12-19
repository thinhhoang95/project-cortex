"use client";

import { useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Rows3, StretchHorizontal } from "lucide-react";
import Select from "@/components/Select";
import ShimmeringText from "@/components/ShimmeringText";
import TrafficVolumeInfoTooltip from "@/components/TrafficVolumeInfoTooltip";
import { DELAY_BUCKET_COLORS } from "@/components/AgentPlanSpatialMap";
import {
  DELAY_BUCKETS,
  binRangeDurationMinutes,
  binRangeToClockLabel,
  rateCutFraction,
  summarizeDelays,
  type BinRange,
  type DelaySummary,
} from "@/lib/agentPlanStats";
import type { FlowGroupMetadata } from "@/lib/flowExtractor";

export interface FlowDefinitionCardData {
  key: string;
  stepNumber: number | null;
  flowId?: string;
  controlVolume?: string;
  /** Bins in which the rate applies. */
  regulationWindow: BinRange | null;
  /** Bins of the hotspot that triggered the regulation. */
  hotspotWindow: BinRange | null;
  /** Window text as stored in the run, used when bins are unknown. */
  rawTimeWindow?: string;
  baselineRate: number | null;
  allowedRate: number | null;
  flightCount: number | null;
  flightIds: string[];
  metadata: FlowGroupMetadata | null;
  /** Objective improvement credited to this step. */
  reward: number | null;
  /** ACC or unit of the regulated volume, e.g. "LFMM". */
  unit: string | null;
  flightLevelBand: string | null;
  /** Demand above capacity in the hotspot window, as estimated when the flow was extracted. */
  hotspotExcess: number | null;
  /** Share of the regulated volume's demand that belongs to this flow (0..1). */
  flowShare: number | null;
}

export type FlowSortMode = "step" | "reward" | "delay" | "cut" | "flights" | "start";
export type FlowGroupMode = "none" | "tv" | "unit" | "hour";

interface AgentFlowDefinitionStripProps {
  rows: FlowDefinitionCardData[];
  binMinutes: number | null;
  /** Final delay per flight; cards show "—" for delay when absent. */
  delayByFlight?: Map<string, number> | null;
  selectedKey?: string | null;
  onSelect?: (key: string | null) => void;
  loading?: boolean;
  error?: string | null;
}

interface CardModel extends FlowDefinitionCardData {
  delay: DelaySummary | null;
  cut: number | null;
  windowLabel: string | null;
  hotspotLabel: string | null;
  durationMinutes: number | null;
}

interface CardGroup {
  key: string;
  label: string;
  cards: CardModel[];
  flightCount: number;
  delayMinutes: number | null;
  reward: number | null;
}

const countFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function formatRate(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  if (Math.abs(value) >= 10) return value.toFixed(1).replace(/\.0$/, "");
  return value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function formatSigned(value: number): string {
  const rounded = Math.round(value);
  return `${rounded > 0 ? "+" : rounded < 0 ? "−" : ""}${countFormat.format(Math.abs(rounded))}`;
}

function compareNullable(a: number | null, b: number | null, descending: boolean): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return descending ? b - a : a - b;
}

function sortCards(cards: CardModel[], mode: FlowSortMode): CardModel[] {
  const byStep = (a: CardModel, b: CardModel) =>
    compareNullable(a.stepNumber, b.stepNumber, false);
  const sorted = [...cards];
  sorted.sort((a, b) => {
    let result = 0;
    switch (mode) {
      case "reward":
        result = compareNullable(a.reward, b.reward, true);
        break;
      case "delay":
        result = compareNullable(a.delay?.totalMinutes ?? null, b.delay?.totalMinutes ?? null, true);
        break;
      case "cut":
        result = compareNullable(a.cut, b.cut, true);
        break;
      case "flights":
        result = compareNullable(a.flightCount, b.flightCount, true);
        break;
      case "start":
        result = compareNullable(
          a.regulationWindow?.startBin ?? null,
          b.regulationWindow?.startBin ?? null,
          false,
        );
        break;
      default:
        break;
    }
    return result || byStep(a, b);
  });
  return sorted;
}

function groupLabel(card: CardModel, mode: FlowGroupMode, binMinutes: number | null): string {
  if (mode === "tv") return card.controlVolume || "Unknown TV";
  if (mode === "unit") return card.unit || "Unknown unit";
  if (mode === "hour") {
    if (!card.regulationWindow || !binMinutes) return "Unknown start";
    const hour = Math.floor((card.regulationWindow.startBin * binMinutes) / 60);
    const pad = (value: number) => String(value).padStart(2, "0");
    return `Starts ${pad(hour)}:00–${pad(hour + 1)}:00`;
  }
  return "";
}

function DelayBar({ summary }: { summary: DelaySummary }) {
  if (summary.delayedCount === 0) return null;
  return (
    <div
      className="mt-1.5 flex h-1.5 w-full gap-[2px] overflow-hidden rounded-full"
      role="img"
      aria-label={DELAY_BUCKETS.map(
        (bucket, index) => `${summary.buckets[index]} flights with ${bucket.label} min`,
      ).join(", ")}
    >
      {DELAY_BUCKETS.map((bucket, index) =>
        summary.buckets[index] > 0 ? (
          <div
            key={bucket.key}
            title={`${summary.buckets[index]} flight${summary.buckets[index] === 1 ? "" : "s"} · ${bucket.label} min`}
            style={{ flexGrow: summary.buckets[index], backgroundColor: DELAY_BUCKET_COLORS[index] }}
          />
        ) : null,
      )}
    </div>
  );
}

function FlowCard({
  card,
  selected,
  onSelect,
}: {
  card: CardModel;
  selected: boolean;
  onSelect?: (key: string | null) => void;
}) {
  const volumes = card.metadata?.definingVolumes ?? [];
  const hasRate = card.baselineRate !== null || card.allowedRate !== null;
  const allowedShare = card.cut !== null ? 1 - card.cut : null;
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={() => onSelect?.(selected ? null : card.key)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect?.(selected ? null : card.key);
        }
      }}
      title={selected ? "Click to show the whole plan on the map" : "Click to focus the map on this regulation"}
      className={`flex h-full cursor-pointer flex-col rounded-xl border px-3 py-2.5 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/60 ${
        selected
          ? "border-emerald-400/70 bg-emerald-400/10 shadow-[0_18px_30px_-26px_rgba(16,185,129,0.7)]"
          : "border-white/10 bg-black/25 hover:border-white/25 hover:bg-white/[0.04]"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-[10px] font-semibold">
          {card.stepNumber !== null && (
            <span className="rounded-md bg-sky-400/15 px-1.5 py-0.5 text-sky-100">Step {card.stepNumber}</span>
          )}
          {card.flowId && <span className="text-white/50">Flow #{card.flowId}</span>}
          {card.metadata?.definitionSize ? (
            <span className="text-white/50">· VPF-{card.metadata.definitionSize}</span>
          ) : null}
        </div>
        {card.reward !== null && (
          <span
            className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
              card.reward < 0 ? "bg-rose-400/15 text-rose-200" : "bg-emerald-400/15 text-emerald-200"
            }`}
            title="Objective improvement credited to this step (higher is better). A negative value means the step cost more delay than the overload it removed, on its own."
          >
            {formatSigned(card.reward)}
          </span>
        )}
      </div>

      <div className="mt-1.5 flex items-baseline justify-between gap-2">
        {card.controlVolume ? (
          <TrafficVolumeInfoTooltip
            trafficVolumeId={card.controlVolume}
            className="inline-flex min-w-0"
            tooltipClassName="z-[12000]"
          >
            <span className="truncate text-sm font-semibold text-white/90">{card.controlVolume}</span>
          </TrafficVolumeInfoTooltip>
        ) : (
          <span className="text-sm font-semibold text-white/60">Unknown TV</span>
        )}
        <span className="shrink-0 text-[10px] text-white/45">
          {[card.unit, card.flightLevelBand].filter(Boolean).join(" · ")}
        </span>
      </div>

      <div
        className="mt-0.5 font-mono text-[11px] text-white/70"
        title={
          card.hotspotLabel
            ? `Rate applies ${card.windowLabel ?? "—"} UTC. Hotspot it answers: ${card.hotspotLabel} UTC.`
            : undefined
        }
      >
        {card.windowLabel ? (
          <>
            {card.windowLabel} <span className="font-sans text-white/40">UTC</span>
            {card.durationMinutes !== null && (
              <span className="font-sans text-white/40"> · {card.durationMinutes} min</span>
            )}
          </>
        ) : (
          <span className="text-white/45">
            {card.rawTimeWindow ? `bins ${card.rawTimeWindow}` : "Window unknown"}
          </span>
        )}
      </div>

      {hasRate && (
        <div className="mt-2">
          <div className="flex items-baseline justify-between gap-2 text-[11px]">
            <span className="text-white/55">
              Rate{" "}
              <span className="font-semibold text-white/90">
                {formatRate(card.baselineRate)} → {formatRate(card.allowedRate)}
              </span>{" "}
              /h
            </span>
            {card.cut !== null && (
              <span className="font-semibold text-white/75">
                {Math.abs(card.cut) < 0.005
                  ? "no cut"
                  : `${card.cut > 0 ? "−" : "+"}${Math.round(Math.abs(card.cut) * 100)}%`}
              </span>
            )}
          </div>
          {allowedShare !== null && (
            <div className="mt-1 h-1 w-full rounded-full bg-white/10">
              <div
                className="h-1 rounded-full bg-emerald-400/80"
                style={{ width: `${Math.max(2, allowedShare * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}

      <div className="mt-2 text-[11px] text-white/55">
        <span className="font-semibold text-white/90">
          {card.flightCount !== null ? countFormat.format(card.flightCount) : "—"}
        </span>{" "}
        flight{card.flightCount === 1 ? "" : "s"}
        {card.delay && card.delay.delayedCount > 0 ? (
          <span title="Final delay of the flights of this flow. A flight caught by several regulations counts in each of them.">
            {" · "}
            <span className="font-semibold text-white/90">
              {countFormat.format(card.delay.totalMinutes)}
            </span>{" "}
            min · avg {Math.round(card.delay.meanMinutes ?? 0)} · max{" "}
            {Math.round(card.delay.maxMinutes ?? 0)}
          </span>
        ) : null}
        {card.delay && <DelayBar summary={card.delay} />}
      </div>

      {(card.hotspotExcess !== null || card.flowShare !== null) && (
        <div
          className="mt-1.5 text-[10px] text-white/45"
          title="Estimates from the flow extraction: demand above capacity in the hotspot window, and the part of the volume's demand that belongs to this flow."
        >
          {card.hotspotExcess !== null && <>Hotspot excess {countFormat.format(card.hotspotExcess)}</>}
          {card.hotspotExcess !== null && card.flowShare !== null && " · "}
          {card.flowShare !== null && <>flow is {(card.flowShare * 100).toFixed(1)}% of demand</>}
        </div>
      )}

      <div className="mt-2 border-t border-white/10 pt-2">
        {volumes.length > 0 ? (
          <ol className="space-y-1">
            {volumes.map((volume, index) => (
              <li key={volume.key} className="flex items-center gap-1.5 text-[11px]">
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/10 text-[9px] font-semibold text-white/55">
                  {index + 1}
                </span>
                <TrafficVolumeInfoTooltip
                  trafficVolumeId={volume.trafficVolumeId}
                  className="inline-flex min-w-0"
                  tooltipClassName="z-[12000]"
                >
                  <span
                    className={`truncate font-medium ${
                      volume.trafficVolumeId === card.controlVolume ? "text-white/90" : "text-sky-100"
                    }`}
                  >
                    {volume.label}
                  </span>
                </TrafficVolumeInfoTooltip>
                {volume.windowLabel && (
                  <span className="shrink-0 font-mono text-[10px] text-white/45">{volume.windowLabel}</span>
                )}
                {volume.peakExcess !== null && volume.peakExcess > 0 && (
                  <span
                    className="ml-auto shrink-0 text-[10px] text-amber-200/80"
                    title="Peak demand above capacity in this volume's overload segment"
                  >
                    peak +{Math.round(volume.peakExcess)}
                  </span>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <div className="text-[11px] text-white/40">Defining volumes unavailable.</div>
        )}
      </div>
    </div>
  );
}

/**
 * Regulation flow definitions as cards laid out in one horizontal strip
 * (or a wrapped grid), with sorting and grouping.
 */
export default function AgentFlowDefinitionStrip({
  rows,
  binMinutes,
  delayByFlight = null,
  selectedKey = null,
  onSelect,
  loading = false,
  error = null,
}: AgentFlowDefinitionStripProps) {
  const [sortMode, setSortMode] = useState<FlowSortMode>("step");
  const [groupMode, setGroupMode] = useState<FlowGroupMode>("none");
  const [expanded, setExpanded] = useState(false);
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const cards = useMemo<CardModel[]>(
    () =>
      rows.map((row) => ({
        ...row,
        delay: delayByFlight
          ? summarizeDelays(row.flightIds.map((id) => delayByFlight.get(id) ?? 0))
          : null,
        cut: rateCutFraction(row.baselineRate, row.allowedRate),
        windowLabel: binRangeToClockLabel(row.regulationWindow ?? row.hotspotWindow, binMinutes),
        hotspotLabel: binRangeToClockLabel(row.hotspotWindow, binMinutes),
        durationMinutes: binRangeDurationMinutes(row.regulationWindow ?? row.hotspotWindow, binMinutes),
      })),
    [rows, delayByFlight, binMinutes],
  );

  const groups = useMemo<CardGroup[]>(() => {
    const sorted = sortCards(cards, sortMode);
    const buckets = new Map<string, CardModel[]>();
    for (const card of sorted) {
      const label = groupLabel(card, groupMode, binMinutes);
      const list = buckets.get(label);
      if (list) list.push(card);
      else buckets.set(label, [card]);
    }
    // Groups keep the order in which the sort first reaches them.
    return Array.from(buckets.entries()).map(([label, members]) => {
      const flights = new Set<string>();
      for (const member of members) member.flightIds.forEach((id) => flights.add(id));
      let delayMinutes: number | null = null;
      if (delayByFlight) {
        delayMinutes = 0;
        for (const id of flights) delayMinutes += delayByFlight.get(id) ?? 0;
      }
      // The reward belongs to a step; count it once when a step has several flows.
      const rewardByStep = new Map<string, number>();
      for (const member of members) {
        if (member.reward !== null) rewardByStep.set(String(member.stepNumber ?? member.key), member.reward);
      }
      let reward: number | null = null;
      for (const value of rewardByStep.values()) reward = (reward ?? 0) + value;
      return {
        key: label || "all",
        label,
        cards: members,
        flightCount: flights.size,
        delayMinutes,
        reward,
      };
    });
  }, [cards, sortMode, groupMode, binMinutes, delayByFlight]);

  const scrollBy = (direction: 1 | -1) => {
    const node = scrollerRef.current;
    if (!node) return;
    node.scrollBy({ left: direction * Math.max(320, node.clientWidth * 0.8), behavior: "smooth" });
  };

  const hasDelay = Boolean(delayByFlight);

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 shadow-[0_16px_36px_-24px_rgba(56,189,248,0.75)] backdrop-blur-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-white/90">Regulation Flow Definitions</h3>
          <p className="text-xs text-white/60">
            {rows.length} regulated flow{rows.length === 1 ? "" : "s"} · windows in UTC · click a card to
            focus the map on it
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            size="sm"
            value={sortMode}
            aria-label="Sort regulations"
            onChange={(event) => setSortMode(event.currentTarget.value as FlowSortMode)}
          >
            <option value="step">Sort: step order</option>
            <option value="reward">Sort: reward</option>
            <option value="delay" disabled={!hasDelay}>
              Sort: delay
            </option>
            <option value="cut">Sort: rate cut</option>
            <option value="flights">Sort: flights</option>
            <option value="start">Sort: start time</option>
          </Select>
          <Select
            size="sm"
            value={groupMode}
            aria-label="Group regulations"
            onChange={(event) => setGroupMode(event.currentTarget.value as FlowGroupMode)}
          >
            <option value="none">No grouping</option>
            <option value="tv">Group: regulated TV</option>
            <option value="unit">Group: ACC / unit</option>
            <option value="hour">Group: start hour</option>
          </Select>
          <button
            type="button"
            onClick={() => setExpanded((current) => !current)}
            aria-pressed={expanded}
            className="flex h-8 items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 text-xs text-white/70 transition hover:border-white/20 hover:text-white"
            title={expanded ? "Show the cards in one scrolling row" : "Show all cards at once"}
          >
            {expanded ? <StretchHorizontal className="h-3.5 w-3.5" /> : <Rows3 className="h-3.5 w-3.5" />}
            {expanded ? "One row" : "Show all"}
          </button>
          {!expanded && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollBy(-1)}
                className="rounded-md border border-white/10 bg-white/5 p-1.5 text-white/60 transition hover:border-white/20 hover:text-white"
                aria-label="Scroll regulations left"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollBy(1)}
                className="rounded-md border border-white/10 bg-white/5 p-1.5 text-white/60 transition hover:border-white/20 hover:text-white"
                aria-label="Scroll regulations right"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4">
        {loading && rows.length === 0 ? (
          <div className="flex min-h-[96px] items-center justify-center rounded-xl border border-white/10 bg-black/25">
            <ShimmeringText text="Loading flow definitions…" className="text-sm text-white/60 font-normal" />
          </div>
        ) : error && rows.length === 0 ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 bg-black/25 px-4 py-5 text-sm text-white/60">
            No regulation flow definitions are available for this plan.
          </div>
        ) : (
          <div
            ref={scrollerRef}
            className={
              expanded
                ? "flex flex-col gap-4"
                : "flex items-stretch gap-4 overflow-x-auto pb-2 [scrollbar-color:rgba(255,255,255,0.25)_transparent] [scrollbar-width:thin]"
            }
          >
            {groups.map((group) => (
              <div key={group.key} className={expanded ? "min-w-0" : "flex shrink-0 flex-col"}>
                {groupMode !== "none" && (
                  <div className="mb-2 flex items-baseline gap-2 border-l-2 border-sky-400/50 pl-2 text-[11px] text-white/50">
                    <span className="text-xs font-semibold text-white/85">{group.label}</span>
                    <span>
                      {group.cards.length} regulation{group.cards.length === 1 ? "" : "s"} ·{" "}
                      {countFormat.format(group.flightCount)} flights
                      {group.delayMinutes !== null && ` · ${countFormat.format(group.delayMinutes)} min`}
                      {group.reward !== null && ` · reward ${formatSigned(group.reward)}`}
                    </span>
                  </div>
                )}
                <div
                  className={
                    expanded
                      ? "grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(270px,1fr))]"
                      : "flex flex-1 items-stretch gap-3"
                  }
                >
                  {group.cards.map((card) => (
                    <div key={card.key} className={expanded ? "min-w-0" : "w-[280px] shrink-0"}>
                      <FlowCard card={card} selected={card.key === selectedKey} onSelect={onSelect} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
