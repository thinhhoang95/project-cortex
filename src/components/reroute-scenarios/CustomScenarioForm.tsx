"use client";

import { Save } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import PanelCloseButton from "@/components/PanelCloseButton";
import { BUTTON, FIELD, MUTED, Notes, PANEL, PRIMARY, Problem, Waiting } from "@/components/dynamic-rad/ui";
import { errorText } from "@/components/dynamic-rad/useRadJob";
import { fieldsOf, typedName, withName, type CustomForm } from "@/lib/customScenarios";
import { rerouteScenarioApi, type AirspaceName, type CustomCheck, type CustomScenario } from "@/lib/rerouteScenarios";
import type { RuleShape } from "@/lib/ruleShapes";

const DEBOUNCE_MS = 500;

type Props = {
  start: CustomForm;
  /** The scenario that is changed; null for a new one. */
  replaces: CustomScenario | null;
  note: string | null;
  /** The scenario as it is typed, for the map; null when there is nothing to draw. */
  onShape: (shape: RuleShape | null) => void;
  onSaved: (scenario: CustomScenario) => void;
  onClose: () => void;
};

/** Write a reroute scenario of one's own, or change one. The planner reads it while it is typed. */
export default function CustomScenarioForm({ start, replaces, note, onShape, onSaved, onClose }: Props) {
  const [form, setForm] = useState(start);
  const [check, setCheck] = useState<{ key: string; found: CustomCheck | null; error: string | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const draw = useRef(onShape);
  useEffect(() => {
    draw.current = onShape;
  }, [onShape]);

  const fields = fieldsOf(form);
  const wanted = JSON.stringify({ ...fields, name: "", note: "" }); // neither changes what the planner makes of it
  useEffect(() => {
    let left = false;
    const ask = JSON.parse(wanted) as typeof fields;
    if (!ask.offload.length) {
      draw.current(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const found = await rerouteScenarioApi.checkCustom(ask);
        if (left) return;
        setCheck({ key: wanted, found, error: null });
        draw.current(found.shape);
      } catch (reason) {
        if (!left) setCheck({ key: wanted, found: null, error: errorText(reason) });
      }
    }, DEBOUNCE_MS);
    return () => {
      left = true;
      window.clearTimeout(timer);
    };
  }, [attempt, wanted]);
  useEffect(() => () => draw.current(null), []);

  const closes = fields.offload.length > 0;
  const now = check?.key === wanted ? check : null;
  const usable = !!now?.found && !now.found.problems.length;
  const missing = !closes ? "Name at least one airspace to close." : fields.name.trim().length < 2 ? "Give the scenario a name." : null;

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      onSaved(await rerouteScenarioApi.saveCustom(fields, replaces?.scenario_id ?? ""));
    } catch (reason) {
      setSaveError(errorText(reason));
      setSaving(false);
    }
  };

  const set = (key: keyof CustomForm) => (value: string) => {
    setSaveError(null);
    setForm((before) => ({ ...before, [key]: value }));
  };
  const line = (key: keyof CustomForm, label: string, hint: string, mono = true) => (
    <label className="block">
      <span className={`mb-0.5 block ${MUTED}`}>{label}</span>
      <input type="text" value={form[key]} placeholder={hint} onChange={(event) => set(key)(event.target.value)} className={`${FIELD} text-xs ${mono ? "font-mono" : ""}`} />
    </label>
  );
  const title = replaces ? `Change ${replaces.custom.name}` : "New reroute scenario";
  return (
    <section className={`${PANEL} p-4`} aria-label={title}>
      <div className="flex items-start gap-2">
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold">{title}</h2>
        <PanelCloseButton onClick={onClose} title="Close without saving" />
      </div>
      <form
        className="mt-3 space-y-3 text-xs"
        onSubmit={(event) => {
          event.preventDefault();
          if (usable && !missing && !saving) void save();
        }}
      >
        {note && <Notes items={[note]} />}
        {line("name", "Name", "MARSEILLE_AFTERNOON")}
        <AirspaceField label="Closed airspaces (off-load)" hint="LFMMCTA, LSAGUTA" value={form.offload} onChange={set("offload")} />
        <AirspaceField label="Where the traffic is expected to go (on-load, optional)" hint="LFBBCTA" value={form.onload} onChange={set("onload")} />
        <fieldset className="space-y-2 rounded-lg border border-white/15 bg-white/5 p-3">
          <legend className="px-1 font-medium">For which traffic</legend>
          <div className="grid grid-cols-2 gap-2">
            {line("dep", "Departing from", "any, or LE*, LFML")}
            {line("not_dep", "but not from", "LEBL")}
            {line("arr", "Arriving at", "any, or ED*, EGLL")}
            {line("not_arr", "but not at", "EDDF")}
          </div>
          <AirspaceField label="Flying through (any one of these airspaces or points)" hint="SAMAR" value={form.via} onChange={set("via")} />
        </fieldset>
        {line("note", "Note (optional)", "What it is for", false)}

        <div aria-live="polite" className="space-y-2 empty:hidden">
          {closes && !now && <Waiting>The planner reads the scenario…</Waiting>}
          {now?.error && <Problem onRetry={() => setAttempt(attempt + 1)}>{now.error}</Problem>}
          {now?.found && now.found.problems.length > 0 && (
            <Problem>
              {now.found.problems.map((problem) => (
                <p key={problem}>{problem}</p>
              ))}
            </Problem>
          )}
          {now?.found && <Notes items={now.found.warnings} />}
          {saveError && <Problem>{saveError}</Problem>}
        </div>

        {missing && <p className={MUTED}>{missing}</p>}
        <div className="flex items-center gap-2">
          <button type="submit" className={PRIMARY} disabled={!usable || !!missing || saving}>
            <Save aria-hidden="true" className="h-4 w-4" />
            {saving ? <Waiting>Saving…</Waiting> : replaces ? "Save the change" : "Save scenario"}
          </button>
          <button type="button" className={BUTTON} onClick={onClose} disabled={saving}>
            Cancel
          </button>
        </div>
        <p className={`text-[11px] ${MUTED}`}>
          {replaces
            ? "Drafts that were simulated with the scenario keep it as it was then."
            : "You give the time it is on in the reroute basket, as for a published scenario."}
        </p>
      </form>
    </section>
  );
}

