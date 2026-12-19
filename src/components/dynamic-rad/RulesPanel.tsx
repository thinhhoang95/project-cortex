"use client";

import { Ban, ChevronDown, Eye, MapPin, MapPinOff, Pencil, Plus, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { FlightsButton } from "@/components/dynamic-rad/flightMarks";
import { RuleShapeButton } from "@/components/dynamic-rad/ruleShapeMarks";
import { BUTTON, IconText, MUTED, NM_ICON, Problem, RULES_ICON, SearchBox, Select, Waiting } from "@/components/dynamic-rad/ui";
import { errorText } from "@/components/dynamic-rad/useRadJob";
import {
  basketKey,
  dynamicRadApi,
  EDIT_LABELS,
  formatCount,
  formatNm,
  RULE_PAGE,
  type BasketItem,
  type RuleListItem,
  type RuleQuery,
  type RuleSearchResponse,
} from "@/lib/dynamicRad";

const DEBOUNCE_MS = 250;

type Props = {
  plan: string;
  basket: BasketItem[];
  onEdit: (ruleId: string) => void;
  onCancelRule: (rule: RuleListItem) => void;
  onUndo: (key: string) => void;
  onNew: () => void;
  onOpenPlace: (rule: RuleListItem) => void;
};

/** All rules of the RAD workbook, searchable, with their share of the extra miles in the base plan. */
export default function RulesPanel({ plan, basket, onEdit, onCancelRule, onUndo, onNew, onOpenPlace }: Props) {
  const [query, setQuery] = useState<RuleQuery>({ q: "", annex: "", withShare: false, sort: "nm" });
  const [found, setFound] = useState<RuleSearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);

  useEffect(() => {
    const abort = new AbortController();
    generation.current += 1;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const answer = await dynamicRadApi.rules(plan, query, 0, abort.signal);
        setFound(answer);
        setError(null);
      } catch (reason) {
        if (!abort.signal.aborted) setError(errorText(reason));
      } finally {
        if (!abort.signal.aborted) setLoading(false);
      }
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [attempt, plan, query]);

  const more = async () => {
    if (!found) return;
    const asked = generation.current;
    setLoading(true);
    try {
      const next = await dynamicRadApi.rules(plan, query, found.rules.length);
      if (asked === generation.current) setFound({ ...found, rules: [...found.rules, ...next.rules] });
    } catch (reason) {
      if (asked === generation.current) setError(errorText(reason));
    } finally {
      if (asked === generation.current) setLoading(false);
    }
  };

  const edits = new Map(basket.map((item) => [item.key, item]));
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <SearchBox
            value={query.q}
            onChange={(q) => setQuery({ ...query, q })}
            placeholder="Search rule id, place or text"
          />
        </div>
        <button type="button" className={BUTTON} onClick={onNew}>
          <Plus aria-hidden="true" className="h-3.5 w-3.5" />
          New rule
        </button>
      </div>
      <div className="flex gap-2">
        <Select
          label="Annex"
          value={query.annex}
          onChange={(annex) => setQuery({ ...query, annex })}
          className="flex-1"
          options={[
            { value: "", label: "All annexes" },
            ...(found?.annexes ?? []).map((annex) => ({ value: annex.key, label: `${annex.name} (${formatCount(annex.rules)})` })),
            ...(query.annex && !found?.annexes.some((annex) => annex.key === query.annex)
              ? [{ value: query.annex, label: `${query.annex} (0)` }]
              : []),
          ]}
        />
        <Select
          label="Order"
          value={query.sort}
          onChange={(sort) => setQuery({ ...query, sort })}
          options={[
            { value: "nm", label: "Extra miles" },
            { value: "flights", label: "Flights" },
            { value: "id", label: "Rule id" },
          ]}
        />
      </div>
      <label className="flex items-center gap-2 text-xs text-white/80">
        <input
          type="checkbox"
          checked={query.withShare}
          onChange={(event) => setQuery({ ...query, withShare: event.target.checked })}
        />
        Only rules that cause extra miles in this plan
      </label>
      {error && <Problem onRetry={() => setAttempt(attempt + 1)}>{error}</Problem>}
      <p className={`text-xs ${MUTED}`} aria-live="polite">
        {found ? (
          <IconText icon={RULES_ICON}>{`${formatCount(found.total)} ${found.total === 1 ? "rule" : "rules"}`}</IconText>
        ) : loading ? (
          <Waiting>Reading the RAD workbook…</Waiting>
        ) : (
          ""
        )}
      </p>
      <ul className={`divide-y divide-white/10 transition-opacity ${loading ? "opacity-60" : ""}`}>
        {found?.rules.map((rule) => (
          <RuleRow
            key={basketKey(rule.annex, rule.rule_id)}
            plan={plan}
            rule={rule}
            edit={edits.get(basketKey(rule.annex, rule.rule_id))}
            onEdit={onEdit}
            onCancelRule={onCancelRule}
            onUndo={onUndo}
            onOpenPlace={onOpenPlace}
          />
        ))}
      </ul>
      {found && found.rules.length < found.total && (
        <button type="button" className={`${BUTTON} w-full`} onClick={more} disabled={loading}>
          <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          Show {Math.min(RULE_PAGE, found.total - found.rules.length)} more
        </button>
      )}
    </div>
  );
}

