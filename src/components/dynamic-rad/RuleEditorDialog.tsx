"use client";

import { Ban, Copy, RotateCcw, ShoppingBasket, Undo2, X } from "lucide-react";
import { useEffect, useState } from "react";

import ModalDialog from "@/components/ModalDialog";
import { FlightsButton } from "@/components/dynamic-rad/flightMarks";
import { RuleShapeButton } from "@/components/dynamic-rad/ruleShapeMarks";
import { BUTTON, FIELD, IconText, MUTED, NM_ICON, Notes, PRIMARY, Problem, Select, Waiting } from "@/components/dynamic-rad/ui";
import { errorText } from "@/components/dynamic-rad/useRadJob";
import {
  basketKey,
  cellText,
  changedFields,
  COLUMN_EXAMPLES,
  dynamicRadApi,
  DynamicRadError,
  formatNm,
  idColumn,
  workbookValues,
  type BasketItem,
  type EditableAnnex,
  type RuleColumn,
  type RuleDetail,
} from "@/lib/dynamicRad";

const LONG = new Set(["utilization", "condition", "arr_fpl_option", "dep_fpl_options", "time_applicability", "time_availability"]);

/** What the dialog opens with: a rule of the workbook, a new rule, or a new rule of the basket. */
export type EditorTarget = { mode: "rule"; ruleId: string } | { mode: "new"; item?: BasketItem };

type Props = {
  plan: string;
  target: EditorTarget | null;
  annexes: EditableAnnex[];
  basket: BasketItem[];
  onClose: () => void;
  onSave: (item: BasketItem) => void;
  onRemoveEdit: (key: string) => void;
};

export default function RuleEditorDialog(props: Props) {
  const { target } = props;
  const [copy, setCopy] = useState<BasketItem | null>(null);
  useEffect(() => setCopy(null), [target]);
  if (!target) return null;
  if (copy) return <NewRule {...props} key="copy" start={copy} />;
  if (target.mode === "new") return <NewRule {...props} key={target.item?.key ?? "new"} start={target.item} />;
  return <WorkbookRule {...props} key={target.ruleId} ruleId={target.ruleId} onCopy={setCopy} />;
}

