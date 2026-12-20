"use client";

import { ChartColumn, CircleDot, Eraser, Eye, EyeOff, Layers, MapPinned, Route, Tag, TriangleAlert, X, type LucideIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import type { FlightMark } from "@/components/dynamic-rad/flightMarks";
import type { DrawnRule } from "@/components/dynamic-rad/ruleShapeMarks";
import { FLIGHTS_ICON, Waiting } from "@/components/dynamic-rad/ui";
import { useSimStore } from "@/components/useSimStore";
import { formatCount } from "@/lib/dynamicRad";
import { effectText, isDrawn, LEGEND, legendOf, type LegendKey } from "@/lib/ruleShapes";

// What the Dynamic RAD map shows on top of its base map, in one bar under the clock: the circles and routes of the plan,
// the flights that were brought out, and the rules that are drawn. Everything in it can be hidden or taken away here.

export type MapDisplay = {
  /** The circles of the places. */
  places: boolean;
  /** The flights that were brought out. */
  flights: boolean;
  /** Where the routes of an edited plan were, and where they are now. */
  before: boolean;
  after: boolean;
  /** Names of the points and areas of the drawn rules. */
  names: boolean;
  /** When the flights that are brought out fly, as a chart over the day in the side panel. */
  times: boolean;
};

type Props = {
  display: MapDisplay;
  onDisplay: (next: MapDisplay) => void;
  /** Routes that the edits of the plan changed; null when the map shows no edited plan. */
  changed: { before: number; after: number } | null;
  /** The groups of flights that are brought out, and how many of their flights have a route to draw. */
  marks: FlightMark[];
  drawn: number;
  /** What is being asked for, e.g. the flights of a rule. */
  finding: string | null;
  /** Without a key: all of them. */
  onUnmark: (key?: string) => void;
  rules: DrawnRule[];
  /** The rule whose parts are being asked for. */
  ruleLoading: string | null;
  hiddenRoles: ReadonlySet<LegendKey>;
  onRole: (key: LegendKey) => void;
  onRuleVisible: (rule: string) => void;
  /** Move the map to the rule. */
  onRuleFocus: (rule: string) => void;
  /** Without a name: all of them. */
  onRuleRemove: (rule?: string) => void;
  problem: string | null;
  /** A page without the circles of the places has no switch for them. */
  noPlaces?: boolean;
  /** What is drawn and what was computed, on a page where these are not rules and edits. */
  words?: { one: string; changes: string };
};

const BAR = "rounded-2xl border border-white/20 bg-white/20 text-white shadow-xl backdrop-blur-md";
const ICON = "h-4 w-4 shrink-0";

export default function MapDisplayPanel(props: Props) {
  const { display, onDisplay, changed, marks, drawn, finding, onUnmark, rules, ruleLoading, hiddenRoles, onRole, onRuleVisible, onRuleFocus, onRuleRemove, problem, noPlaces = false } = props;
  const { one, changes } = props.words ?? { one: "rule", changes: "the edits" };
  const showFlightLines = useSimStore((state) => state.showFlightLines);
  const setShowFlightLines = useSimStore((state) => state.setShowFlightLines);
  const set = (change: Partial<MapDisplay>) => onDisplay({ ...display, ...change });
  const marked = new Set(marks.flatMap((mark) => mark.ids)).size;
  const legend = legendOf(rules.filter((rule) => rule.visible).map((rule) => rule.shape));
  const anything = marks.length > 0 || rules.length > 0;

  return (
    <div className="pointer-events-auto flex max-w-[min(94vw,780px)] flex-col items-center gap-1.5" data-testid="rad-map-display">
      {problem && (
        <p role="alert" className="inline-flex items-center gap-1.5 rounded-lg border border-red-300/40 bg-red-950/70 px-2.5 py-1 text-[11px] text-red-100 backdrop-blur">
          <TriangleAlert aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          {problem}
        </p>
      )}
      <div role="toolbar" aria-label="What the map shows" className={`${BAR} flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 px-3 py-1.5`}>
        <Layers aria-hidden="true" className={`${ICON} text-white/60`} />
        {!noPlaces && <Toggle icon={CircleDot} on={display.places} onClick={() => set({ places: !display.places })} label="Places of the rules, as circles" />}
        <Toggle icon={Route} on={showFlightLines} onClick={() => setShowFlightLines(!showFlightLines)} label="Planned routes of the flights in the air" />
        {changed && (
          <>
            <Toggle on={display.before} onClick={() => set({ before: !display.before })} label={`Routes before ${changes} (${formatCount(changed.before)})`}>
              <span aria-hidden="true" className="w-4 border-t-2 border-dashed border-slate-300" />
              <Count>{changed.before}</Count>
            </Toggle>
            <Toggle on={display.after} onClick={() => set({ after: !display.after })} label={`New routes after ${changes} (${formatCount(changed.after)})`}>
              <span aria-hidden="true" className="h-0.5 w-4 bg-slate-50" />
              <Count>{changed.after}</Count>
            </Toggle>
          </>
        )}

        <Divider />
        <Toggle
          icon={FLIGHTS_ICON}
          on={display.flights && marks.length > 0}
          disabled={!marks.length}
          tone="amber"
          onClick={() => set({ flights: !display.flights })}
          label={
            marks.length
              ? `${formatCount(marked)} ${marked === 1 ? "flight" : "flights"} brought out${drawn < marked ? `, ${formatCount(drawn)} with a route on this map` : ""}`
              : noPlaces ? "No flights are brought out." : "No flights are brought out. Click the number of flights of a rule or of a place."
          }
        >
          {marks.length > 0 && <Count>{marked}</Count>}
        </Toggle>
        {marks.map((mark) => (
          <Chip
            key={mark.key}
            tone="amber"
            dim={!display.flights}
            label={mark.label}
            count={mark.ids.length}
            onRemove={() => onUnmark(mark.key)}
            removeLabel={`Take the flights of ${mark.label} off the map`}
          />
        ))}
        {marks.length > 0 && (
          <Toggle
            icon={ChartColumn}
            on={display.times}
            tone="amber"
            onClick={() => set({ times: !display.times })}
            label="When these flights fly: a chart over the day in the side panel, per hour every 15 minutes"
          />
        )}
        {finding && <Waiting className="text-[11px]">{finding}</Waiting>}

        <Divider />
        <MapPinned aria-hidden="true" className={`${ICON} ${rules.length ? "text-sky-200" : "text-white/40"}`} />
        {!rules.length && !ruleLoading && <span className="sr-only">{`No ${one} is drawn. Click the map icon beside the name of a ${one}.`}</span>}
        {rules.map(({ shape, visible }) => {
          const empty = !isDrawn(shape);
          const about = [`${shape.rule}, ${shape.annex}: ${effectText(shape)}.`, shape.undrawn.length ? `Not on the map: ${shape.undrawn.join(", ")}.` : ""];
          return (
            <Chip
              key={shape.rule}
              tone="sky"
              dim={!visible || empty}
              label={shape.rule}
              title={`${about.filter(Boolean).join(" ")}${empty ? "" : " Click to move the map to it."}`}
              onClick={empty ? undefined : () => onRuleFocus(shape.rule)}
              warn={empty ? "Nothing of this rule has a place on the map" : shape.undrawn.length ? `${shape.undrawn.length} of its names are not on the map` : ""}
              onRemove={() => onRuleRemove(shape.rule)}
              removeLabel={`Take ${shape.rule} off the map`}
            >
              {!empty && (
                <button
                  type="button"
                  aria-pressed={visible}
                  aria-label={visible ? `Hide ${shape.rule}` : `Show ${shape.rule}`}
                  title={visible ? `Hide ${shape.rule}` : `Show ${shape.rule}`}
                  onClick={() => onRuleVisible(shape.rule)}
                  className="rounded p-0.5 text-sky-100/80 hover:bg-white/15 hover:text-white"
                >
                  {visible ? <Eye aria-hidden="true" className="h-3 w-3" /> : <EyeOff aria-hidden="true" className="h-3 w-3" />}
                </button>
              )}
            </Chip>
          );
        })}
        {ruleLoading && <Waiting className="text-[11px]">{`Reading ${ruleLoading}…`}</Waiting>}
        {legend.length > 0 && (
          <span role="group" aria-label="Parts of the drawn rules" className="inline-flex items-center gap-0.5 rounded-lg border border-white/15 bg-black/15 px-1 py-0.5">
            {legend.map(({ key, count }) => {
              const on = !hiddenRoles.has(key);
              const text = `${LEGEND[key].label}: ${LEGEND[key].hint} (${formatCount(count)})`;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${on ? "Hide" : "Show"}: ${text}`}
                  title={`${text}. Click to ${on ? "hide" : "show"}.`}
                  onClick={() => onRole(key)}
                  className={`rounded-md p-1 transition-opacity hover:bg-white/15 ${on ? "" : "opacity-30"}`}
                >
                  <Swatch look={key} />
                </button>
              );
            })}
          </span>
        )}
        {rules.length > 0 && (
          <Toggle icon={Tag} on={display.names} onClick={() => set({ names: !display.names })} label={`Names of the points and areas of the drawn ${one}s`} />
        )}

        {anything && (
          <>
            <Divider />
            <button
              type="button"
              aria-label={`Take all flights and ${one}s off the map`}
              title={`Take all flights and ${one}s off the map`}
              onClick={() => {
                onUnmark();
                onRuleRemove();
              }}
              className="rounded-lg p-1.5 text-white/75 transition-colors hover:bg-white/20 hover:text-white"
            >
              <Eraser aria-hidden="true" className={ICON} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function Divider() {
  return <span aria-hidden="true" className="h-5 w-px shrink-0 bg-white/30" />;
}

function Count({ children }: { children: number }) {
  return <span className="text-[11px] tabular-nums">{formatCount(children)}</span>;
}

/** A switch that is only an icon; `label` says what it is, for the pointer and for screen readers. */
function Toggle({
  icon: Icon,
  on,
  onClick,
  label,
  disabled = false,
  tone = "plain",
  children,
}: {
  icon?: LucideIcon;
  on: boolean;
  onClick: () => void;
  label: string;
  disabled?: boolean;
  tone?: "plain" | "amber";
  children?: ReactNode;
}) {
  const lit = tone === "amber" ? "border-amber-300/60 bg-amber-400/25 text-amber-50" : "border-white/30 bg-white/25 text-white";
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-1 rounded-lg border px-1.5 transition-colors disabled:cursor-default ${
        on ? lit : "border-transparent text-white/45 hover:bg-white/10 hover:text-white/80 disabled:hover:bg-transparent disabled:hover:text-white/45"
      }`}
    >
      {Icon && <Icon aria-hidden="true" className={ICON} />}
      {children}
    </button>
  );
}

/** One thing on the map by its name, with a cross that takes it away. */
function Chip({
  tone,
  dim,
  label,
  count,
  title,
  warn = "",
  onClick,
  onRemove,
  removeLabel,
  children,
}: {
  tone: "amber" | "sky";
  dim: boolean;
  label: string;
  count?: number;
  title?: string;
  warn?: string;
  onClick?: () => void;
  onRemove: () => void;
  removeLabel: string;
  children?: ReactNode;
}) {
  const look = tone === "amber" ? "border-amber-300/50 bg-amber-400/15 text-amber-50" : "border-sky-300/50 bg-sky-400/15 text-sky-50";
  const name = (
    <>
      <span className="max-w-[150px] truncate font-mono">{label}</span>
      {count !== undefined && <span className="tabular-nums opacity-80">{formatCount(count)}</span>}
      {warn && (
        <span title={warn}>
          <TriangleAlert aria-hidden="true" className="h-3 w-3 shrink-0 text-amber-200" />
          <span className="sr-only">{warn}</span>
        </span>
      )}
    </>
  );
  return (
    <span className={`inline-flex h-7 shrink-0 items-center gap-0.5 rounded-full border pl-2 pr-1 text-[11px] ${look} ${dim ? "opacity-50" : ""}`}>
      {onClick ? (
        <button type="button" title={title} onClick={onClick} className="inline-flex items-center gap-1 hover:underline">
          {name}
        </button>
      ) : (
        <span title={title} className="inline-flex items-center gap-1">
          {name}
        </span>
      )}
      {children}
      <button type="button" aria-label={removeLabel} title={removeLabel} onClick={onRemove} className="rounded-full p-0.5 opacity-80 hover:bg-white/20 hover:opacity-100">
        <X aria-hidden="true" className="h-3 w-3" />
      </button>
    </span>
  );
}

/** The marker of one look, as the map draws it. */
function Swatch({ look }: { look: LegendKey }) {
  const { color, letter, fill } = LEGEND[look];
  const stripes = (angle: number) => `repeating-linear-gradient(${angle}deg, ${color} 0 1.5px, transparent 1.5px 4px)`;
  const style: CSSProperties = { borderColor: color };
  if (fill === "cross") style.backgroundImage = `${stripes(45)}, ${stripes(-45)}`;
  else if (fill === "stripe") style.backgroundImage = stripes(45);
  else if (letter || look === "compulsory") style.backgroundColor = color;
  else if (look === "limit") style.backgroundColor = `${color}55`;
  return (
    <span
      aria-hidden="true"
      style={style}
      className={`flex h-4 w-4 items-center justify-center rounded-full border-2 bg-slate-900 text-[7px] font-bold leading-none text-white ${look === "area" ? "border-dashed" : ""}`}
    >
      {letter ||
        (look === "compulsory" ? (
          <span className="h-1.5 w-1.5 rounded-full border border-white" />
        ) : look === "via" || look === "except" ? (
          <span className="h-1 w-1 rounded-full" style={{ background: color }} />
        ) : null)}
    </span>
  );
}
