"use client";

import { Clock, ListChecks, LoaderCircle, Plus, RotateCcw, ShoppingBasket, ToggleLeft, ToggleRight, Trash2, Undo2, X } from "lucide-react";
import { useState, type ReactNode } from "react";

import DirectiveItem from "@/components/reroute-scenarios/DirectiveItem";
import { RuleShapeButton } from "@/components/dynamic-rad/ruleShapeMarks";
import MinimizedPanel, { MinimizeButton } from "@/components/MinimizedPanel";
import { BUTTON, MUTED, PANEL, PRIMARY, Switch, Waiting } from "@/components/dynamic-rad/ui";
import { directiveOf, directiveProblem, type DirectiveBasketItem } from "@/lib/directives";
import type { RuleEdit } from "@/lib/dynamicRad";
import { clockOf, itemUsable, minutesOf, windowProblems, type ScenarioBasketItem, type TimeWindow } from "@/lib/rerouteScenarios";

type Props = {
  items: ScenarioBasketItem[];
  /** Closures of REROUTE 2F, which are in no workbook. */
  directives: { items: DirectiveBasketItem[]; onToggle: (id: string) => void; onChange: (id: string, edit: RuleEdit) => void; onDelete: (id: string) => void };
  minimized: boolean;
  onMinimize: (minimized: boolean) => void;
  onToggle: (scenarioId: string) => void;
  onToggleAll: (enabled: boolean) => void;
  onWindow: (scenarioId: string, index: number, window: Partial<TimeWindow>) => void;
  onAddWindow: (scenarioId: string) => void;
  onRemoveWindow: (scenarioId: string, index: number) => void;
  onDelete: (scenarioId: string) => void;
  onOpen: (scenarioId: string) => void;
  onClear: () => void;
  /** Puts the basket back to the scenarios of the plan on the map; null when there is nothing to go back to. */
  onReset: (() => void) | null;
  /** The other changes of the draft on the map (RAD rule edits), which stay in the next draft. */
  kept?: ReactNode;
  onCheck: () => void;
  /** Set while a simulation runs. */
  running: string | null;
  onShowRun: () => void;
};

const TIME = "w-[3.6rem] rounded-md border border-white/20 bg-white/10 px-1.5 py-0.5 text-xs tabular-nums text-white focus:border-white/50 focus:outline-none";

/** A time of day in 24 hours, whatever the clock of the browser: the times are UTC, and 24:00 is the end of the day. */
function TimeField({ value, label, onChange }: { value: string; label: string; onChange: (value: string) => void }) {
  return (
    <input
      type="text"
      inputMode="numeric"
      maxLength={5}
      placeholder="HH:MM"
      value={value}
      aria-label={label}
      title={label}
      onChange={(event) => onChange(event.target.value.replace(/[^\d:]/g, ""))}
      onBlur={() => {
        const minutes = minutesOf(/^\d{3,4}$/.test(value) ? `${value.slice(0, -2)}:${value.slice(-2)}` : value);
        if (minutes !== null) onChange(clockOf(minutes));
      }}
      className={`${TIME} text-center font-mono`}
    />
  );
}