function RuleRow({
  plan,
  rule,
  edit,
  onEdit,
  onCancelRule,
  onUndo,
  onOpenPlace,
}: {
  rule: RuleListItem;
  edit: BasketItem | undefined;
} & Pick<Props, "plan" | "onEdit" | "onCancelRule" | "onUndo" | "onOpenPlace">) {
  return (
    <li className="px-1 py-2.5">
      <div className="flex items-baseline gap-2">
        <button
          type="button"
          onClick={() => onEdit(rule.rule_id)}
          className="min-w-0 truncate font-mono text-xs font-semibold hover:underline"
          title={rule.editable ? "Open the rule" : "Open the rule (it cannot be edited here)"}
        >
          {rule.rule_id}
        </button>
        <span className={`shrink-0 text-[11px] ${MUTED}`}>{rule.annex}</span>
        <RuleShapeButton rule={rule.rule_id} />
        {edit && (
          <span className={`shrink-0 rounded-full border border-amber-300/50 px-1.5 text-[10px] text-amber-100 ${edit.enabled ? "" : "opacity-50"}`}>
            {EDIT_LABELS[edit.op]}
            {!edit.enabled && ", off"}
          </span>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-2 text-xs tabular-nums">
          {rule.flights ? (
            <>
              <IconText icon={NM_ICON} title="Extra miles">{formatNm(rule.nm)} NM</IconText>
              <FlightsButton compact target={{ plan, rule: rule.rule_id, label: rule.rule_id }} count={rule.flights} />
            </>
          ) : (
            <span className={MUTED}>no share</span>
          )}
        </span>
      </div>
      <p className="mt-1 line-clamp-2 text-xs text-white/75">{rule.text || "(no text)"}</p>
      <div className="mt-1.5 flex items-center gap-1.5">
        {rule.place ? (
          <button
            type="button"
            onClick={() => onOpenPlace(rule)}
            className="flex min-w-0 items-center gap-1 text-[11px] text-white/70 hover:text-white"
          >
            <MapPin aria-hidden="true" className="h-3 w-3 shrink-0" />
            <span className="truncate underline decoration-white/30 underline-offset-2">{rule.place.label}</span>
          </button>
        ) : (
          <IconText icon={MapPinOff} className={`text-[11px] ${MUTED}`}>no place on the map</IconText>
        )}
        <span className="flex-1" />
        {edit ? (
          <button type="button" className={BUTTON} onClick={() => onUndo(edit.key)}>
            <Undo2 aria-hidden="true" className="h-3.5 w-3.5" />
            Undo
          </button>
        ) : (
          rule.editable && (
            <button type="button" className={BUTTON} onClick={() => onCancelRule(rule)}>
              <Ban aria-hidden="true" className="h-3.5 w-3.5" />
              Cancel rule
            </button>
          )
        )}
        <button type="button" className={BUTTON} onClick={() => onEdit(rule.rule_id)}>
          {rule.editable ? <Pencil aria-hidden="true" className="h-3.5 w-3.5" /> : <Eye aria-hidden="true" className="h-3.5 w-3.5" />}
          {rule.editable ? "Edit" : "View"}
        </button>
      </div>
    </li>
  );
}
