"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";

import { ALWAYS_DRAWN, GROUP_COLORS } from "@/components/dynamic-rad/DynamicRadCanvas";
import { BUTTON, FLIGHTS_ICON, GROUP_ICONS, IconText, MUTED, NM_ICON, RULES_ICON, SearchBox } from "@/components/dynamic-rad/ui";
import {
  formatCount,
  formatNm,
  kindGroup,
  KIND_LABELS,
  type ComponentTotals,
  type KindGroup,
  type PlaceFilter,
  type RadComponent,
} from "@/lib/dynamicRad";

const PAGE = 60;
const GROUPS: { key: KindGroup; label: string }[] = [
  { key: "area", label: "Airspaces" },
  { key: "route", label: "Waypoints and segments" },
  { key: "aerodrome", label: "Aerodromes" },
];

type Props = {
  totals: ComponentTotals;
  /** The places that pass the filter, largest share first; the same ones are on the map. */
  shown: RadComponent[];
  total: number;
  filter: PlaceFilter;
  onFilter: (filter: PlaceFilter) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
};

/** The circles of the map as a list, with the filters that also apply to the map. */
export default function PlacesPanel({ totals, shown, total, filter, onFilter, selectedId, onSelect }: Props) {
  const [limit, setLimit] = useState(PAGE);
  const largest = shown[0]?.nm ?? 0;
  return (
    <div className="space-y-3">
      <SearchBox
        value={filter.text}
        onChange={(text) => onFilter({ ...filter, text })}
        placeholder="Search places or their top rules"
      />
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kinds of places on the map">
        {GROUPS.map((group) => {
          const on = filter.groups[group.key];
          const Icon = GROUP_ICONS[group.key];
          return (
            <button
              key={group.key}
              type="button"
              aria-pressed={on}
              onClick={() => onFilter({ ...filter, groups: { ...filter.groups, [group.key]: !on } })}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                on ? "border-white/40 bg-white/15 text-white" : "border-white/15 text-white/50 hover:text-white"
              }`}
            >
              <Icon
                aria-hidden="true"
                className="h-3.5 w-3.5"
                style={{ color: GROUP_COLORS[group.key], fill: on ? GROUP_COLORS[group.key] : "none", fillOpacity: 0.35 }}
              />
              {group.label}
            </button>
          );
        })}
      </div>
      <p className={`text-xs ${MUTED}`}>
        {shown.length === total ? `${formatCount(total)} places` : `${formatCount(shown.length)} of ${formatCount(total)} places`}. The
        area of a circle stands for the extra miles that its rules cause.
        {shown.length > ALWAYS_DRAWN && " Small ones appear on the map as you zoom in."}
      </p>
      <ul className="divide-y divide-white/10">
        {shown.slice(0, limit).map((item) => {
          const Icon = GROUP_ICONS[kindGroup(item.kind)];
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onSelect(item.id)}
                aria-pressed={item.id === selectedId}
                className={`w-full rounded-lg px-2 py-2 text-left transition-colors hover:bg-white/10 ${
                  item.id === selectedId ? "bg-white/15" : ""
                }`}
              >
                <div className="flex items-baseline gap-2">
                  <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0 self-center" style={{ color: GROUP_COLORS[kindGroup(item.kind)] }} />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.name}</span>
                  <IconText icon={NM_ICON} title="Extra miles" className="shrink-0 text-sm tabular-nums">{formatNm(item.nm)} NM</IconText>
                </div>
                <div className={`mt-0.5 flex items-center gap-2.5 pl-[22px] text-[11px] ${MUTED}`}>
                  <span className="min-w-0 flex-1 truncate">
                    {KIND_LABELS[item.kind]}
                    {item.name !== item.label && ` ${item.label}`}
                  </span>
                  <IconText icon={RULES_ICON} className="shrink-0 tabular-nums">
                    {formatCount(item.rules)} {item.rules === 1 ? "rule" : "rules"}
                  </IconText>
                  <IconText icon={FLIGHTS_ICON} className="shrink-0 tabular-nums">
                    {formatCount(item.flights)} {item.flights === 1 ? "flight" : "flights"}
                  </IconText>
                </div>
                <div className="ml-[22px] mt-1 h-1 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${largest ? (100 * item.nm) / largest : 0}%`, backgroundColor: GROUP_COLORS[kindGroup(item.kind)] }}
                  />
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      {!shown.length && <p className={`py-4 text-center text-sm ${MUTED}`}>No place matches.</p>}
      {shown.length > limit && (
        <button type="button" className={`${BUTTON} w-full`} onClick={() => setLimit(limit + PAGE)}>
          <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          Show {Math.min(PAGE, shown.length - limit)} more
        </button>
      )}
      {totals.unplaced_rules > 0 && (
        <p className={`text-[11px] ${MUTED}`}>
          {formatCount(totals.unplaced_rules)} rules ({formatNm(totals.unplaced_nm)} NM) name no place that can be drawn. Find them
          under RAD rules.
        </p>
      )}
    </div>
  );
}
