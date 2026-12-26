import React from 'react';
import { CheckCircle2, Circle } from 'lucide-react';

export interface GoLiveStep {
  key: string;
  label: string;
  done: boolean;
  tab: string;
}

interface AgentGoLiveChecklistProps {
  steps: GoLiveStep[];
  onOpenTab: (tab: string) => void;
}

/** Shows what is still missing before the agent is ready to answer customers. */
export const AgentGoLiveChecklist: React.FC<AgentGoLiveChecklistProps> = ({ steps, onOpenTab }) => {
  const doneCount = steps.filter((s) => s.done).length;
  if (steps.length === 0 || doneCount === steps.length) return null;

  return (
    <div className="surface-card rounded-2xl border border-border bg-card p-4 shadow-xs space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="text-sm font-bold text-foreground">Ready to go live</div>
        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary">
          {doneCount} of {steps.length} done
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${Math.round((doneCount / steps.length) * 100)}%` }}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {steps.map((step) => (
          <button
            key={step.key}
            type="button"
            onClick={() => onOpenTab(step.tab)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs transition-colors cursor-pointer ${
              step.done
                ? 'border-border bg-background text-muted-foreground'
                : 'border-primary/40 bg-primary/5 text-foreground font-semibold hover:border-primary'
            }`}
          >
            {step.done ? (
              <CheckCircle2 className="size-3.5 text-emerald-500" />
            ) : (
              <Circle className="size-3.5 text-primary" />
            )}
            <span>{step.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};
