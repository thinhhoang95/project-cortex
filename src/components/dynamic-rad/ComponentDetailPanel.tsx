"use client";

import { Activity, Ban, ChevronDown, Eye, Link2, Pencil, Undo2, type LucideIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import PanelCloseButton from "@/components/PanelCloseButton";
import SectorComplexity from "@/components/dynamic-rad/SectorComplexity";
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
          <SectorComplexity key={detail.id} data={detail.complexity} countsReady={countsReady} />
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
