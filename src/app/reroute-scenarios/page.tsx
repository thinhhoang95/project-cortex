"use client";

import { BookOpen, UserRound } from "lucide-react";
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
import { routesOfMarks, withMeasureMark, type FlightMark } from "@/components/dynamic-rad/flightMarks";
import { RuleShapesContext, type DrawnRule } from "@/components/dynamic-rad/ruleShapeMarks";
import { PANEL, Problem, Segmented } from "@/components/dynamic-rad/ui";
import { errorText, useRadJob } from "@/components/dynamic-rad/useRadJob";
import DraftsDialog from "@/components/drafts/DraftsDialog";
import KeptChanges from "@/components/drafts/KeptChanges";
import { useDirectiveBasket } from "@/components/reroute-scenarios/useDirectiveBasket";
import { settleDraft, useDraftChoice } from "@/components/drafts/useDraftChoice";
import { activeDirectives, basketFromDirectives } from "@/lib/directives";
import { copyOf, EMPTY_FORM, formOf, type CustomForm } from "@/lib/customScenarios";
import { editLine } from "@/lib/drafts";
import CustomScenarioForm from "@/components/reroute-scenarios/CustomScenarioForm";
import MyScenarios from "@/components/reroute-scenarios/MyScenarios";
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
  type CustomScenario,
  type RerouteStatus,
  type Scenario,
} from "@/lib/rerouteScenarios";
import { isDrawn, type LegendKey, type RuleShape } from "@/lib/ruleShapes";

// The page of the reroute scenarios: the published ones, and those that the user writes and keeps. A scenario that is switched on is a rule edit for the RAD2 planner, so the
// map, the jobs and the results are those of the Dynamic RAD page; this page adds the scenarios and their basket. All
// routes are the planner's, before and after.

