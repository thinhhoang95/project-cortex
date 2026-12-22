'use client';

import { useEffect, useState } from 'react';
import ModalDialog from './ModalDialog';
import AgentResultSummaryComponent from './AgentResultSummaryComponent';
import NetworkSolutions from '@/components/solutions/NetworkSolutions';
import { Segmented } from '@/components/dynamic-rad/ui';
import type { AgentRunRef } from '@/lib/agentRuns';

export type AgentResultKind = 'runs' | 'solutions';

export const RESULT_KINDS: { value: AgentResultKind; label: string }[] = [
  { value: 'runs', label: 'Optimisation runs' },
  { value: 'solutions', label: 'Network solutions' },
];

interface AgentResultSummaryDialogProps {
  open: boolean;
  onClose: () => void;
  initialRun?: AgentRunRef | null;
  /** Opens the network solutions with this one instead of the optimisation runs. */
  initialSolution?: string | null;
}

export default function AgentResultSummaryDialog({
  open,
  onClose,
  initialRun,
  initialSolution,
}: AgentResultSummaryDialogProps) {
  const [kind, setKind] = useState<AgentResultKind>('runs');
  useEffect(() => {
    if (open) setKind(initialSolution ? 'solutions' : 'runs');
  }, [initialSolution, open]);
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Agent Solutions"
      description="Solutions preview and impact."
      headerActions={
        <div className="w-80">
          <Segmented label="Results of" value={kind} onChange={setKind} options={RESULT_KINDS} />
        </div>
      }
      width="w-[calc(100vw-3rem)]"
      height="h-[calc(100vh-3rem)]"
    >
      {kind === 'runs' ? (
        <AgentResultSummaryComponent
          className="h-full p-6"
          initialRun={initialRun ?? undefined}
        />
      ) : (
        <div className="p-6">
          <NetworkSolutions key={initialSolution ?? ''} initial={initialSolution ?? null} />
        </div>
      )}
    </ModalDialog>
  );
}