/** A list of airspace names; the planner's names that fit the one being typed are offered below it. */
function AirspaceField({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (value: string) => void }) {
  const [found, setFound] = useState<AirspaceName[]>([]);
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const typed = focused ? typedName(value) : "";
  useEffect(() => {
    if (typed.length < 2) {
      setFound([]);
      return;
    }
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      rerouteScenarioApi
        .airspaces(typed, abort.signal)
        .then((answer) => setFound(answer.airspaces))
        .catch(() => setFound([])); // only a help: the check of the scenario says what is wrong
    }, 200);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [typed]);
  const offered = typed.length < 2 ? [] : found.filter((item) => item.name !== typed);
  return (
    <div onFocus={() => setFocused(true)} onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setFocused(false)}>
      <label className="block">
        <span className={`mb-0.5 block ${MUTED}`}>{label}</span>
        <input
          ref={input}
          type="text"
          value={value}
          placeholder={hint}
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
          className={`${FIELD} font-mono text-xs`}
        />
      </label>
      {offered.length > 0 && (
        <div role="group" aria-label={`Airspaces for ${label}`} className="mt-1 flex flex-wrap gap-1">
          {offered.map((item) => (
            <button
              key={item.name}
              type="button"
              title={`${item.title ? `${item.title}, ` : ""}FL${item.min_fl} to FL${item.max_fl}`}
              onClick={() => {
                onChange(withName(value, item.name));
                input.current?.focus();
              }}
              className="rounded-md border border-white/20 bg-white/10 px-1.5 py-0.5 font-mono text-[11px] hover:bg-white/20"
            >
              {item.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
