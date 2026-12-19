"use client";

import {
  ArrowDownToLine,
  ArrowUpToLine,
  Building2,
  ChevronDown,
  Clock,
  Equal,
  ListFilter,
  PlaneLanding,
  PlaneTakeoff,
  Route,
  ScrollText,
  Sigma,
  SplitSquareHorizontal,
  Tag,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";

import { SortHead } from "@/components/dynamic-rad/ResultRoutes";
import { LESS, MORE } from "@/components/dynamic-rad/SlotCharts";
import { BUTTON, FLIGHTS_ICON, IconText, MUTED, Segmented } from "@/components/dynamic-rad/ui";
import { formatCount, formatNm, formatSigned, GROUP_REASONS, type ResultFlight, type ResultPayload } from "@/lib/dynamicRad";
import {
  breakdown,
  CATEGORY_LABELS,
  deltas,
  distribution,
  histogram,
  sortBreakdown,
  type Bin,
  type BreakdownSort,
  type Category,
  type Distribution,
} from "@/lib/dynamicRadFlights";

const PAGE = 15;
const CATEGORY_ICONS: Record<Category, LucideIcon> = {
  origin: PlaneTakeoff,
  destination: PlaneLanding,
  pair: Route,
  hour: Clock,
  operator: Building2,
  rule: ScrollText,
  reason: Tag,
};

const signedNm = (value: number | null) => (value === null ? "–" : `${formatSigned(Math.round(value * 10) / 10, formatNm)} NM`);

/** How much more or less the flights fly after the edits: in all, as a distribution, and per aerodrome, hour and so on. */
export default function ResultDistance({ result, callsigns }: { result: ResultPayload; callsigns: Map<string, string> }) {
  const [scope, setScope] = useState<"new" | "all">("new");
  const flights = useMemo(
    () => (scope === "new" ? result.flights.filter((flight) => flight.new_route) : result.flights),
    [result.flights, scope],
  );
  const values = useMemo(() => deltas(flights), [flights]);
  const stats = useMemo(() => distribution(values), [values]);
  const lost = flights.filter((flight) => flight.base_flown_nm !== null && flight.edited_flown_nm === null).length;
  const gained = flights.filter((flight) => flight.base_flown_nm === null && flight.edited_flown_nm !== null).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-[26rem] max-w-full">
          <Segmented
            label="Flights that count"
            value={scope}
            onChange={setScope}
            options={[
              { value: "new", label: `With a new route (${formatCount(result.meta.flights_new_route)})`, icon: Route },
              { value: "all", label: `All planned again (${formatCount(result.flights.length)})`, icon: ListFilter },
            ]}
          />
        </div>
        <p className={`min-w-0 flex-1 text-xs ${MUTED}`}>
          Extra distance: what a flight flies after the edits minus what it flew before, in NM. A flight that kept its route has 0.
          {lost + gained > 0 &&
            ` ${[lost ? `${formatCount(lost)} lost their route` : "", gained ? `${formatCount(gained)} got one for the first time` : ""].filter(Boolean).join(" and ")}; they have no distance to compare and are left out here.`}
        </p>
      </div>
      {!stats ? (
        <p className={`py-6 text-center text-sm ${MUTED}`}>No flight has a route both before and after the edits.</p>
      ) : (
        <>
          <Summary stats={stats} values={values} />
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <Spread stats={stats} />
            <Histogram values={values} />
          </div>
          <Breakdown flights={flights} callsigns={callsigns} />
        </>
      )}
    </div>
  );
}

function Card({ icon, label, value, note }: { icon: LucideIcon; label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/40 px-3 py-2.5">
      <dt className={`text-[11px] ${MUTED}`}>
        <IconText icon={icon}>{label}</IconText>
      </dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
      {note && <dd className={`text-[11px] ${MUTED}`}>{note}</dd>}
    </div>
  );
}

