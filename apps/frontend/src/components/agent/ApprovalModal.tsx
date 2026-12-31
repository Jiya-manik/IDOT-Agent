import { ShieldCheck, Lock, Send } from 'lucide-react';
import type { RedactionSummary } from '@idot-agent/shared';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { PII_CATEGORY_LABELS } from '../../lib/utils';

export function ApprovalModal({
  open,
  onClose,
  onApprove,
  loading,
  goal,
  targetUrl,
  summary,
  redactedDataUrl,
  geminiModel,
}: {
  open: boolean;
  onClose: () => void;
  onApprove: () => void;
  loading: boolean;
  goal: string;
  targetUrl?: string;
  summary: RedactionSummary | null;
  redactedDataUrl: string | null;
  geminiModel: string;
}) {
  if (!summary) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Approve Redacted Transmission to Gemini Vision"
      subtitle="Explicit user consent is required before any redacted data leaves your browser."
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="rounded-xl bg-blue-50 border border-blue-200 p-3.5 flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
          <div className="text-xs text-blue-900 leading-relaxed">
            <strong>Privacy Verification Passed:</strong> {summary.totalRedacted} sensitive region(s) were permanently masked locally ({summary.style}). Zero raw emails, phones, SSNs, card numbers, or credentials will be transmitted.
          </div>
        </div>

        {redactedDataUrl && (
          <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
            <img
              src={redactedDataUrl}
              alt="Redacted image queued for transmission"
              className="w-full max-h-60 object-contain"
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Destination</span>
            <p className="font-semibold text-slate-900 mt-0.5">Backend → {geminiModel}</p>
            <p className="text-slate-500 mt-0.5">API keys stay strictly server-side</p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Redacted Categories</span>
            <p className="font-semibold text-slate-900 mt-0.5">
              {Object.keys(summary.categories).length > 0
                ? Object.entries(summary.categories)
                    .map(([k, v]) => `${PII_CATEGORY_LABELS[k] ?? k} (${v})`)
                    .join(', ')
                : 'None detected'}
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
          <div>
            <span className="text-slate-500">Goal: </span>
            <span className="font-medium text-slate-900">{goal}</span>
          </div>
          {targetUrl && (
            <div className="truncate">
              <span className="text-slate-500">Page: </span>
              <span className="font-mono text-slate-700">{targetUrl}</span>
            </div>
          )}
          {summary.imageHashSha256 && (
            <div className="truncate">
              <span className="text-slate-500">SHA-256 Digest: </span>
              <span className="font-mono text-[11px] text-slate-600">{summary.imageHashSha256}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
            <Lock className="h-3.5 w-3.5" />
            Second-pass server privacy gate runs before Gemini
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onClose} disabled={loading}>
              Cancel
            </Button>
            <Button onClick={onApprove} loading={loading}>
              <Send className="h-4 w-4" />
              Approve & Analyze
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
