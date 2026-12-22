"use client";

import { MapPin } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import ComplexityBottomControls from "@/components/ComplexityBottomControls";
import Header from "@/components/Header";
import PageLoadingIndicator from "@/components/PageLoadingIndicator";
import SidePanelToggleButton from "@/components/SidePanelToggleButton";
import ComponentDetailPanel from "@/components/dynamic-rad/ComponentDetailPanel";
import ComputeDialog from "@/components/dynamic-rad/ComputeDialog";
import DynamicRadCanvas from "@/components/dynamic-rad/DynamicRadCanvas";
import EditBasketPanel from "@/components/dynamic-rad/EditBasketPanel";
import FlightTimeChart from "@/components/dynamic-rad/FlightTimeChart";
import MapDisplayPanel, { type MapDisplay } from "@/components/dynamic-rad/MapDisplayPanel";
import PlacesPanel from "@/components/dynamic-rad/PlacesPanel";
import PlanPanel from "@/components/dynamic-rad/PlanPanel";
import ResultsDialog from "@/components/dynamic-rad/ResultsDialog";
import RuleEditorDialog, { type EditorTarget } from "@/components/dynamic-rad/RuleEditorDialog";
import RulesPanel from "@/components/dynamic-rad/RulesPanel";
import { FlightMarksContext, flightKey, routesOfMarks, withMeasureMark, type FlightMark, type FlightTarget } from "@/components/dynamic-rad/flightMarks";
import { RuleShapesContext, type DrawnRule } from "@/components/dynamic-rad/ruleShapeMarks";
import { PANEL, Problem, RULES_ICON, Segmented } from "@/components/dynamic-rad/ui";
import { PlanAirspaceInfoPanel, PlanHotspotPanel } from "@/components/plan-day/PlanAirspacePanels";
import TvDemandEffect from "@/components/plan-day/TvDemandEffect";
import { usePlanDay } from "@/components/plan-day/usePlanDay";
import { useRadBasket } from "@/components/dynamic-rad/useRadBasket";
import { errorText, useRadJob } from "@/components/dynamic-rad/useRadJob";
import DraftsDialog from "@/components/drafts/DraftsDialog";
import KeptChanges from "@/components/drafts/KeptChanges";
import { settleDraft, useDraftChoice } from "@/components/drafts/useDraftChoice";
import { editLine, mergeEdits, rerouteEdits, ruleEdits } from "@/lib/drafts";
import { useResourceDateGuard } from "@/components/useResourceDateGuard";
import { useSimStore } from "@/components/useSimStore";
import {
  activeEdits,
  basketFromEdits,
  basketKey,
  changedRoutes,
  dynamicRadApi,
  editsKey,
  filterComponents,
  forgetOtherTrajectories,
  layOverBase,
  type BasketItem,
  type ComponentDetail,
  type ComponentsResponse,
  type DynamicRadStatus,
  type PlaceFilter,
  type PlanTrajectories,
  type PreviewResult,
  type ResultPayload,
  type RuleListItem,
  formatCount,
} from "@/lib/dynamicRad";
import type { Trajectory } from "@/lib/models";
import { isDrawn, type LegendKey } from "@/lib/ruleShapes";

type View = { components: ComponentsResponse; trajectories: PlanTrajectories };

const ALL_PLACES: PlaceFilter = { text: "", groups: { area: true, route: true, aerodrome: true } };
/** Groups of flights that can be brought out on the map at once; one more takes the place of the oldest. */
const MOST_MARKS = 6;
const PREVIEW_MARK = "preview";
/** Rules that can be drawn on the map at once; one more takes the place of the oldest. */
const MOST_RULES = 8;
const ALL_SHOWN: MapDisplay = { places: true, flights: true, before: true, after: true, names: true, times: true };
const NO_FLIGHTS: Trajectory[] = [];

export default function DynamicRadPage() {
  const { hydrated, ready, user, resourceDate } = useResourceDateGuard();
  if (!hydrated || !ready || !user) return null;
  return <DynamicRad key={resourceDate ?? "none"} />;
}

