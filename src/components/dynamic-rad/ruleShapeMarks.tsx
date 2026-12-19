"use client";

import { MapPinned } from "lucide-react";
import { createContext, useContext } from "react";

import type { RuleShape } from "@/lib/ruleShapes";

// The parts of a RAD rule, drawn on the map. The icon beside the name of a rule puts them there and takes them away
// again; the page keeps what is drawn, and the map panel under the clock lists it.

/** One rule on the map. A rule that is not `visible` stays in the list of the panel. */
export interface DrawnRule {
  shape: RuleShape;
  visible: boolean;
}

type RuleShapes = {
  /** The names of the rules that are on the map. */
  shown: ReadonlySet<string>;
  /** The rule whose parts are being asked for. */
  loading: string | null;
  toggle: (rule: string) => void;
};

export const RuleShapesContext = createContext<RuleShapes>({ shown: new Set(), loading: null, toggle: () => undefined });

type Props = {
  /** A rule of a plan or of the workbook. */
  rule: string;
  className?: string;
  /** After the click, e.g. to close the dialog that hides the map. */
  onToggled?: () => void;
};

/** The switch for the parts of one rule on the map. */
export function RuleShapeButton({ rule, className = "", onToggled }: Props) {
  const shapes = useContext(RuleShapesContext);
  const on = shapes.shown.has(rule);
  const loading = shapes.loading === rule;
  const title = on ? `Take ${rule} off the map` : `Draw ${rule} on the map: what it closes, and the traffic it names`;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-busy={loading}
      aria-label={title}
      title={title}
      disabled={loading}
      onClick={(event) => {
        event.stopPropagation();
        shapes.toggle(rule);
        onToggled?.();
      }}
      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center self-center rounded-md border transition-colors ${
        on
          ? "border-sky-300/80 bg-sky-400/30 text-sky-50 hover:bg-sky-400/40"
          : "border-white/20 bg-white/5 text-white/75 hover:border-white/40 hover:bg-white/15 hover:text-white"
      } ${loading ? "animate-pulse" : ""} ${className}`}
    >
      <MapPinned aria-hidden="true" className="h-3.5 w-3.5" />
    </button>
  );
}
