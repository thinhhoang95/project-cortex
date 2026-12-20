"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import ComplexityBottomControls from "@/components/ComplexityBottomControls";
import Header from "@/components/Header";
import PageLoadingIndicator from "@/components/PageLoadingIndicator";
import SidePanelToggleButton from "@/components/SidePanelToggleButton";
import ComputeDialog from "@/components/dynamic-rad/ComputeDialog";
import DynamicRadCanvas from "@/components/dynamic-rad/DynamicRadCanvas";
import FlightTimeChart from "@/components/dynamic-rad/FlightTimeChart";
import MapDisplayPanel, { type MapDisplay } from "@/components/dynamic-rad/MapDisplayPanel";
import PlanPanel from "@/components/dynamic-rad/PlanPanel";
import ResultsDialog from "@/components/dynamic-rad/ResultsDialog";
import type { FlightMark } from "@/components/dynamic-rad/flightMarks";
import { RuleShapesContext, type DrawnRule } from "@/components/dynamic-rad/ruleShapeMarks";
import { PANEL, Problem } from "@/components/dynamic-rad/ui";
import { errorText, useRadJob } from "@/components/dynamic-rad/useRadJob";
import DraftsDialog from "@/components/drafts/DraftsDialog";
import KeptChanges from "@/components/drafts/KeptChanges";
import { settleDraft, useDraftChoice } from "@/components/drafts/useDraftChoice";
import { editLine } from "@/lib/drafts";
import ScenarioBasketPanel from "@/components/reroute-scenarios/ScenarioBasketPanel";
import ScenarioDetailPanel from "@/components/reroute-scenarios/ScenarioDetailPanel";
import { PlanAirspaceInfoPanel, PlanHotspotPanel } from "@/components/plan-day/PlanAirspacePanels";
import TvDemandEffect from "@/components/plan-day/TvDemandEffect";
import { usePlanDay } from "@/components/plan-day/usePlanDay";
import ScenariosPanel from "@/components/reroute-scenarios/ScenariosPanel";
import { useScenarioBasket } from "@/components/reroute-scenarios/useScenarioBasket";
import { useResourceDateGuard } from "@/components/useResourceDateGuard";
import { useSimStore } from "@/components/useSimStore";
import {
  changedRoutes,
  dynamicRadApi,
  editsKey,
  forgetOtherTrajectories,
  formatCount,
  layOverBase,
  type PlanTrajectories,
  type PreviewResult,
  type RadComponent,
  type ResultPayload,
  type RuleEdit,
} from "@/lib/dynamicRad";
import type { Trajectory } from "@/lib/models";
import {
  activationsKey,
  activationsText,
  activeActivations,
  basketFromActivations,
  basketItem,
  defaultWindow,
  rerouteScenarioApi,
  scenarioOfRule,
  type Activation,
  type RerouteStatus,
  type Scenario,
} from "@/lib/rerouteScenarios";
import { isDrawn, type LegendKey } from "@/lib/ruleShapes";

// The page of the published reroute scenarios. A scenario that is switched on is a rule edit for the RAD2 planner, so the
// map, the jobs and the results are those of the Dynamic RAD page; this page adds the scenarios and their basket. All
// routes are the planner's, before and after.

/** Scenarios that can be drawn on the map at once; one more takes the place of the oldest. */
const MOST_SHAPES = 8;
const PREVIEW_MARK = "preview";
const ALL_SHOWN: MapDisplay = { places: false, flights: true, before: true, after: true, names: true, times: true };
const NO_FLIGHTS: Trajectory[] = [];
const NO_PLACES: RadComponent[] = [];
const WORDS = { one: "scenario", changes: "the scenarios" };
/** What was laid over the base plan, for the head of the results: the scenarios, and the RAD rule edits if any. */
function changesText(on: Activation[], rules: RuleEdit[]): string {
  const scenarios = on.length ? `${activationsText(on)} UTC` : "";
  const edits = rules.length ? `${rules.length} RAD rule ${rules.length === 1 ? "edit" : "edits"} (${rules.map(editLine).join(", ")})` : "";
  return [scenarios, edits].filter(Boolean).join(", and ");
}

