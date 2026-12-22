"use client";

import { Check, FolderOpen, LoaderCircle, Minus, Pencil, RefreshCw, Trash2, X } from "lucide-react";
import { Fragment, useCallback, useEffect, useState } from "react";

import ModalDialog from "@/components/ModalDialog";
import { BUTTON, FIELD, MUTED, Problem, Waiting } from "@/components/dynamic-rad/ui";
import { activationLine, draftsApi, editLine, formatMb, type Draft, type DraftList } from "@/lib/drafts";
import { errorText } from "@/components/dynamic-rad/useRadJob";
import { formatCount } from "@/lib/dynamicRad";

type Props = {
  open: boolean;
  onClose: () => void;
  /** The draft on the map. */
  current: string | null;
  onOpenDraft: (plan: string) => void;
  /** After a draft was renamed or removed; `removed` is the one that is gone. */
  onChanged: (removed?: Draft) => void;
};

const SMALL = "inline-flex items-center justify-center gap-1 rounded-md border border-white/20 bg-white/10 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40";

function madeAt(draft: Draft): string {
  return `${draft.created_utc.slice(0, 16).replace("T", " ")} UTC`;
}

/** Which of the computed parts of a draft exist. */
function Parts({ draft }: { draft: Draft }) {
  return (
    <ul className="flex flex-wrap gap-1">
      {draft.parts.map((part) => (
        <li
          key={part.key}
          title={`${part.label}: ${part.ready ? "computed" : "not computed yet"}`}
          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] ${
            part.ready ? "border-emerald-300/40 bg-emerald-400/15 text-emerald-50" : "border-white/15 bg-white/5 text-white/50"
          }`}
        >
          {part.ready ? <Check aria-hidden="true" className="h-3 w-3" /> : <Minus aria-hidden="true" className="h-3 w-3" />}
          {SHORT[part.key] ?? part.label}
        </li>
      ))}
    </ul>
  );
}

const SHORT: Record<string, string> = { routes: "Routes", map: "Map", complexity: "Complexity", demand: "Demand", panels: "Hotspot panels" };

/** Every draft of the day with what is computed for it: open one, give it another name, remove it. */
export default function DraftsDialog({ open, onClose, current, onOpenDraft, onChanged }: Props) {
  const [list, setList] = useState<DraftList | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [naming, setNaming] = useState<{ plan: string; name: string } | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setList(await draftsApi.list());
      setProblem(null);
    } catch (reason) {
      setProblem(errorText(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setNaming(null);
    setAsking(null);
    setNote(null);
    void load();
  }, [open, load]);

  const act = async (plan: string, action: () => Promise<void>) => {
    setWorking(plan);
    setProblem(null);
    try {
      await action();
      await load();
    } catch (reason) {
      setProblem(errorText(reason));
    } finally {
      setWorking(null);
    }
  };

  const rename = (draft: Draft, name: string) =>
    act(draft.plan, async () => {
      await draftsApi.rename(draft.plan, name);
      setNaming(null);
      onChanged();
    });

  const remove = (draft: Draft) =>
    act(draft.plan, async () => {
      const done = await draftsApi.remove(draft.plan);
      setAsking(null);
      // gone at once, before the list is read again
      setList((old) => old && { ...old, drafts: old.drafts.filter((item) => item.plan !== draft.plan) });
      setNote(
        `${draft.label} was removed, ${formatMb(done.freed_mb)} are free again.` +
          (done.left.length ? ` ${done.left.length} of its folders are still in use by the server and are removed later.` : ""),
      );
      onChanged(draft);
    });

  const bases = list?.drafts.filter((draft) => !draft.base) ?? [];

  const row = (draft: Draft) => {
    const isBase = !draft.base;
    const busy = working === draft.plan;
    const changes = [...draft.activations.map(activationLine), ...draft.directives.map(editLine), ...draft.rule_edits.map(editLine)];
    return (
      <tr key={draft.plan} className={`border-t border-white/10 align-top ${draft.plan === current ? "bg-blue-500/15" : ""}`}>
        <td className={`py-2 pr-3 ${isBase ? "" : "pl-5"}`}>
          {naming?.plan === draft.plan ? (
            <form
              className="flex items-center gap-1"
              onSubmit={(event) => {
                event.preventDefault();
                void rename(draft, naming.name);
              }}
            >
              <input
                autoFocus
                aria-label={`New name of ${draft.label}`}
                className={`${FIELD} !py-1 !text-xs`}
                value={naming.name}
                maxLength={60}
                onChange={(event) => setNaming({ plan: draft.plan, name: event.target.value })}
              />
              <button type="submit" className={SMALL} disabled={busy || !naming.name.trim()} title="Save the name">
                <Check aria-hidden="true" className="h-3 w-3" />
              </button>
              <button type="button" className={SMALL} onClick={() => setNaming(null)} title="Keep the old name">
                <X aria-hidden="true" className="h-3 w-3" />
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-1.5">
              <span className="font-medium">{draft.label || draft.plan}</span>
              {draft.plan === current && <span className="rounded bg-blue-600 px-1.5 text-[10px]">on the map</span>}
              <button
                type="button"
                className="rounded p-0.5 text-white/50 hover:bg-white/10 hover:text-white"
                onClick={() => setNaming({ plan: draft.plan, name: draft.label })}
                title="Give it another name"
                aria-label={`Rename ${draft.label}`}
              >
                <Pencil aria-hidden="true" className="h-3 w-3" />
              </button>
            </div>
          )}
          <div className={`mt-0.5 text-[11px] ${MUTED}`}>
            {madeAt(draft)}
            {isBase ? `, ${draft.limit ? `sample of ${formatCount(draft.flights ?? draft.limit)} flights` : "full day"}` : ""}
          </div>
        </td>
        <td className="py-2 pr-3">
          {isBase ? (
            <span className={MUTED}>
              Base plan, no changes. {draft.drafts ? `${draft.drafts} ${draft.drafts === 1 ? "draft" : "drafts"} on it.` : "No draft on it yet."}
            </span>
          ) : (
            <ul className="space-y-0.5">
              {changes.map((line) => (
                <li key={line}>{line}</li>
              ))}
              {draft.affected !== null && <li className={`text-[11px] ${MUTED}`}>{formatCount(draft.affected)} flights planned again</li>}
            </ul>
          )}
        </td>
        <td className="py-2 pr-3">
          <Parts draft={draft} />
          {draft.busy && (
            <div className="mt-1 text-[11px] text-amber-100">
              <Waiting>A job is working on it</Waiting>
            </div>
          )}
        </td>
        <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{formatMb(draft.mb)}</td>
        <td className="py-2">
          {asking === draft.plan ? (
            <div className="flex flex-wrap items-center justify-end gap-1">
              <span className="w-full text-right text-[11px]">Remove it with all it holds?</span>
              <button type="button" className={`${SMALL} !border-red-300/50 !bg-red-500/30`} disabled={busy} onClick={() => void remove(draft)}>
                {busy ? <LoaderCircle aria-hidden="true" className="h-3 w-3 animate-spin" /> : <Trash2 aria-hidden="true" className="h-3 w-3" />}
                Remove
              </button>
              <button type="button" className={SMALL} disabled={busy} onClick={() => setAsking(null)}>
                Keep
              </button>
            </div>
          ) : (
            <div className="flex justify-end gap-1">
              <button
                type="button"
                className={SMALL}
                disabled={draft.plan === current}
                onClick={() => {
                  onOpenDraft(draft.plan);
                  onClose();
                }}
                title="Show this draft on the map"
              >
                <FolderOpen aria-hidden="true" className="h-3 w-3" />
                Open
              </button>
              <button
                type="button"
                className={SMALL}
                disabled={!draft.can_delete}
                onClick={() => setAsking(draft.plan)}
                title={draft.kept_because ?? "Remove this draft and everything computed for it"}
                aria-label={`Remove ${draft.label}`}
              >
                <Trash2 aria-hidden="true" className="h-3 w-3" />
              </button>
            </div>
          )}
        </td>
      </tr>
    );
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Drafts"
      description={
        list
          ? `Planner routes of ${list.date}. The Dynamic RAD and Reroute Scenarios pages work on the same drafts. ${formatMb(list.mb)} on the server.`
          : "The stored plans of the day and what is computed for each."
      }
      headerActions={
        <button type="button" className={BUTTON} onClick={() => void load()} disabled={loading}>
          <RefreshCw aria-hidden="true" className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Reload
        </button>
      }
      width="w-[min(1240px,95vw)]"
      height="h-[min(720px,90vh)]"
    >
      <div className="space-y-3 px-6 py-4 text-xs text-white">
        {problem && <Problem onRetry={() => void load()}>{problem}</Problem>}
        {note && <p className="rounded-lg border border-emerald-300/30 bg-emerald-400/10 px-3 py-2 text-emerald-50">{note}</p>}
        {!list && !problem && <Waiting>Reading the drafts</Waiting>}
        {list && (
          <table className="w-full table-fixed text-left">
            <thead className={MUTED}>
              <tr>
                <th className="w-[24%] py-1 pr-3 font-medium">Draft</th>
                <th className="w-[22%] py-1 pr-3 font-medium">Changes to the base plan</th>
                <th className="py-1 pr-3 font-medium">Computed</th>
                <th className="w-[72px] py-1 pr-3 text-right font-medium">Size</th>
                <th className="w-[150px] py-1 font-medium" />
              </tr>
            </thead>
            <tbody>
              {bases.map((base) => (
                <Fragment key={base.plan}>
                  {row(base)}
                  {list.drafts.filter((draft) => draft.base === base.plan).map(row)}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
        {list && (
          <ul className={`list-disc space-y-1 pl-4 text-[11px] ${MUTED}`}>
            <li>A part that is not computed yet is made when the draft is opened on a page that needs it.</li>
            <li>A base plan takes an hour or more to make, so it is not removed from here.</li>
          </ul>
        )}
      </div>
    </ModalDialog>
  );
}
