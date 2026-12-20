"use client";

import { Switch } from "@/components/dynamic-rad/ui";

type Props = {
  /** "RAD rule edits" or "Reroute scenarios": the changes of the draft that this page does not edit. */
  what: string;
  /** The page that edits them. */
  page: string;
  lines: string[];
  keep: boolean;
  onKeep: (keep: boolean) => void;
};

/** The changes that the draft on the map got on the other page. They stay in the next draft unless the user says no. */
export default function KeptChanges({ what, page, lines, keep, onKeep }: Props) {
  if (!lines.length) return null;
  return (
    <div className="mt-3 rounded-lg border border-white/15 bg-white/5 px-2.5 py-2 text-[11px]">
      <div className="flex items-center gap-2">
        <span className="font-medium">
          {what} of this draft ({lines.length})
        </span>
        <span className="ml-auto text-white/60">{keep ? "kept" : "left out"}</span>
        <Switch on={keep} onChange={() => onKeep(!keep)} label={`Keep the ${what.toLowerCase()} of this draft in the next one`} />
      </div>
      <ul className={`mt-1 space-y-0.5 ${keep ? "text-white/80" : "text-white/40 line-through"}`}>
        {lines.slice(0, 4).map((line) => (
          <li key={line}>{line}</li>
        ))}
        {lines.length > 4 && <li>and {lines.length - 4} more</li>}
      </ul>
      <p className="mt-1 text-white/50">Change them on the {page} page.</p>
    </div>
  );
}
