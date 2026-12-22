import type { LucideIcon } from "lucide-react";
import { Minus } from "lucide-react";
import type { ReactNode } from "react";

import { PANEL } from "@/components/dynamic-rad/ui";

type Props = {
  icon: LucideIcon;
  name: string;
  /** How many items the panel holds. */
  count: number;
  onOpen: () => void;
  /** More to show beside the count, such as a running computation. */
  children?: ReactNode;
  /** Position, for a panel that no column holds. */
  className?: string;
};

/** What every panel on the right shrinks to: a small card at the top right, where the panel was. */
export default function MinimizedPanel({ icon: Icon, name, count, onOpen, children, className = "" }: Props) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`${PANEL} ml-auto flex w-fit items-center gap-2 self-end !rounded-full px-4 py-2 text-sm font-medium hover:bg-white/30 ${className}`}
      title={`Open the ${name.toLowerCase()}`}
    >
      <Icon aria-hidden="true" className="h-4 w-4" />
      {name}
      <span className="rounded-full bg-blue-600 px-2 text-xs tabular-nums">{count}</span>
      {children}
    </button>
  );
}

/** The button in the head of a panel that shrinks it. */
export function MinimizeButton({ onClick, label, className = "" }: { onClick: () => void; label: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white ${className}`}
    >
      <Minus className="h-5 w-5" />
    </button>
  );
}
