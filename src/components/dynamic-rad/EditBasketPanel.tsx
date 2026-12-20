"use client";

import { Ban, ListChecks, LoaderCircle, Minus, Pencil, Plus, RotateCcw, ShoppingBasket, ToggleLeft, ToggleRight, Trash2, Undo2, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { FlightsButton } from "@/components/dynamic-rad/flightMarks";
import { RuleShapeButton } from "@/components/dynamic-rad/ruleShapeMarks";
import { BUTTON, IconText, MUTED, NM_ICON, PANEL, PRIMARY, Switch, Waiting } from "@/components/dynamic-rad/ui";
import { EDIT_LABELS, formatNm, type BasketItem, type EditableAnnex } from "@/lib/dynamicRad";

const EDIT_ICONS: Record<BasketItem["op"], LucideIcon> = { add: Plus, remove: Ban, change: Pencil };

type Props = {
  /** The base plan: the flights that a rule makes longer are those of this plan. */
  plan: string;
  items: BasketItem[];
  annexes: EditableAnnex[];
  minimized: boolean;
  onMinimize: (minimized: boolean) => void;
  onToggle: (key: string) => void;
  onToggleAll: (enabled: boolean) => void;
  onDelete: (key: string) => void;
  onEdit: (item: BasketItem) => void;
  onClear: () => void;
  /** Puts the basket back to the edits of the plan on the map; null when there is nothing to go back to. */
  onReset: (() => void) | null;
  /** The other changes of the draft on the map (reroute scenarios), which stay in the next draft. */
  kept?: ReactNode;
  onCheck: () => void;
  /** Set while a computation runs. */
  running: string | null;
  onShowRun: () => void;
};

/** The rule edits that are computed together. */
export default function EditBasketPanel(props: Props) {
  const { plan, items, annexes, minimized, onMinimize, onToggle, onToggleAll, onDelete, onEdit, onClear, onReset, kept, onCheck, running, onShowRun } = props;
  const [asking, setAsking] = useState(false);
  const active = items.filter((item) => item.enabled).length;
  const ToggleIcon = active < items.length ? ToggleRight : ToggleLeft;

  if (minimized) {
    return (
      <button
        type="button"
        onClick={() => onMinimize(false)}
        className={`${PANEL} flex items-center gap-2 self-end !rounded-full px-4 py-2 text-sm font-medium hover:bg-white/30`}
        title="Open the edit basket"
      >
        <ShoppingBasket aria-hidden="true" className="h-4 w-4" />
        Edit basket
        <span className="rounded-full bg-blue-600 px-2 text-xs tabular-nums">{active}</span>
        {running && <Waiting className="text-xs">{running}</Waiting>}
      </button>
    );
  }
  return (
    <section className={`${PANEL} p-4`} aria-label="Edit basket">
      <div className="flex items-center gap-2">
        <ShoppingBasket aria-hidden="true" className="h-4 w-4" />
        <h2 className="text-base font-semibold">Edit basket</h2>
        <span className={`text-xs ${MUTED}`}>{items.length ? `${active} of ${items.length} on` : "empty"}</span>
        <button
          type="button"
          onClick={() => onMinimize(true)}
          title="Minimize the basket"
          aria-label="Minimize the basket"
          className="ml-auto rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Minus className="h-5 w-5" />
        </button>
      </div>
      {!items.length && (
        <p className={`mt-2 text-sm ${MUTED}`}>Edit or cancel a rule, or write a new one, and it is collected here. Nothing is computed until you say so.</p>
      )}
      <ul className="modal-scrollbar mt-2 max-h-72 divide-y divide-white/10 overflow-y-auto">
        {items.map((item) => (
          <BasketRow
            key={item.key}
            plan={plan}
            item={item}
            annex={annexes.find((annex) => annex.key === item.annex)}
            onToggle={onToggle}
            onDelete={onDelete}
            onEdit={onEdit}
          />
        ))}
      </ul>
      {asking ? (
        <div className="mt-3 flex items-center gap-2 text-xs">
          <span className="flex-1">{items.length === 1 ? "Delete this edit?" : `Delete all ${items.length} edits?`}</span>
          <button type="button" className={BUTTON} onClick={() => setAsking(false)}>
            <Undo2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            Keep
          </button>
          <button
            type="button"
            className={`${BUTTON} !border-red-400/50 !bg-red-500/25`}
            onClick={() => {
              onClear();
              setAsking(false);
            }}
          >
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            Delete all
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {items.length > 0 && (
            <>
              <button type="button" className={BUTTON} onClick={() => onToggleAll(active < items.length)}>
                <ToggleIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                {active < items.length ? "All on" : "All off"}
              </button>
              <button type="button" className={BUTTON} onClick={() => setAsking(true)}>
                <Trash2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                Clear
              </button>
            </>
          )}
          {onReset && (
            <button type="button" className={BUTTON} onClick={onReset} title="Put back the edits that the plan on the map was computed with">
              <RotateCcw aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              Reset to the computed edits
            </button>
          )}
        </div>
      )}
      {kept}
      <button type="button" className={`${PRIMARY} mt-3 w-full`} onClick={running ? onShowRun : onCheck} disabled={!running && !active}>
        {running ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> : <ListChecks aria-hidden="true" className="h-4 w-4" />}
        {running ? <Waiting>{`Computing: ${running}`}</Waiting> : "Check affected flights"}
      </button>
    </section>
  );
}

function BasketRow({
  plan,
  item,
  annex,
  onToggle,
  onDelete,
  onEdit,
}: { item: BasketItem; annex: EditableAnnex | undefined } & Pick<Props, "plan" | "onToggle" | "onDelete" | "onEdit">) {
  const label = (key: string) => annex?.columns.find((column) => column.key === key)?.label ?? key;
  return (
    <li className="py-2.5">
      <div className="flex items-center gap-2">
        <Switch on={item.enabled} onChange={() => onToggle(item.key)} label={`${item.enabled ? "Turn off" : "Turn on"} the edit of ${item.ruleId}`} />
        <div className={`min-w-0 flex-1 ${item.enabled ? "" : "opacity-50"}`}>
          <p className="truncate text-sm">
            <span className="font-mono font-semibold">{item.ruleId}</span>
            {/* a rule that is only being added is not in the workbook yet, so there is nothing to read its parts from */}
            {item.op !== "add" && <RuleShapeButton rule={item.ruleId} className="ml-1.5 align-middle" />}
            <span className={`ml-2 text-xs ${MUTED}`}>
              <IconText icon={EDIT_ICONS[item.op]}>
                {EDIT_LABELS[item.op]}, {item.annex}
                {item.place && `, ${item.place}`}
              </IconText>
              {item.nm > 0 && (
                <IconText icon={NM_ICON} title="Share of the extra miles" className="ml-2">
                  {formatNm(item.nm)} NM
                </IconText>
              )}
            </span>
          </p>
          {item.op !== "add" && item.flights > 0 && (
            <p className="mt-0.5 text-[11px]">
              <FlightsButton target={{ plan, rule: item.ruleId, label: item.ruleId }} count={item.flights} />
              <span className={`ml-1.5 ${MUTED}`}>made longer by it in the base plan</span>
            </p>
          )}
        </div>
        <button
          type="button"
          title={`Edit ${item.ruleId}`}
          aria-label={`Edit ${item.ruleId}`}
          onClick={() => onEdit(item)}
          className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <Pencil className="h-4 w-4" />
        </button>
        <button
          type="button"
          title={`Delete the edit of ${item.ruleId}`}
          aria-label={`Delete the edit of ${item.ruleId}`}
          onClick={() => onDelete(item.key)}
          className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      {item.op !== "remove" && (
        <dl className={`ml-11 mt-1 space-y-0.5 text-[11px] ${item.enabled ? "" : "opacity-50"}`}>
          {Object.entries(item.fields).map(([key, value]) => (
            <div key={key}>
              <dt className={`inline ${MUTED}`}>{label(key)}: </dt>
              <dd className="inline break-words">
                {item.op === "change" && item.original[key] && (
                  <>
                    <span className="text-white/55 line-through">{shorten(item.original[key])}</span>{" "}
                  </>
                )}
                {value ? shorten(value) : <span className="italic">empty</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}

function shorten(text: string): string {
  return text.length > 140 ? `${text.slice(0, 139)}…` : text;
}
