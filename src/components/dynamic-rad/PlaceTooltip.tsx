"use client";

import { FLIGHTS_ICON, GROUP_ICONS, IconText, NM_ICON, RULES_ICON } from "@/components/dynamic-rad/ui";
import { formatCount, formatLevels, formatNm, kindGroup, KIND_LABELS, type RadComponent } from "@/lib/dynamicRad";

const WIDTH = 320;

/** What the pointer shows on a circle: the extra miles of the place and the rules that cause most of them. */
export default function PlaceTooltip({ item, x, y }: { item: RadComponent; x: number; y: number }) {
  const toLeft = typeof window !== "undefined" && x + WIDTH + 32 > window.innerWidth;
  const above = typeof window !== "undefined" && y + 260 > window.innerHeight;
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-[60] rounded-xl border border-white/20 bg-slate-900/95 p-3 text-white shadow-xl"
      style={{
        width: WIDTH,
        left: toLeft ? x - WIDTH - 16 : x + 16,
        top: y,
        transform: above ? "translateY(-100%)" : undefined,
      }}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-sm font-semibold">{item.name}</span>
        <IconText icon={GROUP_ICONS[kindGroup(item.kind)]} className="shrink-0 text-[11px] text-white/60">{KIND_LABELS[item.kind]}</IconText>
      </div>
      {item.kind === "area" && (
        <div className="text-[11px] text-white/60">
          {item.name !== item.label && `${item.label} · `}
          {formatLevels(item.min_fl, item.max_fl)}
        </div>
      )}
      <div className="mt-2 flex items-baseline gap-2">
        <IconText icon={NM_ICON} className="text-xl font-semibold">{formatNm(item.nm)} NM</IconText>
        <span className="text-xs text-white/70">extra</span>
      </div>
      <div className="mt-1 flex items-center gap-3 text-xs text-white/70">
        <IconText icon={FLIGHTS_ICON}>
          {formatCount(item.flights)} {item.flights === 1 ? "flight" : "flights"}
        </IconText>
        <IconText icon={RULES_ICON}>
          {formatCount(item.rules)} {item.rules === 1 ? "rule" : "rules"}
        </IconText>
      </div>
      <table className="mt-2 w-full text-xs">
        <tbody>
          {item.top.slice(0, 5).map((rule) => (
            <tr key={rule.rule} className="border-t border-white/10 align-top">
              <td className="max-w-0 py-1 pr-2">
                <div className="truncate font-mono text-[11px]">{rule.rule}</div>
                <div className="truncate text-[11px] text-white/55">{rule.text}</div>
              </td>
              <td className="w-16 whitespace-nowrap py-1 text-right tabular-nums">{formatNm(rule.nm)} NM</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-1 text-[11px] text-white/50">Click for all rules{item.kind === "area" ? " and complexity" : ""}</div>
    </div>
  );
}
