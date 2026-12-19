"use client";

import { Activity, Ban, ChevronDown, Eye, Layers, Link2, Pencil, Undo2, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import PanelCloseButton from "@/components/PanelCloseButton";
import SlotCharts from "@/components/dynamic-rad/SlotCharts";
import { FlightsButton } from "@/components/dynamic-rad/flightMarks";
import { RuleShapeButton } from "@/components/dynamic-rad/ruleShapeMarks";
import { BUTTON, FLIGHTS_ICON, GROUP_ICONS, IconText, MUTED, NM_ICON, PANEL, Problem, RULES_ICON, SearchBox, Segmented, Select, Waiting } from "@/components/dynamic-rad/ui";
import {
  basketKey,
  EDIT_LABELS,
  formatCount,
  formatLevels,
  formatNm,
  kindGroup,
  KIND_LABELS,
  type BasketItem,
  type ComponentDetail,
  type RadComponent,
  type RuleShare,
  type SectorCounts,
} from "@/lib/dynamicRad";

const PAGE = 40;

type Props = {
  /** The plan whose shares are shown. */
  plan: string;
  item: RadComponent;
  /** Null while it is loading. */
  detail: ComponentDetail | null;
  error: string | null;
  onRetry: () => void;
  totalNm: number;
  countsReady: boolean;
  basket: BasketItem[];
  editable: (annex: string) => boolean;
  onClose: () => void;
  onEdit: (ruleId: string) => void;
  onCancelRule: (rule: RuleShare) => void;
  onUndo: (key: string) => void;
};

/** One place: its part of the extra miles, all its rules, and for an airspace the nine complexity counts. */
export default function ComponentDetailPanel(props: Props) {
  const { plan, item, detail, error, onRetry, totalNm, countsReady, onClose } = props;
  const [tab, setTab] = useState<"rules" | "complexity">("rules");
  const area = item.kind === "area";
  const shown = area ? tab : "rules";
  const KindIcon = GROUP_ICONS[kindGroup(item.kind)];
  return (
    <section className={`${PANEL} p-4`} aria-label={`Details of ${item.name}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <KindIcon aria-hidden="true" className="h-5 w-5 shrink-0 text-white/70" />
            <span className="truncate">{item.name}</span>
          </h2>
          <p className={`text-xs ${MUTED}`}>
            {KIND_LABELS[item.kind]}
            {item.name !== item.label && ` ${item.label}`}
            {area && `, ${formatLevels(item.min_fl, item.max_fl)}`}
          </p>
          {item.also.length > 0 && (
            <p className={`mt-0.5 line-clamp-2 text-[11px] ${MUTED}`} title={item.also.join(", ")}>
              Same outline, shown together: {item.also.join(", ")}
            </p>
          )}
        </div>
        <PanelCloseButton onClick={onClose} title="Close details" />
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2">
        <Tile icon={NM_ICON} label="Extra miles" value={`${formatNm(item.nm)} NM`} note={totalNm ? `${((100 * item.nm) / totalNm).toFixed(1)}% of all` : ""} />
        <Tile
          icon={FLIGHTS_ICON}
          label="Flights"
          value={<FlightsButton compact target={{ plan, componentId: item.id, label: item.name }} count={item.flights} className="!px-2" />}
          note="made longer; click for the map"
        />
        <Tile icon={RULES_ICON} label="Rules" value={formatCount(item.rules)} note="with a share" />
      </dl>
      {area && (
        <div className="mt-3">
          <Segmented
            label="Details"
            value={tab}
            onChange={setTab}
            options={[
              { value: "rules", label: "Rules", icon: RULES_ICON },
              { value: "complexity", label: "Complexity", icon: Activity },
            ]}
          />
        </div>
      )}
      <div className="mt-3">
        {error ? (
          <Problem onRetry={onRetry}>{error}</Problem>
        ) : !detail ? (
          <p className="py-6 text-center text-sm">
            <Waiting>{`Loading the rules of ${item.name}…`}</Waiting>
          </p>
        ) : shown === "rules" ? (
          <RuleShares key={detail.id} {...props} rules={detail.rule_list} />
        ) : (
          <Complexity key={detail.id} detail={detail} countsReady={countsReady} />
        )}
      </div>
    </section>
  );
}

function Tile({ icon, label, value, note }: { icon: LucideIcon; label: string; value: ReactNode; note: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-2">
      <dt className={`text-[11px] ${MUTED}`}>
        <IconText icon={icon}>{label}</IconText>
      </dt>
      <dd className="text-base font-semibold">{value}</dd>
      <dd className={`text-[11px] ${MUTED}`}>{note}</dd>
    </div>
  );
}

function RuleShares({
  plan,
  rules,
  basket,
  editable,
  onEdit,
  onCancelRule,
  onUndo,
}: { rules: RuleShare[] } & Pick<Props, "plan" | "basket" | "editable" | "onEdit" | "onCancelRule" | "onUndo">) {
  const [text, setText] = useState("");
  const [sort, setSort] = useState<"nm" | "alone_nm" | "flights">("nm");
  const [limit, setLimit] = useState(PAGE);
  const found = useMemo(() => {
    const words = text.trim().toUpperCase().split(/\s+/).filter(Boolean);
    return rules
      .filter((rule) => words.every((word) => `${rule.rule} ${rule.annex} ${rule.text}`.toUpperCase().includes(word)))
      .sort((a, b) => b[sort] - a[sort] || a.rule.localeCompare(b.rule));
  }, [rules, sort, text]);
  const edits = new Map(basket.map((item) => [item.key, item]));
  const largest = Math.max(1e-9, ...rules.map((rule) => rule.nm));
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <SearchBox value={text} onChange={setText} placeholder="Search these rules" />
        </div>
        <Select
          label="Order"
          value={sort}
          onChange={setSort}
          options={[
            { value: "nm", label: "Share" },
            { value: "alone_nm", label: "Saved alone" },
            { value: "flights", label: "Flights" },
          ]}
        />
      </div>
      <p className={`text-[11px] ${MUTED}`}>
        The share splits the extra miles of each flight over the rules that hold it back together. &quot;Alone&quot; is what
        goes away when only this rule is cancelled. Both are estimates; compute an edit to see its effect.
      </p>
      <ul className="divide-y divide-white/10">
        {found.slice(0, limit).map((rule) => {
          const edit = edits.get(basketKey(rule.annex, rule.rule_id));
          return (
            <li key={rule.rule} className="py-2">
              <div className="flex items-baseline gap-2">
                <button
                  type="button"
                  onClick={() => onEdit(rule.rule_id)}
                  className="min-w-0 truncate font-mono text-xs font-semibold hover:underline"
                >
                  {rule.rule}
                </button>
                <span className={`shrink-0 text-[11px] ${MUTED}`}>{rule.annex}</span>
                <RuleShapeButton rule={rule.rule} />
                {edit && (
                  <span className={`shrink-0 rounded-full border border-amber-300/50 px-1.5 text-[10px] text-amber-100 ${edit.enabled ? "" : "opacity-50"}`}>
                    {EDIT_LABELS[edit.op]}
                    {!edit.enabled && ", off"}
                  </span>
                )}
                <IconText icon={NM_ICON} title="Share of the extra miles" className="ml-auto shrink-0 text-sm font-medium tabular-nums">
                  {formatNm(rule.nm)} NM
                </IconText>
              </div>
              <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                <div className="h-full rounded-full bg-[#338ced]" style={{ width: `${(100 * rule.nm) / largest}%` }} />
              </div>
              <p className="mt-1 line-clamp-3 text-xs text-white/75" title={rule.text}>
                {rule.text || "(no text)"}
              </p>
              {rule.partners.length > 0 && (
                <p className={`mt-1 text-[11px] ${MUTED}`}>
                  <Link2 aria-hidden="true" className="mr-1 inline h-3 w-3" />
                  Often holds flights back together with{" "}
                  {rule.partners.slice(0, 3).map(([partner, part], i) => (
                    <span key={partner}>
                      {i > 0 && ", "}
                      <span className="font-mono text-white/80">{partner}</span> ({Math.round(100 * part)}% of its share)
                    </span>
                  ))}
                </p>
              )}
              <div className="mt-1.5 flex items-center gap-1.5">
                <span className={`flex flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums ${MUTED}`}>
                  <IconText icon={NM_ICON} title="Goes away when only this rule is cancelled">{formatNm(rule.alone_nm)} NM alone</IconText>
                  <FlightsButton target={{ plan, rule: rule.rule, label: rule.rule }} count={rule.flights} />
                </span>
                {edit ? (
                  <button type="button" className={BUTTON} onClick={() => onUndo(edit.key)}>
                    <Undo2 aria-hidden="true" className="h-3.5 w-3.5" />
                    Undo
                  </button>
                ) : (
                  editable(rule.annex) && (
                    <button type="button" className={BUTTON} onClick={() => onCancelRule(rule)}>
                      <Ban aria-hidden="true" className="h-3.5 w-3.5" />
                      Cancel rule
                    </button>
                  )
                )}
                <button type="button" className={BUTTON} onClick={() => onEdit(rule.rule_id)}>
                  {editable(rule.annex) ? <Pencil aria-hidden="true" className="h-3.5 w-3.5" /> : <Eye aria-hidden="true" className="h-3.5 w-3.5" />}
                  {editable(rule.annex) ? "Edit" : "View"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {!found.length && <p className={`py-4 text-center text-sm ${MUTED}`}>No rule matches.</p>}
      {found.length > limit && (
        <button type="button" className={`${BUTTON} w-full`} onClick={() => setLimit(limit + PAGE)}>
          <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          Show {Math.min(PAGE, found.length - limit)} more
        </button>
      )}
    </div>
  );
}

const ALL = "*";

/** The counts of all sectors added up, slot by slot. Open sectors do not overlap, so no aircraft is counted twice. */
function together(sectors: SectorCounts[], slots: number, metrics: number): SectorCounts {
  const add = (pick: (sector: SectorCounts) => number[][] | undefined) =>
    Array.from({ length: slots }, (_, slot) =>
      Array.from({ length: metrics }, (_, m) => sectors.reduce((sum, sector) => sum + (pick(sector)?.[slot]?.[m] ?? 0), 0)),
    );
  const compared = sectors.some((sector) => sector.edited);
  return {
    sector_id: ALL,
    open_samples: Array.from({ length: slots }, (_, slot) => Math.max(0, ...sectors.map((sector) => sector.open_samples[slot]))),
    base: add((sector) => sector.base),
    edited: compared ? add((sector) => sector.edited ?? sector.base) : undefined,
    min_fl: null,
    max_fl: null,
  };
}

function Complexity({ detail, countsReady }: { detail: ComponentDetail; countsReady: boolean }) {
  const [chosen, setChosen] = useState(ALL);
  const [metric, setMetric] = useState("0");
  const [text, setText] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const data = detail.complexity;
  const all = useMemo(() => data && together(data.sectors, data.slots.length, data.metrics.length), [data]);
  const m = Number(metric);
  const rows = useMemo(() => {
    const sum = (counts: number[][] | undefined) => (counts ?? []).reduce((total, slot) => total + slot[m], 0);
    return (data?.sectors ?? [])
      .map((sector) => ({ sector, count: sum(sector.edited ?? sector.base), was: sum(sector.base) }))
      .sort((a, b) => b.count - a.count || a.sector.sector_id.localeCompare(b.sector.sector_id));
  }, [data, m]);
  useEffect(() => setChosen(ALL), [detail.id]);

  if (!data || !all) {
    return (
      <p className={`py-4 text-sm ${MUTED}`}>
        {countsReady ? "There are no complexity counts for this airspace." : "The complexity counts of this plan have not been made yet."}
      </p>
    );
  }
  if (!data.sectors.length) {
    return <p className={`py-4 text-sm ${MUTED}`}>No collapsed sector of this day overlaps the airspace.</p>;
  }
  const shown = chosen === ALL ? all : (data.sectors.find((sector) => sector.sector_id === chosen) ?? all);
  const found = rows.filter(({ sector }) => sector.sector_id.toUpperCase().includes(text.trim().toUpperCase()));
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {chosen === ALL ? `All ${data.sectors.length} sectors of the airspace` : `Sector ${chosen}`}
        </h3>
        {chosen !== ALL && (
          <button type="button" className={`${BUTTON} !py-0.5`} onClick={() => setChosen(ALL)}>
            <Layers aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            All sectors
          </button>
        )}
      </div>
      <SlotCharts metrics={data.metrics} slots={data.slots} base={shown.base} edited={shown.edited} open={shown.open_samples} />
      <p className={`text-[11px] ${MUTED}`}>
        Every 2 minutes the aircraft in each open sector are counted; a number adds these up. Every chart has its own scale.
        Collapsed sectors with at least a tenth of their area in the airspace are included in full.
      </p>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <SearchBox value={text} onChange={setText} placeholder="Search sectors" />
        </div>
        <Select
          label="Count shown in the list"
          value={metric}
          onChange={setMetric}
          options={data.metrics.map((item, i) => ({ value: String(i), label: item.short }))}
        />
      </div>
      <ul className="divide-y divide-white/10">
        {found.slice(0, limit).map(({ sector, count, was }) => (
          <li key={sector.sector_id}>
            <button
              type="button"
              aria-pressed={sector.sector_id === chosen}
              onClick={() => setChosen(sector.sector_id === chosen ? ALL : sector.sector_id)}
              className={`flex w-full items-baseline gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-white/10 ${
                sector.sector_id === chosen ? "bg-white/15" : ""
              }`}
            >
              <span className="font-mono font-semibold">{sector.sector_id}</span>
              <span className={`min-w-0 flex-1 truncate ${MUTED}`}>
                {formatLevels(sector.min_fl, sector.max_fl)}
                {sector.inside !== undefined && `, ${Math.round(100 * sector.inside)}% inside`}
              </span>
              <span className="tabular-nums">
                {count !== was && <span className={MUTED}>{formatCount(was)} → </span>}
                {formatCount(count)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {found.length > limit && (
        <button type="button" className={`${BUTTON} w-full`} onClick={() => setLimit(limit + PAGE)}>
          <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          Show {Math.min(PAGE, found.length - limit)} more
        </button>
      )}
    </div>
  );
}