function Summary({ stats, values }: { stats: Distribution; values: number[] }) {
  const longer = values.filter((value) => value > 0);
  const shorter = values.filter((value) => value < 0);
  const sum = (list: number[]) => list.reduce((total, value) => total + value, 0);
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <Card icon={Sigma} label="In all" value={signedNm(stats.sum)} note={`over ${formatCount(stats.n)} flights`} />
      <Card icon={SplitSquareHorizontal} label="Mean per flight" value={signedNm(stats.mean)} />
      <Card icon={Equal} label="Median" value={signedNm(stats.median)} note="half of the flights lie below" />
      <Card icon={TrendingUp} label="Fly more" value={formatCount(longer.length)} note={longer.length ? `${signedNm(sum(longer))} together` : "no flight"} />
      <Card icon={TrendingDown} label="Fly less" value={formatCount(shorter.length)} note={shorter.length ? `${signedNm(sum(shorter))} together` : "no flight"} />
      <Card icon={FLIGHTS_ICON} label="Fly the same" value={formatCount(values.length - longer.length - shorter.length)} />
    </dl>
  );
}

const MARKS: { key: keyof Distribution; label: string; note: string; icon?: LucideIcon }[] = [
  { key: "min", label: "Least", note: "the largest saving", icon: ArrowDownToLine },
  { key: "q1", label: "Quartile 1", note: "25% lie below" },
  { key: "median", label: "Median", note: "50%" },
  { key: "q3", label: "Quartile 3", note: "75%" },
  { key: "p90", label: "90%", note: "1 in 10 flies more" },
  { key: "p95", label: "95%", note: "1 in 20" },
  { key: "p99", label: "99%", note: "1 in 100" },
  { key: "max", label: "Most", note: "the longest detour", icon: ArrowUpToLine },
];

