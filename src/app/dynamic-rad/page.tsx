"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import ComplexityBottomControls from "@/components/ComplexityBottomControls";
import Header from "@/components/Header";
import PageLoadingIndicator from "@/components/PageLoadingIndicator";
import SidePanelToggleButton from "@/components/SidePanelToggleButton";
import ComponentDetailPanel from "@/components/dynamic-rad/ComponentDetailPanel";
import ComputeDialog from "@/components/dynamic-rad/ComputeDialog";
import DynamicRadCanvas from "@/components/dynamic-rad/DynamicRadCanvas";
import EditBasketPanel from "@/components/dynamic-rad/EditBasketPanel";
import PlacesPanel from "@/components/dynamic-rad/PlacesPanel";
import PlanPanel from "@/components/dynamic-rad/PlanPanel";
import ResultsDialog from "@/components/dynamic-rad/ResultsDialog";
import RuleEditorDialog, { type EditorTarget } from "@/components/dynamic-rad/RuleEditorDialog";
import RulesPanel from "@/components/dynamic-rad/RulesPanel";
import { PANEL, Problem, Segmented } from "@/components/dynamic-rad/ui";
import { useRadBasket } from "@/components/dynamic-rad/useRadBasket";
import { errorText, useRadJob } from "@/components/dynamic-rad/useRadJob";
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
} from "@/lib/dynamicRad";
import type { Trajectory } from "@/lib/models";

type View = { components: ComponentsResponse; trajectories: PlanTrajectories };

const ALL_PLACES: PlaceFilter = { text: "", groups: { area: true, route: true, aerodrome: true } };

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
  const [planId, setPlanId] = useState<string | null>(null);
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
  const [marked, setMarked] = useState<string[]>([]);
  const [leftHidden, setLeftHidden] = useState(false);
  const [rightHidden, setRightHidden] = useState(false);
  const [basketSmall, setBasketSmall] = useState(false);

  // -- plans -------------------------------------------------------------------------------------------------------------
  const loadStatus = useCallback(async () => {
    try {
      const next = await dynamicRadApi.status();
      setStatus(next);
      setProblem(null);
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
    setPlanId(id);
    setSide("after");
    setMarked([]);
  };

  const { adopt: adoptPrepare } = prepare;
  const { adopt: adoptCompute } = compute;
  useEffect(() => {
    let left = false;
    void loadStatus().then((next) => {
      if (left || !next) return;
      setPlanId((current) => current ?? next.default_plan);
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
    const ids = new Set(marked);
    return ids.size ? tracks.filter((track) => ids.has(track.flightId)) : [];
  }, [marked, tracks]);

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

  const edits = useMemo(() => activeEdits(basket.items), [basket.items]);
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

  // the edits that belong to the plan on the map
  const planEdits = plan?.base ? plan.edits : null;
  const canReset = planEdits !== null && planEdits.length > 0 && editsKey(planEdits) !== editsKey(activeEdits(basket.items));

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

  const running = compute.active ? (compute.job?.stages.find((stage) => stage.status === "running")?.label ?? "waiting") : null;
  const loading = !problem && (!status || (wanted.length > 0 && !!missing));
  const column = "absolute top-0 z-40 flex h-screen flex-col gap-4 overflow-y-auto no-scrollbar pb-28 pt-16 pointer-events-none transition-all duration-300 ease-in-out";

  return (
    <main className="relative h-screen w-screen overflow-clip bg-slate-900">
      <Header />
      <DynamicRadCanvas
        tracks={tracks}
        components={places}
        largestNm={largestNm}
        selectedId={selectedId}
        onSelect={openPlace}
        outline={detail?.outline ?? null}
        changedBefore={side === "after" ? changed.before : undefined}
        changedAfter={side === "after" ? changed.after : undefined}
        highlight={highlight}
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
                void loadStatus().then((next) => next && setPlanId((current) => current ?? next.default_plan));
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
              marked={marked.length}
              onUnmark={() => setMarked([])}
            />
          )}
        </div>
        {shownView && baseId && (
          <div className={`${PANEL} pointer-events-auto space-y-3 p-4`}>
            <Segmented
              label="List"
              value={tab}
              onChange={setTab}
              options={[
                { value: "places", label: "Places" },
                { value: "rules", label: "RAD rules" },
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
                items={basket.items}
                annexes={status?.annexes ?? []}
                minimized={basketSmall}
                onMinimize={setBasketSmall}
                onToggle={basket.toggle}
                onToggleAll={basket.setAllEnabled}
                onDelete={basket.remove}
                onEdit={(item) => setEditor(item.op === "add" ? { mode: "new", item } : { mode: "rule", ruleId: item.ruleId })}
                onClear={basket.clear}
                onReset={canReset && planEdits ? () => basket.replaceAll(basketFromEdits(planEdits)) : null}
                onCheck={() => check()}
                running={running}
                onShowRun={() => setComputeOpen(true)}
              />
            </div>
            {selected && (
              <div className="pointer-events-auto">
                <ComponentDetailPanel
                  key={selected.id}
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

      <ComplexityBottomControls />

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
          setMarked(ids);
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
        callsigns={callsigns}
        onShowFlight={showFlight}
      />
    </main>
  );
}