/** The reroute scenarios that are simulated together, each with the times it is on. */
export default function ScenarioBasketPanel(props: Props) {
  const { items, directives, minimized, onMinimize, onToggle, onToggleAll, onWindow, onAddWindow, onRemoveWindow, onDelete, onOpen, onClear, onReset, kept, onCheck, running, onShowRun } = props;
  const [asking, setAsking] = useState(false);
  const count = items.length + directives.items.length;
  const on = items.filter((item) => item.enabled);
  const closed = directives.items.filter((item) => item.enabled);
  const onCount = on.length + closed.length;
  const usable =
    on.filter(itemUsable).length +
    closed.filter((item) => {
      const directive = directiveOf(item.edit);
      return !directive || !directiveProblem(directive);
    }).length;
  const ToggleIcon = onCount < count ? ToggleRight : ToggleLeft;

  if (minimized) {
    return (
      <MinimizedPanel icon={ShoppingBasket} name="Reroute basket" count={onCount} onOpen={() => onMinimize(false)}>
        {running && <Waiting className="text-xs">{running}</Waiting>}
      </MinimizedPanel>
    );
  }
  return (
    <section className={`${PANEL} p-4`} aria-label="Reroute basket">
      <div className="flex items-center gap-2">
        <ShoppingBasket aria-hidden="true" className="h-4 w-4" />
        <h2 className="text-base font-semibold">Reroute basket</h2>
        <span className={`text-xs ${MUTED}`}>{count ? `${onCount} of ${count} on` : "empty"}</span>
        <MinimizeButton label="Minimize the basket" onClick={() => onMinimize(true)} className="ml-auto" />
      </div>
      {!count && (
        <p className={`mt-2 text-sm ${MUTED}`}>Add scenarios from the list and give each the times it is on. Nothing is simulated until you say so.</p>
      )}
      <ul className="modal-scrollbar mt-2 max-h-72 divide-y divide-white/10 overflow-y-auto">
        {items.map((item) => {
          const problems = windowProblems(item.windows);
          return (
            <li key={item.scenario_id} className="py-2.5">
              <div className="flex items-center gap-2">
                <Switch on={item.enabled} onChange={() => onToggle(item.scenario_id)} label={`${item.enabled ? "Turn off" : "Turn on"} ${item.scenario_id}`} />
                <div className={`min-w-0 flex-1 ${item.enabled ? "" : "opacity-50"}`}>
                  <p className="flex items-center gap-1.5 text-sm">
                    <button type="button" onClick={() => onOpen(item.scenario_id)} className="truncate font-mono font-semibold hover:underline" title="Open the scenario">
                      {item.scenario_id}
                    </button>
                    <RuleShapeButton rule={item.scenario_id} />
                  </p>
                  {item.windows.map((window, index) => {
                    const which = item.windows.length > 1 ? `${item.scenario_id}, window ${index + 1},` : item.scenario_id;
                    return (
                      <div key={index}>
                        <p className="mt-1 flex items-center gap-1.5 text-xs">
                          <Clock aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-white/60" />
                          <span className="sr-only">On from</span>
                          <TimeField value={window.start} label={`${which} is on from (UTC, HH:MM)`} onChange={(start) => onWindow(item.scenario_id, index, { start })} />
                          <span className={MUTED}>to</span>
                          <TimeField value={window.end} label={`${which} is on until (UTC, HH:MM; 24:00 is the end of the day)`} onChange={(end) => onWindow(item.scenario_id, index, { end })} />
                          <span className={MUTED}>UTC</span>
                          {item.windows.length > 1 && (
                            <button
                              type="button"
                              title={`Remove window ${index + 1} of ${item.scenario_id}`}
                              aria-label={`Remove window ${index + 1} of ${item.scenario_id}`}
                              onClick={() => onRemoveWindow(item.scenario_id, index)}
                              className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
                            >
                              <X aria-hidden="true" className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </p>
                        {problems[index] && <p className="mt-1 text-[11px] text-amber-200">{problems[index]}</p>}
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => onAddWindow(item.scenario_id)}
                    aria-label={`Add a time window to ${item.scenario_id}`}
                    className="mt-1 flex items-center gap-1 text-[11px] text-white/60 hover:text-white"
                  >
                    <Plus aria-hidden="true" className="h-3 w-3" />
                    Add a time window
                  </button>
                </div>
                <button
                  type="button"
                  title={`Take ${item.scenario_id} out of the basket`}
                  aria-label={`Take ${item.scenario_id} out of the basket`}
                  onClick={() => onDelete(item.scenario_id)}
                  className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </li>
          );
        })}
        {directives.items.map((item) => (
          <DirectiveItem
            key={item.id}
            item={item}
            onToggle={() => directives.onToggle(item.id)}
            onChange={(edit) => directives.onChange(item.id, edit)}
            onDelete={() => directives.onDelete(item.id)}
          />
        ))}
      </ul>
      {directives.items.length > 0 && (
        <p className={`mt-1 text-[11px] ${MUTED}`}>
          The closures come from the free reroute optimiser (2F). It chose a route for each flight; when you change something, the planner
          finds the best route for every flight that a closure touches, so the result can differ from the optimiser&apos;s.
        </p>
      )}
      {asking ? (
        <div className="mt-3 flex items-center gap-2 text-xs">
          <span className="flex-1">{count === 1 ? "Take this one out?" : `Take all ${count} out?`}</span>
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
            Take all out
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {count > 0 && (
            <>
              <button type="button" className={BUTTON} onClick={() => onToggleAll(onCount < count)}>
                <ToggleIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                {onCount < count ? "All on" : "All off"}
              </button>
              <button type="button" className={BUTTON} onClick={() => setAsking(true)}>
                <Trash2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                Clear
              </button>
            </>
          )}
          {onReset && (
            <button type="button" className={BUTTON} onClick={onReset} title="Put back the scenarios that the plan on the map was simulated with">
              <RotateCcw aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              Reset to the simulated reroutes
            </button>
          )}
        </div>
      )}
      {kept}
      <button type="button" className={`${PRIMARY} mt-3 w-full`} onClick={running ? onShowRun : onCheck} disabled={!running && (!usable || usable < onCount)}>
        {running ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> : <ListChecks aria-hidden="true" className="h-4 w-4" />}
        {running ? <Waiting>{`Simulating: ${running}`}</Waiting> : "Check affected flights"}
      </button>
    </section>
  );
}