/** Least to most on one line: the box holds the middle half of the flights, the ticks are the high percentiles. */
function Spread({ stats }: { stats: Distribution }) {
  const span = stats.max - stats.min || 1;
  const at = (value: number) => `${(100 * (value - stats.min)) / span}%`;
  return (
    <section className="rounded-xl border border-white/10 bg-slate-900/40 p-3" aria-label="Spread of the extra distance">
      <h3 className="text-sm font-semibold">Spread over the flights</h3>
      <div className="relative mx-2 mt-4 h-10" role="img" aria-label={`From ${signedNm(stats.min)} to ${signedNm(stats.max)}, median ${signedNm(stats.median)}`}>
        <div className="absolute inset-x-0 top-1/2 h-px bg-white/30" />
        {stats.min < 0 && stats.max > 0 && <div className="absolute inset-y-0 w-px bg-white/40" style={{ left: at(0) }} title="0 NM" />}
        <div
          className="absolute top-2 h-6 rounded border border-white/60 bg-white/15"
          style={{ left: at(stats.q1), width: `max(2px, ${(100 * (stats.q3 - stats.q1)) / span}%)` }}
          title={`Middle half: ${signedNm(stats.q1)} to ${signedNm(stats.q3)}`}
        />
        <div className="absolute top-1 h-8 w-0.5 -translate-x-1/2 bg-white" style={{ left: at(stats.median) }} title={`Median ${signedNm(stats.median)}`} />
        {(["p90", "p95", "p99"] as const).map((key) => (
          <div key={key} className="absolute top-3 h-4 w-0.5 -translate-x-1/2" style={{ left: at(stats[key]), backgroundColor: MORE }} title={`${key.slice(1)}%: ${signedNm(stats[key])}`} />
        ))}
        {(["min", "max"] as const).map((key) => (
          <div key={key} className="absolute top-3 h-4 w-0.5 -translate-x-1/2 bg-white/60" style={{ left: at(stats[key]) }} />
        ))}
      </div>
      <div className={`mx-2 flex justify-between text-[10px] tabular-nums ${MUTED}`} aria-hidden="true">
        <span>{signedNm(stats.min)}</span>
        <span>{signedNm(stats.max)}</span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4">
        {MARKS.map(({ key, label, note, icon: Icon }) => (
          <div key={key}>
            <dt className={`flex items-center gap-1 text-[11px] ${MUTED}`}>
              {Icon && <Icon aria-hidden="true" className="h-3 w-3 shrink-0" />}
              {label}
            </dt>
            <dd className="font-semibold tabular-nums">{signedNm(stats[key])}</dd>
            <dd className={`text-[10px] ${MUTED}`}>{note}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function binText(bin: Bin): string {
  const flights = `${formatCount(bin.count)} ${bin.count === 1 ? "flight flies" : "flights fly"}`;
  if (bin.to <= 0) return `${flights} ${formatNm(-bin.to)} to ${formatNm(-bin.from)} NM less${bin.to === 0 ? ", or the same" : ""}`;
  return `${flights} ${formatNm(bin.from)} to ${formatNm(bin.to)} NM more`;
}

function Histogram({ values }: { values: number[] }) {
  const bins = useMemo(() => histogram(values, 28), [values]);
  const [hover, setHover] = useState<number | null>(null);
  const most = Math.max(1, ...bins.map((bin) => bin.count));
  const zero = bins.findIndex((bin) => bin.from === 0);
  return (
    <section className="rounded-xl border border-white/10 bg-slate-900/40 p-3" aria-label="Flights by extra distance">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-sm font-semibold">Flights by extra distance</h3>
        <p className={`text-[11px] tabular-nums ${hover === null ? MUTED : "text-white"}`} aria-live="off">
          {hover === null ? `Bars of ${formatNm(bins[0].to - bins[0].from)} NM. Point at one for its number.` : binText(bins[hover])}
        </p>
      </div>
      <div className="mt-3 flex h-36 items-end gap-0.5" onPointerLeave={() => setHover(null)}>
        {bins.map((bin, i) => (
          <button
            key={bin.from}
            type="button"
            aria-label={binText(bin)}
            title={binText(bin)}
            onPointerEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
            className="flex h-full min-w-0 flex-1 cursor-default items-end justify-center focus:outline-none"
          >
            <span
              className={`block w-full max-w-6 rounded-t ${hover === i ? "brightness-125" : ""}`}
              style={{ height: bin.count ? `max(2px, ${(100 * bin.count) / most}%)` : 0, backgroundColor: bin.to <= 0 ? LESS : MORE }}
            />
          </button>
        ))}
      </div>
      <div className="h-px bg-white/30" />
      <div className={`relative mt-1 h-4 text-[10px] tabular-nums ${MUTED}`} aria-hidden="true">
        <span className="absolute left-0">{formatNm(bins[0].from)}</span>
        {zero > 0 && (
          <span className="absolute -translate-x-1/2" style={{ left: `${(100 * zero) / bins.length}%` }}>
            0
          </span>
        )}
        <span className="absolute right-0">{formatNm(bins[bins.length - 1].to)} NM</span>
      </div>
      <p className={`mt-1 flex flex-wrap items-center gap-x-3 text-[10px] ${MUTED}`}>
        <span className="flex items-center gap-1">
          <span aria-hidden="true" className="h-2 w-2 rounded-sm" style={{ backgroundColor: LESS }} /> fly less, or the same
        </span>
        <span className="flex items-center gap-1">
          <span aria-hidden="true" className="h-2 w-2 rounded-sm" style={{ backgroundColor: MORE }} /> fly more
        </span>
        <span>Most flights in one bar: {formatCount(most)}.</span>
      </p>
    </section>
  );
}

function Breakdown({ flights, callsigns }: { flights: ResultFlight[]; callsigns: Map<string, string> }) {
  const [category, setCategory] = useState<Category>("pair");
  const [sort, setSort] = useState<BreakdownSort>({ by: "total", descending: true });
  const [limit, setLimit] = useState(PAGE);
  const rows = useMemo(() => sortBreakdown(breakdown(flights, category, callsigns), sort), [callsigns, category, flights, sort]);
  const largest = rows.reduce((most, row) => Math.max(most, Math.abs(row.total)), 0);
  const by = (column: BreakdownSort["by"]) => () => setSort({ by: column, descending: sort.by === column ? !sort.descending : column !== "key" });
  const several = category === "rule" || category === "reason";
  return (
    <section className="space-y-2" aria-label="Extra distance by group">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-sm font-semibold">Extra distance by</h3>
        <Segmented
          label="Group the flights by"
          value={category}
          onChange={(next) => {
            setCategory(next);
            setLimit(PAGE);
          }}
          options={(Object.keys(CATEGORY_LABELS) as Category[]).map((key) => ({ value: key, label: CATEGORY_LABELS[key], icon: CATEGORY_ICONS[key] }))}
        />
      </div>
      {several && <p className={`text-[11px] ${MUTED}`}>A flight that was planned again for several of these counts under each of them.</p>}
      <div className="modal-scrollbar overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full min-w-[820px] text-right text-xs tabular-nums">
          <thead className="bg-slate-800">
            <tr>
              <SortHead left active={sort.by === "key"} descending={sort.descending} onSort={by("key")}>
                {CATEGORY_LABELS[category]}
              </SortHead>
              <SortHead active={sort.by === "flights"} descending={sort.descending} onSort={by("flights")}>
                Flights
              </SortHead>
              <th className="px-2 py-2 font-medium text-white/70">More / less</th>
              <SortHead active={sort.by === "total"} descending={sort.descending} onSort={by("total")} title="The extra distance of all its flights together">
                In all
              </SortHead>
              <th className="w-48 px-2 py-2" />
              <SortHead active={sort.by === "mean"} descending={sort.descending} onSort={by("mean")}>
                Mean
              </SortHead>
              <SortHead active={sort.by === "median"} descending={sort.descending} onSort={by("median")}>
                Median
              </SortHead>
              <SortHead active={sort.by === "worst"} descending={sort.descending} onSort={by("worst")} title="The flight with the most extra distance">
                Most for one flight
              </SortHead>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map((row) => (
              <tr key={row.key} className="border-t border-white/10 hover:bg-white/5">
                <th className="px-2 py-1.5 text-left font-normal">
                  <span className="font-mono font-semibold">{row.key}</span>
                  {category === "reason" && GROUP_REASONS[row.key] && <span className={`ml-2 ${MUTED}`}>{GROUP_REASONS[row.key]}</span>}
                </th>
                <td className="px-2 py-1.5">{formatCount(row.flights)}</td>
                <td className={`px-2 py-1.5 ${MUTED}`}>
                  {formatCount(row.longer)} / {formatCount(row.shorter)}
                </td>
                <td className="px-2 py-1.5 font-medium">{row.compared ? signedNm(row.total) : "–"}</td>
                <td className="px-2 py-1.5">
                  {/* from the middle to the right for more, to the left for less */}
                  <div className="relative h-2 w-full" aria-hidden="true">
                    <div className="absolute inset-y-0 left-1/2 w-px bg-white/30" />
                    {row.total !== 0 && largest > 0 && (
                      <div
                        className="absolute inset-y-0 rounded-sm"
                        style={{
                          width: `${(50 * Math.abs(row.total)) / largest}%`,
                          backgroundColor: row.total > 0 ? MORE : LESS,
                          ...(row.total > 0 ? { left: "50%" } : { right: "50%" }),
                        }}
                      />
                    )}
                  </div>
                </td>
                <td className="px-2 py-1.5">{signedNm(row.mean)}</td>
                <td className="px-2 py-1.5">{signedNm(row.median)}</td>
                <td className="px-2 py-1.5">{signedNm(row.worst)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > limit && (
        <button type="button" className={`${BUTTON} w-full`} onClick={() => setLimit(limit + PAGE)}>
          <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          Show {Math.min(PAGE, rows.length - limit)} more of {formatCount(rows.length)}
        </button>
      )}
    </section>
  );
}