const PLAN_WORDS = { title: "Reroute scenarios", of: "Planner routes of", changes: "the scenarios" };
const COMPUTE_WORDS = { changes: "the scenarios", one: "Scenario", labelExample: "e.g. marseille-afternoon", nameLabel: "Name of this simulation (optional)" };

export default function RerouteScenariosPage() {
  const { hydrated, ready, user, resourceDate } = useResourceDateGuard();
  if (!hydrated || !ready || !user) return null;
  return <RerouteScenarios key={resourceDate ?? "none"} />;
}

function RerouteScenarios() {
  const resourceStateEpoch = useSimStore((state) => state.resourceStateEpoch);
  const basket = useScenarioBasket();

  const [status, setStatus] = useState<RerouteStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const planId = useDraftChoice((state) => state.plan);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [keepRules, setKeepRules] = useState(true);
  const [side, setSide] = useState<"after" | "before">("after");
  const [routes, setRoutes] = useState<Record<string, PlanTrajectories>>({});
  const [opened, setOpened] = useState<Scenario | null>(null);
  const [computeOpen, setComputeOpen] = useState(false);
  const [resultOpen, setResultOpen] = useState(false);
  const [result, setResult] = useState<ResultPayload | null>(null);
  const [resultError, setResultError] = useState<string | null>(null);
  const [resultAttempt, setResultAttempt] = useState(0);
  const [marks, setMarks] = useState<FlightMark[]>([]);
  const [lastMark, setLastMark] = useState<string | null>(null);
  const [display, setDisplay] = useState<MapDisplay>(ALL_SHOWN);
  const [drawn, setDrawn] = useState<DrawnRule[]>([]);
  const [shapeLoading, setShapeLoading] = useState<string | null>(null);
  const [shapeError, setShapeError] = useState<string | null>(null);
  const [hiddenRoles, setHiddenRoles] = useState<ReadonlySet<LegendKey>>(new Set());
  const [focus, setFocus] = useState<{ key: string; bounds: [number, number, number, number] } | null>(null);
  const [leftHidden, setLeftHidden] = useState(false);
  const [rightHidden, setRightHidden] = useState(false);
  const [basketSmall, setBasketSmall] = useState(false);

  // -- plans -------------------------------------------------------------------------------------------------------------
  const loadStatus = useCallback(async () => {
    try {
      const next = await rerouteScenarioApi.status();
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

  // -- the planner's routes -------------------------------------------------------------------------------------------------
  const wanted = useMemo(
    () => [...new Set([plan?.plan, baseId])].filter((id): id is string => !!id && !!status?.plans.find((item) => item.plan === id)?.ready),
    [baseId, plan?.plan, status?.plans],
  );
  const missing = wanted.filter((id) => !routes[id]).join("|");
  useEffect(() => {
    if (!missing) return;
    const abort = new AbortController();
    void Promise.all(missing.split("|").map(async (id) => [id, await dynamicRadApi.trajectories(id, abort.signal)] as const))
      // earlier plans are dropped: a full day is large
      .then((loaded) => setRoutes((now) => Object.fromEntries([...Object.entries(now).filter(([id]) => wanted.includes(id)), ...loaded])))
      .catch((reason) => {
        if (!abort.signal.aborted) setProblem(errorText(reason));
      });
    return () => abort.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing]);

  const baseRoutes = baseId ? routes[baseId] : undefined;
  // hotspots and the Airspace Information panel read the planner routes of the plan that is shown
  const planDay = usePlanDay(baseRoutes ? (shownId ?? null) : null);
  const editedRoutes = plan?.base ? routes[plan.plan] : undefined;
  const planned = useMemo<Trajectory[]>(() => {
    if (!baseRoutes) return [];
    return editedRoutes && side === "after" ? layOverBase(baseRoutes, editedRoutes) : baseRoutes.flights;
  }, [baseRoutes, editedRoutes, side]);
  const changed = useMemo(
    () => (baseRoutes && editedRoutes ? changedRoutes(baseRoutes, editedRoutes) : { before: [], after: [] }),
    [baseRoutes, editedRoutes],
  );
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

  // -- scenarios drawn on the map -------------------------------------------------------------------------------------------
  const focusCount = useRef(0);
  const asked = useRef<string | null>(null);
  const toggleShape = useCallback(async (id: string, keep = false) => {
    setShapeError(null);
    let shown = false;
    setDrawn((now) => {
      shown = now.some((item) => item.shape.rule === id);
      return shown && !keep ? now.filter((item) => item.shape.rule !== id) : now;
    });
    if (shown || asked.current === id) return;
    asked.current = id;
    setShapeLoading(id);
    try {
      const shape = await rerouteScenarioApi.shape(id);
      if (asked.current !== id) return; // another one was asked for meanwhile
      setDrawn((now) => [...now.filter((item) => item.shape.rule !== id).slice(1 - MOST_SHAPES), { shape, visible: true }]);
      if (shape.bounds) setFocus({ key: `${id} ${++focusCount.current}`, bounds: shape.bounds });
      if (!isDrawn(shape)) setShapeError(`Nothing that ${id} names has a place on the map.`);
    } catch (reason) {
      if (asked.current === id) setShapeError(errorText(reason));
    } finally {
      if (asked.current === id) {
        asked.current = null;
        setShapeLoading(null);
      }
    }
  }, []);
  const shapeMarks = useMemo(
    () => ({ shown: new Set(drawn.map((item) => item.shape.rule)), loading: shapeLoading, toggle: (id: string) => void toggleShape(id) }),
    [drawn, shapeLoading, toggleShape],
  );
  const shapes = useMemo(() => drawn.filter((item) => item.visible).map((item) => item.shape), [drawn]);

  // -- the basket ----------------------------------------------------------------------------------------------------------
  const open = (scenario: Scenario) => {
    setOpened(scenario);
    setRightHidden(false);
    void toggleShape(scenario.scenario_id, true);
  };
  const add = (scenario: Scenario) => {
    basket.put(basketItem(scenario, defaultWindow(useSimStore.getState().t)));
    setRightHidden(false);
    setBasketSmall(false);
    void toggleShape(scenario.scenario_id, true);
  };
  const openById = async (id: string) => {
    try {
      const found = (await rerouteScenarioApi.scenarios(id, false, 0)).scenarios.find((item) => item.scenario_id === id);
      if (found) open(found);
    } catch (reason) {
      setShapeError(errorText(reason));
    }
  };

  const activations = useMemo(() => activeActivations(basket.items), [basket.items]);
  const wantedKey = activationsKey(activations);
  // the draft on the map may have RAD rule edits: they are changed on the Dynamic RAD page, and kept here
  const planRuleEdits = plan?.base ? plan.rule_edits : null;
  const keptEdits = useMemo(() => (keepRules && planRuleEdits ? planRuleEdits : []), [keepRules, planRuleEdits]);
  const keptKey = editsKey(keptEdits);
  const existing =
    status?.plans.find(
      (item) =>
        item.base === baseId &&
        item.counts_ready &&
        item.ready &&
        activationsKey(item.activations) === wantedKey &&
        editsKey(item.rule_edits) === keptKey,
    ) ?? null;
  const previewed = useRef("");
  const check = (again = false) => {
    setComputeOpen(true);
    const key = `${baseId} ${wantedKey} ${keptKey}`;
    if (!baseId || (!again && previewed.current === key && preview.job?.status !== "failed" && !preview.error)) return;
    previewed.current = key;
    compute.reset();
    void preview.start(() => rerouteScenarioApi.preview(baseId, activations, keptEdits));
  };
  const planActivations = plan?.base ? plan.activations : null;
  const canReset = planActivations !== null && planActivations.length > 0 && activationsKey(planActivations) !== wantedKey;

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

  const countsReady = status?.plans.find((item) => item.plan === shownId)?.counts_ready ?? false;
  const running = compute.active ? (compute.job?.stages.find((stage) => stage.status === "running")?.label ?? "waiting") : null;
  const loading = !problem && (!status || (wanted.length > 0 && !!missing));
  const column = "absolute top-0 z-40 flex h-screen flex-col gap-4 overflow-y-auto no-scrollbar pb-28 pt-16 pointer-events-none transition-all duration-300 ease-in-out";

  return (
    <RuleShapesContext.Provider value={shapeMarks}>
      <main className="relative h-screen w-screen overflow-clip bg-slate-900">
        <Header />
        <DynamicRadCanvas
          tracks={tracks}
          components={NO_PLACES}
          largestNm={0}
          selectedId={null}
          onSelect={() => undefined}
          outline={null}
          changedBefore={side === "after" && display.before ? changed.before : undefined}
          changedAfter={side === "after" && display.after ? changed.after : undefined}
          highlight={display.flights ? highlight : NO_FLIGHTS}
          fitKey={lastMark}
          showPlaces={false}
          shapes={shapes}
          hiddenRoles={hiddenRoles}
          showShapeNames={display.names}
          focus={focus}
          airspacePanels
        />
        <PageLoadingIndicator visible={loading} text="Loading the planned routes..." />

        <SidePanelToggleButton side="left" minimized={leftHidden} onToggle={() => setLeftHidden(!leftHidden)} panelGroupLabel="plan and scenarios" />
        <div
          data-bottom-controls-blocker="left"
          style={{ transform: leftHidden ? "translateX(calc(-100% - 1.5rem))" : "none" }}
          className={`${column} left-4 w-[380px] ${leftHidden ? "opacity-0" : "opacity-100"}`}
        >
          <div className={`${PANEL} pointer-events-auto shrink-0 p-4`}>
            {problem && (
              <Problem
                onRetry={() => {
                  setRoutes({});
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
                totals={null}
                baseTotals={null}
                prepare={{ job: prepare.job, error: prepare.error, onStart: (id) => void prepare.start(() => dynamicRadApi.prepare(id)) }}
                newRoutes={editedRoutes?.newRoute.length ?? null}
                onResults={() => setResultOpen(true)}
                onManage={() => setDraftsOpen(true)}
                words={planRuleEdits?.length ? { ...PLAN_WORDS, changes: "the changes" } : PLAN_WORDS}
                showShares={false}
              />
            )}
            {planActivations && planActivations.length > 0 && (
              <p className="mt-2 text-[11px] text-white/70">On in this plan: {activationsText(planActivations)} UTC.</p>
            )}
          </div>
          {display.times && highlight.length > 0 && (
            <div className={`${PANEL} pointer-events-auto shrink-0 px-4 pb-2 pt-3`}>
              <FlightTimeChart
                flights={highlight}
                label={`${formatCount(highlight.length)} ${highlight.length === 1 ? "flight" : "flights"} ${marks[0]?.label ?? ""}`}
              />
            </div>
          )}
          {baseRoutes && (
            <div className="pointer-events-auto shrink-0">
              <PlanHotspotPanel day={planDay} />
            </div>
          )}
          {baseId && (
            <div className={`${PANEL} pointer-events-auto space-y-3 p-4`}>
              <h2 className="text-base font-semibold">Published scenarios</h2>
              <ScenariosPanel basket={basket.items} selectedId={opened?.scenario_id ?? null} onOpen={open} onAdd={add} onRemove={basket.remove} />
            </div>
          )}
        </div>

        {baseId && (
          <>
            <SidePanelToggleButton side="right" minimized={rightHidden} onToggle={() => setRightHidden(!rightHidden)} panelGroupLabel="scenario and reroute basket" />
            <div
              data-bottom-controls-blocker="right"
              style={{ transform: rightHidden ? "translateX(calc(100% + 1.5rem))" : "none" }}
              className={`${column} right-4 w-[440px] ${rightHidden ? "opacity-0" : "opacity-100"}`}
            >
              <div className="pointer-events-auto flex shrink-0 flex-col">
                <ScenarioBasketPanel
                  items={basket.items}
                  minimized={basketSmall}
                  onMinimize={setBasketSmall}
                  onToggle={basket.toggle}
                  onToggleAll={basket.setAllEnabled}
                  onWindow={basket.setWindow}
                  onDelete={basket.remove}
                  onOpen={(id) => void openById(id)}
                  onClear={basket.clear}
                  onReset={canReset && planActivations ? () => basket.replaceAll(basketFromActivations(planActivations, basket.items)) : null}
                  kept={
                    <KeptChanges
                      what="RAD rule edits"
                      page="Dynamic RAD"
                      lines={(planRuleEdits ?? []).map(editLine)}
                      keep={keepRules}
                      onKeep={setKeepRules}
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
              {opened && (
                <div className="pointer-events-auto">
                  <ScenarioDetailPanel
                    key={opened.scenario_id}
                    plan={shownId ?? ""}
                    scenario={opened}
                    countsReady={countsReady}
                    inBasket={basket.items.some((item) => item.scenario_id === opened.scenario_id)}
                    onAdd={add}
                    onRemove={basket.remove}
                    onClose={() => setOpened(null)}
                  />
                </div>
              )}
            </div>
          </>
        )}

        <ComplexityBottomControls
          airspaceToggle
          below={
            baseRoutes && (
              <MapDisplayPanel
                display={display}
                onDisplay={setDisplay}
                changed={plan?.base && side === "after" ? { before: changed.before.length, after: changed.after.length } : null}
                marks={marks}
                drawn={highlight.length}
                finding={null}
                onUnmark={(key) => setMarks((now) => (key ? now.filter((mark) => mark.key !== key) : []))}
                rules={drawn}
                ruleLoading={shapeLoading}
                hiddenRoles={hiddenRoles}
                onRole={(key) =>
                  setHiddenRoles((now) => {
                    const next = new Set(now);
                    if (!next.delete(key)) next.add(key);
                    return next;
                  })
                }
                onRuleVisible={(id) => setDrawn((now) => now.map((item) => (item.shape.rule === id ? { ...item, visible: !item.visible } : item)))}
                onRuleFocus={(id) => {
                  const bounds = drawn.find((item) => item.shape.rule === id)?.shape.bounds;
                  if (!bounds) return;
                  setDrawn((now) => now.map((item) => (item.shape.rule === id ? { ...item, visible: true } : item)));
                  setFocus({ key: `${id} ${++focusCount.current}`, bounds });
                }}
                onRuleRemove={(id) => {
                  setDrawn((now) => (id ? now.filter((item) => item.shape.rule !== id) : []));
                  setShapeError(null);
                }}
                problem={shapeError}
                noPlaces
                words={WORDS}
              />
            )
          }
        />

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
            if (baseId) void compute.start(() => rerouteScenarioApi.compute(baseId, activations, label, flights, keptEdits));
          }}
          onShowFlights={(ids) => {
            setMarks([{ key: PREVIEW_MARK, label: "affected by the scenarios", ids }]);
            setLastMark(`${PREVIEW_MARK} ${++focusCount.current}`);
            setDisplay((now) => (now.flights ? now : { ...now, flights: true }));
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
          words={COMPUTE_WORDS}
          ruleName={scenarioOfRule}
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
          title="Effect of the scenarios"
          what={planActivations ? changesText(planActivations, planRuleEdits ?? []) : undefined}
          volumes={resultPlan ? <TvDemandEffect key={resultPlan} plan={resultPlan} what="the scenarios" /> : undefined}
        />
      </main>
    </RuleShapesContext.Provider>
  );
}