function DynamicRad() {
  const resourceStateEpoch = useSimStore((state) => state.resourceStateEpoch);
  const basket = useRadBasket();

  const [status, setStatus] = useState<DynamicRadStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const planId = useDraftChoice((state) => state.plan);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [keepScenarios, setKeepScenarios] = useState(true);
  const [side, setSide] = useState<"after" | "before">("after");
  const [views, setViews] = useState<Record<string, View>>({});
  const [tab, setTab] = useState<"places" | "rules">("places");
  const [filter, setFilter] = useState<PlaceFilter>(ALL_PLACES);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ComponentDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [computeOpen, setComputeOpen] = useState(false);
  const [resultOpen, setResultOpen] = useState(false);
  const [result, setResult] = useState<ResultPayload | null>(null);
  const [resultError, setResultError] = useState<string | null>(null);
  const [resultAttempt, setResultAttempt] = useState(0);
  const [marks, setMarks] = useState<FlightMark[]>([]);
  const [finding, setFinding] = useState<{ key: string; label: string } | null>(null);
  const [markError, setMarkError] = useState<string | null>(null);
  /** The group that was added last: the map moves to it. */
  const [lastMark, setLastMark] = useState<string | null>(null);
  const [display, setDisplay] = useState<MapDisplay>(ALL_SHOWN);
  const [drawnRules, setDrawnRules] = useState<DrawnRule[]>([]);
  const [ruleLoading, setRuleLoading] = useState<string | null>(null);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [hiddenRoles, setHiddenRoles] = useState<ReadonlySet<LegendKey>>(new Set());
  const [focus, setFocus] = useState<{ key: string; bounds: [number, number, number, number] } | null>(null);
  const [leftHidden, setLeftHidden] = useState(false);
  const [rightHidden, setRightHidden] = useState(false);
  const [basketSmall, setBasketSmall] = useState(false);

  // -- plans -------------------------------------------------------------------------------------------------------------
  const loadStatus = useCallback(async () => {
    try {
      const next = await dynamicRadApi.status();
      setStatus(next);
      settleDraft(next);
      setProblem(null);
      void forgetOtherTrajectories(next.plans.map((item) => item.plan));
      return next;
    } catch (reason) {
      setProblem(errorText(reason));
      return null;
    }
  }, []);

  const plan = status?.plans.find((item) => item.plan === planId) ?? null;
  const base = plan?.base ? (status?.plans.find((item) => item.plan === plan.base) ?? null) : plan;
  const baseId = plan?.base ?? plan?.plan ?? null;
  const shownId = plan && (side === "before" ? baseId : plan.plan);

  const prepare = useRadJob<{ plan: string }>((job) => {
    if (job.status === "done") void loadStatus();
  });
  const preview = useRadJob<PreviewResult>();
  const compute = useRadJob<{ plan: string }>(async (job) => {
    const made = job.status === "done" ? job.result?.plan : null;
    if (!made || !(await loadStatus())) return;
    showPlan(made);
    setComputeOpen(false);
    setResultOpen(true);
  });

  const showPlan = (id: string) => {
    if (status) useDraftChoice.getState().choose(status.date, id);
    setSide("after");
    setMarks([]);
    setMarkError(null);
  };

  const { adopt: adoptPrepare } = prepare;
  const { adopt: adoptCompute } = compute;
  useEffect(() => {
    let left = false;
    void loadStatus().then((next) => {
      if (left || !next) return;
      // a page that was reloaded picks up what is still running
      for (const job of next.jobs) {
        if (job.kind === "compute") adoptCompute(job as Parameters<typeof adoptCompute>[0]);
        if (job.kind === "prepare") adoptPrepare(job as Parameters<typeof adoptPrepare>[0]);
      }
    });
    return () => {
      left = true;
    };
  }, [adoptCompute, adoptPrepare, loadStatus]);

  // -- what the map shows ------------------------------------------------------------------------------------------------
  const wanted = useMemo(
    () => [...new Set([plan?.plan, baseId])].filter((id): id is string => !!id && !!status?.plans.find((item) => item.plan === id)?.ready),
    [baseId, plan?.plan, status?.plans],
  );
  const missing = wanted.filter((id) => !views[id]).join("|");
  useEffect(() => {
    if (!missing) return;
    const abort = new AbortController();
    void Promise.all(
      missing.split("|").map(async (id) => {
        const [components, trajectories] = await Promise.all([
          dynamicRadApi.components(id, abort.signal),
          dynamicRadApi.trajectories(id, abort.signal),
        ]);
        return [id, { components, trajectories }] as const;
      }),
    )
      // earlier plans are dropped: a full day is large
      .then((loaded) => setViews((now) => Object.fromEntries([...Object.entries(now).filter(([id]) => wanted.includes(id)), ...loaded])))
      .catch((reason) => {
        if (!abort.signal.aborted) setProblem(errorText(reason));
      });
    return () => abort.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing]);

  const shownView = shownId ? views[shownId] : undefined;
  // hotspots and the Airspace Information panel read the planner routes of the plan that is shown
  const planDay = usePlanDay(shownView ? (shownId ?? null) : null);
  const baseView = baseId ? views[baseId] : undefined;
  const editedView = plan?.base ? views[plan.plan] : undefined;

  const planned = useMemo<Trajectory[]>(() => {
    if (!baseView) return [];
    return editedView && side === "after" ? layOverBase(baseView.trajectories, editedView.trajectories) : baseView.trajectories.flights;
  }, [baseView, editedView, side]);
  const changed = useMemo(
    () => (baseView && editedView ? changedRoutes(baseView.trajectories, editedView.trajectories) : { before: [], after: [] }),
    [baseView, editedView],
  );
  const drawnRoutes = useMemo(() => routesOfMarks(changed, marks), [changed, marks]);
  // The store shifts the flights by the delays of the timeline, and gives them to the search box and the clock.
  const [tracks, setTracks] = useState<Trajectory[]>([]);
  useEffect(() => {
    setTracks(useSimStore.getState().setBaselineFlights(planned));
  }, [planned, resourceStateEpoch]);
  // Some pages load the filed flights only when the store has none, so the planned ones must not stay behind.
  useEffect(() => {
    const sim = useSimStore.getState();
    sim.setFocusMode(false);
    sim.setFocusFlightIds(new Set());
    return () => {
      const last = useSimStore.getState();
      last.setBaselineFlights([]);
      last.setFocusMode(false);
      last.setFocusFlightIds(new Set());
    };
  }, []);
  const callsigns = useMemo(
    () => new Map(planned.filter((track) => track.callSign).map((track) => [track.flightId, track.callSign as string])),
    [planned],
  );
  const highlight = useMemo(() => {
    const ids = new Set(marks.flatMap((mark) => mark.ids));
    return ids.size ? tracks.filter((track) => ids.has(track.flightId)) : [];
  }, [marks, tracks]);

  // -- flights brought out on the map ------------------------------------------------------------------------------------
  const addMark = useCallback((mark: FlightMark) => {
    setMarks((now) => [...now.filter((item) => item.key !== mark.key).slice(1 - MOST_MARKS), mark]);
    setLastMark(mark.key);
    setDisplay((now) => (now.flights ? now : { ...now, flights: true }));
  }, []);
  const asked = useRef<string | null>(null);
  const toggleFlights = useCallback(
    async (target: FlightTarget) => {
      const key = flightKey(target);
      setMarkError(null);
      let shown = false;
      setMarks((now) => {
        shown = now.some((item) => item.key === key);
        return shown ? now.filter((item) => item.key !== key) : now;
      });
      if (shown || asked.current === key) return;
      asked.current = key;
      setFinding({ key, label: `Finding the flights of ${target.label}…` });
      try {
        const found = await dynamicRadApi.ruleFlights(target.plan, "rule" in target ? { rule: target.rule } : { componentId: target.componentId });
        if (asked.current !== key) return; // another one was asked for meanwhile
        if (found.flights.length) addMark({ key, label: target.label, ids: found.flights });
        else setMarkError(`${target.label} makes no flight of this plan longer.`);
      } catch (reason) {
        if (asked.current === key) setMarkError(errorText(reason));
      } finally {
        if (asked.current === key) {
          asked.current = null;
          setFinding(null);
        }
      }
    },
    [addMark],
  );
  const flightMarks = useMemo(
    () => ({ shown: new Set(marks.map((mark) => mark.key)), loading: finding?.key ?? null, toggle: (target: FlightTarget) => void toggleFlights(target) }),
    [finding, marks, toggleFlights],
  );

  // -- rules drawn on the map ---------------------------------------------------------------------------------------------
  const focusCount = useRef(0);
  const askedRule = useRef<string | null>(null);
  const toggleRule = useCallback(async (rule: string) => {
    setRuleError(null);
    let shown = false;
    setDrawnRules((now) => {
      shown = now.some((item) => item.shape.rule === rule);
      return shown ? now.filter((item) => item.shape.rule !== rule) : now;
    });
    if (shown || askedRule.current === rule) return;
    askedRule.current = rule;
    setRuleLoading(rule);
    try {
      const shape = { ...(await dynamicRadApi.ruleShape(rule)), rule };
      if (askedRule.current !== rule) return; // another one was asked for meanwhile
      setDrawnRules((now) => [...now.filter((item) => item.shape.rule !== rule).slice(1 - MOST_RULES), { shape, visible: true }]);
      if (shape.bounds) setFocus({ key: `${rule} ${++focusCount.current}`, bounds: shape.bounds });
      if (!isDrawn(shape)) setRuleError(`Nothing that ${rule} names has a place on the map${shape.undrawn.length ? `: ${shape.undrawn.slice(0, 6).join(", ")}` : ""}.`);
    } catch (reason) {
      if (askedRule.current === rule) setRuleError(errorText(reason));
    } finally {
      if (askedRule.current === rule) {
        askedRule.current = null;
        setRuleLoading(null);
      }
    }
  }, []);
  const ruleShapes = useMemo(
    () => ({ shown: new Set(drawnRules.map((item) => item.shape.rule)), loading: ruleLoading, toggle: (rule: string) => void toggleRule(rule) }),
    [drawnRules, ruleLoading, toggleRule],
  );
  const shapes = useMemo(() => drawnRules.filter((item) => item.visible).map((item) => item.shape), [drawnRules]);

  const components = useMemo(() => shownView?.components.components ?? [], [shownView]);
  const places = useMemo(() => filterComponents(components, filter), [components, filter]);
  const largestNm = baseView?.components.components[0]?.nm ?? components[0]?.nm ?? 0;

  // -- one place ---------------------------------------------------------------------------------------------------------
  const selected = components.find((item) => item.id === selectedId) ?? null;
  const countsReady = status?.plans.find((item) => item.plan === shownId)?.counts_ready ?? false;
  const selectedKey = selected?.id ?? null;
  useEffect(() => {
    setDetail(null);
    setDetailError(null);
    if (!selectedKey || !shownId) return;
    const abort = new AbortController();
    dynamicRadApi
      .component(shownId, selectedKey, abort.signal)
      .then(setDetail)
      .catch((reason) => {
        if (!abort.signal.aborted) setDetailError(errorText(reason));
      });
    return () => abort.abort();
  }, [countsReady, detailAttempt, selectedKey, shownId]);

  const openPlace = (id: string | null) => {
    setSelectedId(id);
    if (id) setRightHidden(false);
  };
  const openPlaceOf = (rule: RuleListItem) => {
    if (!rule.place) return;
    const id = `${rule.place.kind}:${rule.place.label}`;
    const found = components.find((item) => item.id === id || item.also.includes(rule.place!.label));
    if (found) openPlace(found.id);
    else setFilter({ ...ALL_PLACES, text: rule.place.label });
    if (!found) setTab("places");
  };

  // -- edits -------------------------------------------------------------------------------------------------------------
  const editable = useCallback((annex: string) => !!status?.annexes.some((item) => item.key === annex), [status?.annexes]);
  const put = (item: BasketItem) => {
    basket.put(item);
    setEditor(null);
    setRightHidden(false);
    setBasketSmall(false);
  };
  const cancelRule = (rule: { rule_id: string; annex: string; text: string; nm: number; flights: number }, place: string) =>
    put({
      key: basketKey(rule.annex, rule.rule_id),
      op: "remove",
      annex: rule.annex,
      ruleId: rule.rule_id,
      enabled: true,
      fields: {},
      original: {},
      text: rule.text,
      place,
      nm: rule.nm,
      flights: rule.flights,
    });

  // the draft on the map may have reroute scenarios on: they are changed on their own page, and kept here
  const planEdits = plan?.base ? plan.edits : null;
  const keptEdits = useMemo(() => (planEdits ? rerouteEdits(planEdits) : []), [planEdits]);
  const edits = useMemo(
    () => mergeEdits(activeEdits(basket.items), keepScenarios ? keptEdits : []),
    [basket.items, keepScenarios, keptEdits],
  );
  const wantedEdits = editsKey(edits);
  const existing = status?.plans.find((item) => item.base === baseId && item.counts_ready && item.ready && editsKey(item.edits) === wantedEdits) ?? null;
  const previewed = useRef("");
  const check = (again = false) => {
    setComputeOpen(true);
    const key = `${baseId} ${wantedEdits}`;
    if (!baseId || (!again && previewed.current === key && preview.job?.status !== "failed" && !preview.error)) return;
    previewed.current = key;
    compute.reset();
    void preview.start(() => dynamicRadApi.preview(baseId, edits));
  };

  // the rule edits that belong to the plan on the map
  const planRuleEdits = useMemo(() => (planEdits ? ruleEdits(planEdits) : []), [planEdits]);
  const canReset = planRuleEdits.length > 0 && editsKey(planRuleEdits) !== editsKey(activeEdits(basket.items));

  // -- the effect of the plan on the map ----------------------------------------------------------------------------------
  const resultPlan = plan?.base ? plan.plan : null;
  useEffect(() => {
    setResult(null);
    setResultError(null);
    if (!resultPlan || !resultOpen) return;
    const abort = new AbortController();
    dynamicRadApi
      .result(resultPlan, abort.signal)
      .then(setResult)
      .catch((reason) => {
        if (!abort.signal.aborted) setResultError(errorText(reason));
      });
    return () => abort.abort();
  }, [resultAttempt, resultOpen, resultPlan]);

  const showMeasure = (rule: string, label: string, ids: string[]) => {
    setMarks((now) => withMeasureMark(now, rule, label, ids));
    setLastMark(`measure ${rule} ${Date.now()}`); // the map moves there, also a second time
    setSide("after");
    setDisplay((now) => ({ ...now, flights: true, before: true, after: true }));
    setResultOpen(false);
  };
  const showFlight = (flightId: string) => {
    const track = tracks.find((item) => item.flightId === flightId);
    if (!track) return;
    setResultOpen(false);
    const sim = useSimStore.getState();
    if (sim.t < track.t0 || sim.t > track.t1) sim.setT((track.t0 + track.t1) / 2);
    sim.setFocusMode(true);
    sim.setFocusFlightIds(new Set([flightId]));
    window.dispatchEvent(new CustomEvent("flight-search-select", { detail: { flight: track } }));
  };

  const running = compute.active ? (compute.job?.stages.find((stage) => stage.status === "running")?.label ?? "waiting") : null;
  const loading = !problem && (!status || (wanted.length > 0 && !!missing));
  const column = "absolute top-0 z-40 flex h-screen flex-col gap-4 overflow-y-auto no-scrollbar pb-28 pt-16 pointer-events-none transition-all duration-300 ease-in-out";

  return (
    <FlightMarksContext.Provider value={flightMarks}>
    <RuleShapesContext.Provider value={ruleShapes}>
    <main className="relative h-screen w-screen overflow-clip bg-slate-900">
      <Header />
      <DynamicRadCanvas
        tracks={tracks}
        components={places}
        largestNm={largestNm}
        selectedId={selectedId}
        onSelect={openPlace}
        outline={detail?.outline ?? null}
        changedBefore={side === "after" && display.before ? drawnRoutes.before : undefined}
        changedAfter={side === "after" && display.after ? drawnRoutes.after : undefined}
        highlight={display.flights ? highlight : NO_FLIGHTS}
        fitKey={lastMark}
        showPlaces={display.places}
        shapes={shapes}
        hiddenRoles={hiddenRoles}
        showShapeNames={display.names}
        focus={focus}
        airspacePanels
      />
      <PageLoadingIndicator visible={loading} text="Loading the planned routes..." />

      <SidePanelToggleButton side="left" minimized={leftHidden} onToggle={() => setLeftHidden(!leftHidden)} panelGroupLabel="places and rules" />
      <div
        data-bottom-controls-blocker="left"
        style={{ transform: leftHidden ? "translateX(calc(-100% - 1.5rem))" : "none" }}
        className={`${column} left-4 w-[380px] ${leftHidden ? "opacity-0" : "opacity-100"}`}
      >
        <div className={`${PANEL} pointer-events-auto shrink-0 p-4`}>
          {problem && (
            <Problem
              onRetry={() => {
                setViews({});
                void loadStatus();
              }}
            >
              {problem}
            </Problem>
          )}
          {status && (
            <PlanPanel
              status={status}
              plan={plan}
              base={base}
              onPlan={showPlan}
              side={side}
              onSide={setSide}
              totals={shownView?.components.totals ?? null}
              baseTotals={baseView?.components.totals ?? null}
              prepare={{ job: prepare.job, error: prepare.error, onStart: (id) => void prepare.start(() => dynamicRadApi.prepare(id)) }}
              newRoutes={editedView?.trajectories.newRoute.length ?? null}
              onResults={() => setResultOpen(true)}
              onManage={() => setDraftsOpen(true)}
              words={keptEdits.length ? { changes: "the changes" } : undefined}
            />
          )}
        </div>
        {display.times && highlight.length > 0 && (
          <div className={`${PANEL} pointer-events-auto shrink-0 px-4 pb-2 pt-3`}>
            <FlightTimeChart
              flights={highlight}
              label={`${formatCount(highlight.length)} ${highlight.length === 1 ? "flight" : "flights"} of ${marks.length === 1 ? marks[0].label : `${marks.length} groups`}`}
            />
          </div>
        )}
        {shownView && (
          <div className="pointer-events-auto shrink-0">
            <PlanHotspotPanel day={planDay} />
          </div>
        )}
        {shownView && baseId && (
          <div className={`${PANEL} pointer-events-auto space-y-3 p-4`}>
            <Segmented
              label="List"
              value={tab}
              onChange={setTab}
              options={[
                { value: "places", label: "Places", icon: MapPin },
                { value: "rules", label: "RAD rules", icon: RULES_ICON },
              ]}
            />
            {/* both stay mounted, so that a search is still there after a look at the other list */}
            <div hidden={tab !== "places"}>
              <PlacesPanel
                totals={shownView.components.totals}
                shown={places}
                total={components.length}
                filter={filter}
                onFilter={setFilter}
                selectedId={selectedId}
                onSelect={openPlace}
              />
            </div>
            <div hidden={tab !== "rules"}>
              <RulesPanel
                plan={baseId}
                basket={basket.items}
                onEdit={(ruleId) => setEditor({ mode: "rule", ruleId })}
                onCancelRule={(rule) => cancelRule(rule, rule.place?.label ?? "")}
                onUndo={basket.remove}
                onNew={() => setEditor({ mode: "new" })}
                onOpenPlace={openPlaceOf}
              />
            </div>
          </div>
        )}
      </div>

      {shownView && (
        <>
          <SidePanelToggleButton side="right" minimized={rightHidden} onToggle={() => setRightHidden(!rightHidden)} panelGroupLabel="details and edit basket" />
          <div
            data-bottom-controls-blocker="right"
            style={{ transform: rightHidden ? "translateX(calc(100% + 1.5rem))" : "none" }}
            className={`${column} right-4 w-[440px] ${rightHidden ? "opacity-0" : "opacity-100"}`}
          >
            <div className="pointer-events-auto flex shrink-0 flex-col">
              <EditBasketPanel
                plan={baseId ?? ""}
                items={basket.items}
                annexes={status?.annexes ?? []}
                minimized={basketSmall}
                onMinimize={setBasketSmall}
                onToggle={basket.toggle}
                onToggleAll={basket.setAllEnabled}
                onDelete={basket.remove}
                onEdit={(item) => setEditor(item.op === "add" ? { mode: "new", item } : { mode: "rule", ruleId: item.ruleId })}
                onClear={basket.clear}
                onReset={canReset ? () => basket.replaceAll(basketFromEdits(planRuleEdits)) : null}
                kept={
                  <KeptChanges
                    what="Reroute scenarios"
                    page="Reroute Scenarios"
                    lines={keptEdits.map(editLine)}
                    keep={keepScenarios}
                    onKeep={setKeepScenarios}
                  />
                }
                onCheck={() => check()}
                running={running}
                onShowRun={() => setComputeOpen(true)}
              />
            </div>
            <div className="pointer-events-auto shrink-0 empty:hidden">
              <PlanAirspaceInfoPanel day={planDay} />
            </div>
            {selected && (
              <div className="pointer-events-auto">
                <ComponentDetailPanel
                  key={selected.id}
                  plan={shownId ?? ""}
                  item={selected}
                  detail={detail?.id === selected.id ? detail : null}
                  error={detailError}
                  onRetry={() => setDetailAttempt(detailAttempt + 1)}
                  totalNm={shownView.components.totals.gap_nm}
                  countsReady={countsReady}
                  basket={basket.items}
                  editable={editable}
                  onClose={() => setSelectedId(null)}
                  onEdit={(ruleId) => setEditor({ mode: "rule", ruleId })}
                  onCancelRule={(rule) => cancelRule(rule, selected.name)}
                  onUndo={basket.remove}
                />
              </div>
            )}
          </div>
        </>
      )}

      <ComplexityBottomControls
        airspaceToggle
        below={
          shownView && (
            <MapDisplayPanel
              display={display}
              onDisplay={setDisplay}
              changed={plan?.base && side === "after" ? { before: drawnRoutes.before.length, after: drawnRoutes.after.length } : null}
              marks={marks}
              drawn={highlight.length}
              finding={finding?.label ?? null}
              onUnmark={(key) => setMarks((now) => (key ? now.filter((mark) => mark.key !== key) : []))}
              rules={drawnRules}
              ruleLoading={ruleLoading}
              hiddenRoles={hiddenRoles}
              onRole={(key) =>
                setHiddenRoles((now) => {
                  const next = new Set(now);
                  if (!next.delete(key)) next.add(key);
                  return next;
                })
              }
              onRuleVisible={(rule) => setDrawnRules((now) => now.map((item) => (item.shape.rule === rule ? { ...item, visible: !item.visible } : item)))}
              onRuleFocus={(rule) => {
                const bounds = drawnRules.find((item) => item.shape.rule === rule)?.shape.bounds;
                if (!bounds) return;
                setDrawnRules((now) => now.map((item) => (item.shape.rule === rule ? { ...item, visible: true } : item)));
                setFocus({ key: `${rule} ${++focusCount.current}`, bounds });
              }}
              onRuleRemove={(rule) => {
                setDrawnRules((now) => (rule ? now.filter((item) => item.shape.rule !== rule) : []));
                setRuleError(null);
              }}
              problem={markError ?? ruleError}
            />
          )
        }
      />

      {baseId && status && (
        <RuleEditorDialog
          plan={baseId}
          target={editor}
          annexes={status.annexes}
          basket={basket.items}
          onClose={() => setEditor(null)}
          onSave={put}
          onRemoveEdit={basket.remove}
        />
      )}
      <DraftsDialog
        open={draftsOpen}
        onClose={() => setDraftsOpen(false)}
        current={plan?.plan ?? null}
        onOpenDraft={showPlan}
        onChanged={(removed) => {
          // the draft on the map is gone: its base plan takes its place
          if (removed?.base && removed.plan === planId && status) useDraftChoice.getState().choose(status.date, removed.base);
          void loadStatus();
        }}
      />
      <ComputeDialog
        open={computeOpen}
        onClose={() => setComputeOpen(false)}
        totalFlights={base?.flights ?? null}
        preview={{ job: preview.job, error: preview.error, onRetry: () => check(true) }}
        compute={{ job: compute.job, error: compute.error, onCancel: () => void compute.cancel() }}
        onCompute={(label, flights) => {
          if (baseId) void compute.start(() => dynamicRadApi.compute(baseId, edits, label, flights));
        }}
        onShowFlights={(ids) => {
          addMark({ key: PREVIEW_MARK, label: "affected by the edits", ids });
          setSide("before");
          setComputeOpen(false);
        }}
        existing={existing?.plan ?? null}
        onOpenExisting={() => {
          if (!existing) return;
          showPlan(existing.plan);
          setComputeOpen(false);
          setResultOpen(true);
        }}
      />
      <ResultsDialog
        open={resultOpen && resultPlan !== null}
        onClose={() => setResultOpen(false)}
        result={result}
        error={resultError}
        onRetry={() => setResultAttempt(resultAttempt + 1)}
        routes={changed}
        callsigns={callsigns}
        onShowFlight={showFlight}
        onShowMeasure={showMeasure}
        volumes={resultPlan ? <TvDemandEffect key={resultPlan} plan={resultPlan} /> : undefined}
      />
    </main>
    </RuleShapesContext.Provider>
    </FlightMarksContext.Provider>
  );
}