/** Scenarios that can be drawn on the map at once; one more takes the place of the oldest. */
const MOST_SHAPES = 8;
/** The drawing of the scenario that is being written; no scenario has this name. */
const BEING_WRITTEN = "Scenario being written";
const PREVIEW_MARK = "preview";
const ALL_SHOWN: MapDisplay = { places: false, flights: true, before: true, after: true, names: true, times: true };
const NO_FLIGHTS: Trajectory[] = [];
const NO_PLACES: RadComponent[] = [];
const WORDS = { one: "scenario", changes: "the scenarios" };
/** What was laid over the base plan, for the head of the results: the scenarios, and the RAD rule edits if any. */
function changesText(on: Activation[], directives: RuleEdit[], rules: RuleEdit[]): string {
  const scenarios = on.length ? `${activationsText(on)} UTC` : "";
  const edits = rules.length ? `${rules.length} RAD rule ${rules.length === 1 ? "edit" : "edits"} (${rules.map(editLine).join(", ")})` : "";
  return [scenarios, directives.map(editLine).join("; "), edits].filter(Boolean).join(", and ") || "Routes chosen flight by flight";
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
  const closures = useDirectiveBasket();

  const [status, setStatus] = useState<RerouteStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const planId = useDraftChoice((state) => state.plan);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [keepRules, setKeepRules] = useState(true);
  const [side, setSide] = useState<"after" | "before">("after");
  const [routes, setRoutes] = useState<Record<string, PlanTrajectories>>({});
  const [opened, setOpened] = useState<Scenario | null>(null);
  const [list, setList] = useState<"published" | "mine">("published");
  const [mine, setMine] = useState<CustomScenario[] | null>(null);
  const [mineError, setMineError] = useState<string | null>(null);
  const [writing, setWriting] = useState<{ key: number; form: CustomForm; replaces: CustomScenario | null; note: string | null } | null>(null);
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
      const directive = useDirectiveBasket.getState().items.find((item) => item.id === id);
      const found = await (directive ? rerouteScenarioApi.directiveShape(directive.edit) : rerouteScenarioApi.shape(id));
      if (asked.current !== id) return; // another one was asked for meanwhile
      // the airports of a closure stand in the basket: that LG* has no place on the map is not worth a warning
      const shape = directive ? { ...found, undrawn: found.undrawn.filter((name) => !/\((DEP|ARR)\)$/.test(name)) } : found;
      setDrawn((now) => [...now.filter((item) => item.shape.rule !== id).slice(1 - MOST_SHAPES), { shape, visible: true }]);
      if (shape.bounds) setFocus({ key: `${id} ${++focusCount.current}`, bounds: shape.bounds });
      if (!isDrawn(shape)) setShapeError(`Nothing that ${id} names has a place on the map.`);
    } catch (reason) {
      if (asked.current !== id) return;
      setShapeError(errorText(reason));
      setDrawn((now) => now.filter((item) => item.shape.rule !== id)); // an older drawing would not be the rule any more
    } finally {
      if (asked.current === id) {
        asked.current = null;
        setShapeLoading(null);
      }
    }
  }, []);
  // the closures of a solution are on the map from the start
  const opening = useRef(false);
  useEffect(() => {
    if (opening.current) return;
    opening.current = true;
    void (async () => {
      const on = useDirectiveBasket.getState().items.filter((item) => item.enabled);
      for (const item of on.slice(0, MOST_SHAPES)) await toggleShape(item.id, true);
    })();
  }, [toggleShape]);
  const shapeMarks = useMemo(
    () => ({ shown: new Set(drawn.map((item) => item.shape.rule)), loading: shapeLoading, toggle: (id: string) => void toggleShape(id) }),
    [drawn, shapeLoading, toggleShape],
  );
  const shapes = useMemo(() => drawn.filter((item) => item.visible).map((item) => item.shape), [drawn]);

  // -- the basket ----------------------------------------------------------------------------------------------------------
  const open = (scenario: Scenario) => {
    setOpened(scenario);
    setWriting(null);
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
      const found =
        mine?.find((item) => item.scenario_id === id) ??
        (await rerouteScenarioApi.scenarios(id, false, 0)).scenarios.find((item) => item.scenario_id === id) ??
        (await rerouteScenarioApi.scenario(id)); // an earlier version of an own scenario is in no list
      if (found) open(found);
    } catch (reason) {
      setShapeError(errorText(reason));
    }
  };

  // -- the scenarios of the user --------------------------------------------------------------------------------------------
  const loadMine = useCallback(async () => {
    try {
      setMine((await rerouteScenarioApi.custom()).scenarios);
      setMineError(null);
    } catch (reason) {
      setMineError(errorText(reason));
    }
  }, []);
  useEffect(() => {
    void loadMine();
  }, [loadMine]);
  const writeCount = useRef(0);
  const write = (form: CustomForm, replaces: CustomScenario | null = null, note: string | null = null) => {
    setWriting({ key: ++writeCount.current, form, replaces, note });
    setOpened(null);
    setRightHidden(false);
    setBasketSmall(true);
    // the old drawing would lie under the one that follows the form
    if (replaces) forgetShape(replaces.scenario_id);
  };
  const forgetShape = (id: string) => setDrawn((now) => now.filter((item) => item.shape.rule !== id));
  const drawWritten = useCallback((shape: RuleShape | null) => {
    setDrawn((now) => {
      const others = now.filter((item) => item.shape.rule !== BEING_WRITTEN);
      return shape && isDrawn(shape) ? [...others.slice(1 - MOST_SHAPES), { shape: { ...shape, rule: BEING_WRITTEN }, visible: true }] : others;
    });
    if (shape?.bounds) setFocus({ key: `${BEING_WRITTEN} ${shape.bounds.join()}`, bounds: shape.bounds }); // the map moves only when the areas change
  }, []);
  const copy = async (scenario: Scenario) => {
    setShapeError(null);
    try {
      const [full, shape] = await Promise.all([rerouteScenarioApi.scenario(scenario.scenario_id), rerouteScenarioApi.shape(scenario.scenario_id)]);
      const { form, flowLeftOut } = copyOf(full, shape);
      write(form, null, flowLeftOut ? `The traffic of ${scenario.scenario_id} has a form that these fields cannot hold. Give it yourself; without it the closure is for all traffic.` : null);
    } catch (reason) {
      setShapeError(errorText(reason));
    }
  };
  const saved = (scenario: CustomScenario) => {
    const old = writing?.replaces?.scenario_id;
    setWriting(null);
    setList("mine");
    setMine((now) => [scenario, ...(now ?? []).filter((item) => item.scenario_id !== scenario.scenario_id && item.scenario_id !== old)]);
    // the basket goes on with the scenario as it is now, in the same windows
    const waiting = old && old !== scenario.scenario_id ? basket.items.find((item) => item.scenario_id === old) : undefined;
    if (waiting) {
      const { windows, enabled } = waiting;
      basket.replaceAll(basket.items.map((item) => (item === waiting ? { ...basketItem(scenario, windows[0] ?? { start: "", end: "" }), windows, enabled } : item)));
    }
    open(scenario);
    void loadMine();
  };
  const deleteMine = async (scenario: CustomScenario) => {
    const id = scenario.scenario_id;
    await rerouteScenarioApi.deleteCustom(id);
    setMine((now) => now?.filter((item) => item.scenario_id !== id) ?? null);
    basket.remove(id);
    forgetShape(id);
    setOpened(null);
  };

  const activations = useMemo(() => activeActivations(basket.items), [basket.items]);
  const wantedKey = activationsKey(activations);
  // the draft on the map may have RAD rule edits: they are changed on the Dynamic RAD page, and kept here
  const planRuleEdits = plan?.base ? plan.rule_edits : null;
  const keptEdits = useMemo(() => (keepRules && planRuleEdits ? planRuleEdits : []), [keepRules, planRuleEdits]);
  const keptKey = editsKey(keptEdits);
  const directives = useMemo(() => activeDirectives(closures.items), [closures.items]);
  const directivesKey = editsKey(directives);
  const existing =
    status?.plans.find(
      (item) =>
        item.base === baseId &&
        item.counts_ready &&
        item.ready &&
        activationsKey(item.activations) === wantedKey &&
        editsKey(item.directives) === directivesKey &&
        editsKey(item.rule_edits) === keptKey,
    ) ?? null;
  const previewed = useRef("");
  const check = (again = false) => {
    setComputeOpen(true);
    const key = `${baseId} ${wantedKey} ${directivesKey} ${keptKey}`;
    if (!baseId || (!again && previewed.current === key && preview.job?.status !== "failed" && !preview.error)) return;
    previewed.current = key;
    compute.reset();
    void preview.start(() => rerouteScenarioApi.preview(baseId, activations, [...directives, ...keptEdits]));
  };
  const planActivations = plan?.base ? plan.activations : null;
  const planDirectives = plan?.base ? plan.directives : null;
  const canReset =
    planActivations !== null &&
    planDirectives !== null &&
    planActivations.length + planDirectives.length > 0 &&
    (activationsKey(planActivations) !== wantedKey || editsKey(planDirectives) !== directivesKey);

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
          changedBefore={side === "after" && display.before ? drawnRoutes.before : undefined}
          changedAfter={side === "after" && display.after ? drawnRoutes.after : undefined}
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
            {planDirectives && planDirectives.length > 0 && (
              <ul className="mt-2 max-h-24 space-y-0.5 overflow-y-auto text-[11px] text-white/70">
                {planDirectives.map((edit) => (
                  <li key={edit.rule_id}>{editLine(edit)}</li>
                ))}
              </ul>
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
              <h2 className="text-base font-semibold">Reroute scenarios</h2>
              <Segmented
                label="Which scenarios"
                value={list}
                onChange={setList}
                options={[
                  { value: "published", label: "Published", icon: BookOpen },
                  { value: "mine", label: mine?.length ? `My scenarios (${mine.length})` : "My scenarios", icon: UserRound },
                ]}
              />
              {list === "published" ? (
                <ScenariosPanel basket={basket.items} selectedId={opened?.scenario_id ?? null} onOpen={open} onAdd={add} onRemove={basket.remove} />
              ) : (
                <MyScenarios
                  scenarios={mine}
                  error={mineError}
                  onRetry={() => void loadMine()}
                  onNew={() => write(EMPTY_FORM)}
                  basket={basket.items}
                  selectedId={opened?.scenario_id ?? null}
                  onOpen={open}
                  onAdd={add}
                  onRemove={basket.remove}
                />
              )}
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
                  directives={{
                    items: closures.items,
                    onToggle: closures.toggle,
                    onChange: (id, edit) => {
                      closures.change(id, edit);
                      void toggleShape(id, true); // the map shows the rule as it is now, or says why it cannot
                    },
                    onDelete: (id) => {
                      closures.remove(id);
                      setDrawn((now) => now.filter((item) => item.shape.rule !== id));
                    },
                  }}
                  onToggleAll={(enabled) => {
                    basket.setAllEnabled(enabled);
                    closures.setAllEnabled(enabled);
                  }}
                  onWindow={basket.setWindow}
                  onAddWindow={basket.addWindow}
                  onRemoveWindow={basket.removeWindow}
                  onDelete={basket.remove}
                  onOpen={(id) => void openById(id)}
                  onClear={() => {
                    basket.clear();
                    closures.clear();
                  }}
                  onReset={
                    canReset && planActivations && planDirectives
                      ? () => {
                          basket.replaceAll(basketFromActivations(planActivations, basket.items));
                          closures.replaceAll(basketFromDirectives(planDirectives));
                        }
                      : null
                  }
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
              {writing && (
                <div className="pointer-events-auto">
                  <CustomScenarioForm
                    key={writing.key}
                    start={writing.form}
                    replaces={writing.replaces}
                    note={writing.note}
                    onShape={drawWritten}
                    onSaved={saved}
                    onClose={() => setWriting(null)}
                  />
                </div>
              )}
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
                    onCopy={(scenario) => void copy(scenario)}
                    onChange={(scenario) => write(formOf(scenario.custom), scenario)}
                    onDelete={deleteMine}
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
                changed={plan?.base && side === "after" ? { before: drawnRoutes.before.length, after: drawnRoutes.after.length } : null}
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
            if (baseId) void compute.start(() => rerouteScenarioApi.compute(baseId, activations, label, flights, [...directives, ...keptEdits]));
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
          onShowMeasure={showMeasure}
          title="Effect of the scenarios"
          what={planActivations ? changesText(planActivations, planDirectives ?? [], planRuleEdits ?? []) : undefined}
          volumes={resultPlan ? <TvDemandEffect key={resultPlan} plan={resultPlan} what="the scenarios" /> : undefined}
        />
      </main>
    </RuleShapesContext.Provider>
  );
}
