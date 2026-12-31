import {
  CheckCircle2,
  XCircle,
  ShieldBan,
  Clock,
  Play,
  ThumbsUp,
  ThumbsDown,
  RotateCcw,
} from 'lucide-react';
import type { TaskStep } from '@idot-agent/shared';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

export function ExecutionTimeline({
  steps,
  extensionInstalled,
  busyStep,
  onApproveStep,
  onExecuteStep,
}: {
  steps: TaskStep[];
  extensionInstalled: boolean;
  busyStep: number | null;
  onApproveStep: (stepNumber: number, approved: boolean) => void;
  onExecuteStep: (step: TaskStep) => void;
}) {
  if (steps.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
        Agent execution steps and human-readable reasoning will appear here after AI analysis.
      </div>
    );
  }

  const riskVariant = (risk: string) => {
    if (risk === 'forbidden') return 'rose' as const;
    if (risk === 'high') return 'amber' as const;
    if (risk === 'medium') return 'blue' as const;
    return 'emerald' as const;
  };

  const renderIcon = (status: TaskStep['status']) => {
    switch (status) {
      case 'completed':
      case 'verified':
        return <CheckCircle2 className="h-5 w-5 text-emerald-600" />;
      case 'blocked':
        return <ShieldBan className="h-5 w-5 text-rose-600" />;
      case 'failed':
        return <XCircle className="h-5 w-5 text-rose-500" />;
      default:
        return <Clock className="h-5 w-5 text-blue-600" />;
    }
  };

  return (
    <div className="space-y-3">
      {steps.map((step) => {
        const isBusy = busyStep === step.stepNumber;
        return (
          <div
            key={step.stepNumber}
            className={`rounded-xl border p-4 transition-all ${
              step.status === 'blocked'
                ? 'bg-rose-50/60 border-rose-200'
                : step.status === 'awaiting_approval'
                  ? 'bg-violet-50/50 border-violet-200'
                  : step.status === 'completed'
                    ? 'bg-emerald-50/40 border-emerald-200'
                    : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="mt-0.5 shrink-0">{renderIcon(step.status)}</div>
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-400">STEP {step.stepNumber}</span>
                    <h4 className="text-sm font-semibold text-slate-900">{step.title}</h4>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="neutral">{step.action.type}</Badge>
                    <Badge variant={riskVariant(step.action.riskLevel)}>
                      {step.action.riskLevel} risk
                    </Badge>
                  </div>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{step.reasoning}</p>

                <div className="rounded-lg bg-slate-50 border border-slate-100 p-2.5 text-xs space-y-1">
                  <div>
                    <span className="font-semibold text-slate-700">Explanation: </span>
                    <span className="text-slate-600">{step.action.explanation}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">Expected Outcome: </span>
                    <span className="text-slate-600">{step.action.expectedOutcome}</span>
                  </div>
                  {step.action.selector && (
                    <div className="font-mono text-[11px] text-slate-500 truncate">
                      selector: {step.action.selector}
                    </div>
                  )}
                </div>

                {step.action.blockedReason && (
                  <p className="text-xs font-medium text-rose-700">{step.action.blockedReason}</p>
                )}

                {step.verificationNotes && (
                  <p className="text-[11px] text-emerald-700 font-medium">
                    Verification: {step.verificationNotes}
                  </p>
                )}

                {step.error && (
                  <p className="text-[11px] text-rose-600 font-medium">Error: {step.error}</p>
                )}

                {/* Action Controls */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {step.status === 'awaiting_approval' && (
                    <>
                      <Button
                        size="sm"
                        loading={isBusy}
                        onClick={() => onApproveStep(step.stepNumber, true)}
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        Approve Action
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => onApproveStep(step.stepNumber, false)}
                      >
                        <ThumbsDown className="h-3.5 w-3.5" />
                        Decline
                      </Button>
                    </>
                  )}

                  {step.status === 'pending' && step.action.type !== 'blocked' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={isBusy}
                      onClick={() => onExecuteStep(step)}
                      title={
                        extensionInstalled
                          ? 'Execute safely via Chrome Extension'
                          : 'Chrome Extension required for browser tab execution'
                      }
                    >
                      <Play className="h-3.5 w-3.5" />
                      {extensionInstalled ? 'Execute & Verify' : 'Record Manual Check'}
                    </Button>
                  )}

                  {step.status === 'failed' && step.action.type !== 'blocked' && (
                    <Button
                      size="sm"
                      variant="outline"
                      loading={isBusy}
                      onClick={() => onExecuteStep(step)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retry Step
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
