"use client";

import { Check, Clock, Pencil, Trash2, Undo2 } from "lucide-react";
import { useState } from "react";

import { RuleShapeButton } from "@/components/dynamic-rad/ruleShapeMarks";
import { BUTTON, FIELD, MUTED, Switch } from "@/components/dynamic-rad/ui";
import { directiveOf, directiveProblem, editOf, FLOW_LABELS, flowWords, isChanged, namesOf, type Directive, type DirectiveBasketItem, type FlowField } from "@/lib/directives";
import type { RuleEdit } from "@/lib/dynamicRad";

type Props = {
  item: DirectiveBasketItem;
  onToggle: () => void;
  onChange: (edit: RuleEdit) => void;
  onDelete: () => void;
};

/** One free reroute directive in the basket: the closed airspace, the flow and the time, each of which can be changed. */
export default function DirectiveItem({ item, onToggle, onChange, onDelete }: Props) {
  const [editing, setEditing] = useState(false);
  const directive = directiveOf(item.edit);
  const name = directive?.areas.join(", ") ?? item.id;
  const changed = isChanged(item);
  return (
    <li className="py-2.5">
      <div className="flex items-start gap-2">
        <Switch on={item.enabled} onChange={onToggle} label={`${item.enabled ? "Turn off" : "Turn on"} the closure of ${name}`} />
        <div className={`min-w-0 flex-1 text-xs ${item.enabled ? "" : "opacity-50"}`}>
          <p className="flex items-center gap-1.5 text-sm">
            <span className="truncate font-mono font-semibold" title={item.id}>
              {name}
            </span>
            <RuleShapeButton rule={item.id} />
            {changed && <span className="rounded-full bg-amber-400/20 px-2 text-[11px] text-amber-100">changed</span>}
          </p>
          {directive ? (
            <>
              <p className="mt-1 flex items-center gap-1.5 tabular-nums">
                <Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-white/60" />
                Closed {directive.start} to {directive.end} UTC
              </p>
              <p className={`mt-1 line-clamp-2 break-words ${MUTED}`} title={flowWords(directive)}>
                For traffic: {flowWords(directive)}
              </p>
            </>
          ) : (
            <p className={`mt-1 ${MUTED}`}>This rule has a form that cannot be changed here. It is used as it is.</p>
          )}
        </div>
        {directive && (
          <button
            type="button"
            aria-expanded={editing}
            title={`Change the closure of ${name}`}
            aria-label={`Change the closure of ${name}`}
            onClick={() => setEditing(!editing)}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <Pencil className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          title={`Take ${name} out of the basket`}
          aria-label={`Take ${name} out of the basket`}
          onClick={onDelete}
          className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      {editing && directive && (
        <DirectiveForm
          key={JSON.stringify(item.edit.fields)}
          directive={directive}
          onCancel={() => setEditing(false)}
          onApply={(next) => {
            onChange(editOf(item.edit, next));
            setEditing(false);
          }}
          onRestore={
            changed
              ? () => {
                  onChange(item.original);
                  setEditing(false);
                }
              : null
          }
        />
      )}
    </li>
  );
}

const FLOW_HINTS: Record<FlowField, string> = {
  dep: "Airports: LGAV, LG* or a RAD group",
  arr: "Airports: EGLL, EG* or a RAD group",
  via: "Airspaces or points on the way",
  notDep: "Airports left out",
  notArr: "Airports left out",
};

type FormProps = { directive: Directive; onApply: (directive: Directive) => void; onCancel: () => void; onRestore: (() => void) | null };

export function DirectiveForm({ directive, onApply, onCancel, onRestore }: FormProps) {
  const [areas, setAreas] = useState(directive.areas.join(", "));
  const [start, setStart] = useState(directive.start);
  const [end, setEnd] = useState(directive.end);
  const [text, setText] = useState(directive.flowText);
  const [flow, setFlow] = useState(() =>
    directive.flow ? (Object.fromEntries(Object.entries(directive.flow).map(([key, names]) => [key, names.join(", ")])) as Record<FlowField, string>) : null,
  );
  const next: Directive = {
    ...directive,
    areas: namesOf(areas),
    start,
    end,
    flowText: text,
    flow: flow && (Object.fromEntries(Object.entries(flow).map(([key, value]) => [key, namesOf(value)])) as Directive["flow"]),
  };
  const problem = directiveProblem(next);
  const line = (label: string, value: string, onValue: (value: string) => void, hint: string) => (
    <label key={label} className="block">
      <span className={`mb-0.5 block ${MUTED}`}>{label}</span>
      <input type="text" value={value} placeholder={hint} onChange={(event) => onValue(event.target.value)} className={`${FIELD} w-full font-mono text-xs`} />
    </label>
  );
  return (
    <form
      className="mt-2 space-y-2 rounded-lg border border-white/15 bg-white/5 p-3 text-xs"
      onSubmit={(event) => {
        event.preventDefault();
        if (!problem) onApply(next);
      }}
    >
      {line("Closed airspace", areas, setAreas, "EDUUNTM3C")}
      <div className="grid grid-cols-2 gap-2">
        {line("Closed from (UTC)", start, setStart, "HH:MM")}
        {line("until", end, setEnd, "HH:MM")}
      </div>
      {flow ? (
        (Object.keys(FLOW_LABELS) as FlowField[]).map((field) => line(FLOW_LABELS[field], flow[field], (value) => setFlow({ ...flow, [field]: value }), FLOW_HINTS[field]))
      ) : (
        <label className="block">
          <span className={`mb-0.5 block ${MUTED}`}>For this traffic, in the wording of the RAD</span>
          <textarea value={text} rows={3} onChange={(event) => setText(event.target.value)} className={`${FIELD} w-full font-mono text-xs`} />
        </label>
      )}
      {problem && <p className="text-amber-200">{problem}</p>}
      <div className="flex flex-wrap gap-1.5">
        <button type="submit" className={BUTTON} disabled={!!problem}>
          <Check aria-hidden="true" className="h-3.5 w-3.5" />
          Apply
        </button>
        <button type="button" className={BUTTON} onClick={onCancel}>
          Cancel
        </button>
        {onRestore && (
          <button type="button" className={BUTTON} onClick={onRestore}>
            <Undo2 aria-hidden="true" className="h-3.5 w-3.5" />
            Back to the original
          </button>
        )}
      </div>
    </form>
  );
}