function Columns({
  columns,
  draft,
  onChange,
  original,
  differing = [],
  examples = false,
}: {
  columns: RuleColumn[];
  draft: Record<string, string>;
  onChange: (key: string, value: string) => void;
  original?: Record<string, string>;
  differing?: string[];
  examples?: boolean;
}) {
  return (
    <div className="space-y-3">
      {columns.map(({ key, label }) => {
        const value = draft[key] ?? "";
        const changed = original !== undefined && value.trim() !== (original[key] ?? "").trim();
        const common = {
          id: `rad-field-${key}`,
          value,
          placeholder: differing.includes(key)
            ? "The rows of this rule differ; text here replaces all of them"
            : examples && COLUMN_EXAMPLES[key]
              ? `e.g. ${COLUMN_EXAMPLES[key]}`
              : "",
          className: `${FIELD} ${changed ? "!border-amber-300/70" : ""}`,
        };
        return (
          <div key={key}>
            <div className="mb-1 flex items-baseline justify-between gap-2">
              <label htmlFor={common.id} className="text-xs font-medium text-white/80">
                {label}
                {changed && <span className="ml-2 text-amber-200">edited</span>}
              </label>
              {changed && original && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-[11px] text-white/70 underline underline-offset-2 hover:text-white"
                  onClick={() => onChange(key, original[key] ?? "")}
                >
                  <Undo2 aria-hidden="true" className="h-3 w-3" />
                  Put back
                </button>
              )}
            </div>
            {LONG.has(key) ? (
              <textarea
                {...common}
                rows={Math.min(8, Math.max(2, value.split("\n").length, Math.ceil(value.length / 90)))}
                onChange={(event) => onChange(key, event.target.value)}
              />
            ) : (
              <input {...common} onChange={(event) => onChange(key, event.target.value)} />
            )}
            {changed && original && (original[key] || differing.includes(key)) && (
              <p className={`mt-1 whitespace-pre-wrap text-[11px] ${MUTED}`}>
                Before: {differing.includes(key) ? "different in each row" : original[key]}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function WorkbookRule({
  plan,
  ruleId,
  basket,
  onClose,
  onSave,
  onRemoveEdit,
  onCopy,
}: Props & { ruleId: string; onCopy: (item: BasketItem) => void }) {
  const [rule, setRule] = useState<RuleDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState<Record<string, string>>({});

  useEffect(() => {
    const abort = new AbortController();
    setError(null);
    dynamicRadApi
      .rule(plan, ruleId, abort.signal)
      .then((found) => {
        const { values } = workbookValues(found.records, found.columns);
        const edit = basket.find((item) => item.key === basketKey(found.annex, found.rule_id));
        setRule(found);
        setDraft({ ...values, ...(edit?.op === "change" ? edit.fields : {}) });
      })
      .catch((reason) => {
        if (!abort.signal.aborted) setError(errorText(reason));
      });
    return () => abort.abort();
    // the basket counts as it was when the dialog opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, plan, ruleId]);

  const { values, differing } = rule ? workbookValues(rule.records, rule.columns) : { values: {}, differing: [] };
  const edit = rule && basket.find((item) => item.key === basketKey(rule.annex, rule.rule_id));
  const fields = changedFields(values, draft);
  const changed = Object.keys(fields).length > 0;
  const item = (op: BasketItem["op"], own: Record<string, string>): BasketItem => ({
    key: basketKey(rule!.annex, rule!.rule_id),
    op,
    annex: rule!.annex,
    ruleId: rule!.rule_id,
    enabled: true,
    fields: own,
    original: Object.fromEntries(
      Object.keys(own).map((key) => [key, differing.includes(key) ? "(different in each row)" : (values[key] ?? "")]),
    ),
    text: rule!.text,
    place: rule!.place?.label ?? "",
    nm: rule!.nm,
    flights: rule!.flights,
  });

  return (
    <ModalDialog
      open
      onClose={onClose}
      title={<span className="font-mono">{ruleId}</span>}
      description={
        rule && (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{`${rule.annex_name}${rule.place ? `, ${rule.place.label}` : ""}.`}</span>
            {/* the dialog covers the map, so it closes when the rule is drawn there */}
            <RuleShapeButton rule={rule.rule_id} onToggled={onClose} />
            {rule.flights ? (
              <>
                <IconText icon={NM_ICON}>{formatNm(rule.nm)} NM extra for</IconText>
                {/* the dialog covers the map, so it closes when the flights are put there */}
                <FlightsButton target={{ plan, rule: rule.rule_id, label: rule.rule_id }} count={rule.flights} onToggled={onClose} />
                <span>in this plan.</span>
              </>
            ) : (
              <span>No share of the extra miles in this plan.</span>
            )}
          </span>
        )
      }
      width="w-[min(760px,95vw)]"
      height="h-auto max-h-[90vh]"
    >
      <div className="space-y-4 p-6">
        {error && <Problem onRetry={() => setAttempt(attempt + 1)}>{error}</Problem>}
        {!rule && !error && (
          <p className="text-sm">
            <Waiting>Loading the rule…</Waiting>
          </p>
        )}
        {rule && (
          <>
            {edit?.op === "remove" && <Notes items={["This rule is cancelled in the edit basket. Saving a change here replaces that."]} />}
            {!rule.editable && <Notes items={["Rules of this annex cannot be edited here: the planner reads them as fixed data."]} />}
            {rule.records.length > 1 && (
              <p className={`text-xs ${MUTED}`}>
                The workbook has {rule.records.length} rows with this id. A change or a cancellation applies to all of them.
              </p>
            )}
            {rule.editable ? (
              <Columns
                columns={rule.columns}
                draft={draft}
                original={values}
                differing={differing}
                onChange={(key, value) => setDraft({ ...draft, [key]: value })}
              />
            ) : (
              <p className="whitespace-pre-wrap text-sm">{rule.text}</p>
            )}
            <details className="text-xs">
              <summary className="cursor-pointer text-white/70 hover:text-white">All columns of the workbook</summary>
              {rule.records.map((record, i) => (
                <dl key={i} className="mt-2 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 rounded-lg border border-white/10 p-3">
                  {Object.entries(record)
                    .filter(([, value]) => cellText(value) !== "")
                    .map(([key, value]) => (
                      <div key={key} className="contents">
                        <dt className={MUTED}>{key}</dt>
                        <dd className="min-w-0 whitespace-pre-wrap break-words">{cellText(value)}</dd>
                      </div>
                    ))}
                </dl>
              ))}
            </details>
            {rule.editable && (
              <div className="flex flex-wrap items-center gap-2 border-t border-white/15 pt-4">
                <button type="button" className={BUTTON} onClick={() => onSave(item("remove", {}))} disabled={edit?.op === "remove"}>
                  <Ban aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  Cancel this rule
                </button>
                <button
                  type="button"
                  className={BUTTON}
                  onClick={() => onCopy({ ...item("add", draft), key: "", ruleId: "", original: {}, nm: 0, flights: 0 })}
                >
                  <Copy aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  Copy as a new rule
                </button>
                {edit && (
                  <button
                    type="button"
                    className={BUTTON}
                    onClick={() => {
                      onRemoveEdit(edit.key);
                      onClose();
                    }}
                  >
                    <RotateCcw aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    Reset to the workbook
                  </button>
                )}
                <span className="flex-1" />
                <button type="button" className={PRIMARY} disabled={!changed} onClick={() => onSave(item("change", fields))}>
                  <ShoppingBasket aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  Put change in basket
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </ModalDialog>
  );
}

function NewRule({ plan, annexes, basket, start, onClose, onSave, onRemoveEdit }: Props & { start?: BasketItem }) {
  const [annex, setAnnex] = useState(start?.annex ?? annexes[0]?.key ?? "");
  const [ruleId, setRuleId] = useState(start?.ruleId ?? "");
  const [draft, setDraft] = useState<Record<string, string>>(start?.fields ?? {});
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const columns = annexes.find((item) => item.key === annex)?.columns ?? [];
  const id = ruleId.trim();
  const filled = columns.some(({ key }) => (draft[key] ?? "").trim());

  const save = async () => {
    const key = basketKey(annex, id);
    if (key !== start?.key && basket.some((item) => item.key === key)) {
      setError(`The basket already has an edit of ${id}.`);
      return;
    }
    setChecking(true);
    setError(null);
    try {
      await dynamicRadApi.rule(plan, id);
      setError(`The workbook already has a rule ${id}. Choose another id, or edit that rule.`);
      return;
    } catch (reason) {
      if (!(reason instanceof DynamicRadError && reason.status === 404)) {
        setError(errorText(reason));
        return;
      }
    } finally {
      setChecking(false);
    }
    if (start?.key && start.key !== key) onRemoveEdit(start.key);
    const fields = Object.fromEntries(
      columns.map(({ key: column }) => [column, (draft[column] ?? "").trim()]).filter(([column, value]) => value && column !== idColumn(annex)),
    );
    onSave({
      key,
      op: "add",
      annex,
      ruleId: id,
      enabled: start?.key ? start.enabled : true,
      fields,
      original: {},
      text: Object.values(fields).join(", "),
      place: "",
      nm: 0,
      flights: 0,
    });
  };

  return (
    <ModalDialog
      open
      onClose={onClose}
      title="New rule"
      description="Write it as it would stand in the RAD workbook. Before computing, you see whether the planner understood it."
      width="w-[min(760px,95vw)]"
      height="h-auto max-h-[90vh]"
    >
      <form
        className="space-y-4 p-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (id && filled && !checking) void save();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="mb-1 text-xs font-medium text-white/80">Annex</p>
            <Select
              label="Annex"
              value={annex}
              onChange={setAnnex}
              className="h-[34px] w-full"
              options={annexes.map((item) => ({ value: item.key, label: item.name }))}
            />
          </div>
          <div>
            <label htmlFor="rad-new-id" className="mb-1 block text-xs font-medium text-white/80">
              Rule id
            </label>
            <input id="rad-new-id" className={FIELD} value={ruleId} onChange={(event) => setRuleId(event.target.value)} />
          </div>
        </div>
        <Columns columns={columns} draft={draft} examples onChange={(key, value) => setDraft({ ...draft, [key]: value })} />
        {error && <Problem>{error}</Problem>}
        <div className="flex justify-end gap-2 border-t border-white/15 pt-4">
          <button type="button" className={BUTTON} onClick={onClose}>
            <X aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            Close
          </button>
          <button type="submit" className={PRIMARY} disabled={!id || !filled || checking}>
            <ShoppingBasket aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            {checking ? <Waiting>Checking the id…</Waiting> : "Put rule in basket"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
