import { ShieldAlert, ShieldCheck, CheckCircle2 } from 'lucide-react';
import type { RedactionRegion, RedactionSummary } from '@idot-agent/shared';
import { Badge } from '../ui/Badge';
import { PII_CATEGORY_LABELS } from '../../lib/utils';

export function PiiSummaryPanel({
  regions,
  summary,
  onToggleRegion,
}: {
  regions: RedactionRegion[];
  summary: RedactionSummary | null;
  onToggleRegion: (id: string) => void;
}) {
  if (!summary) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500">
        Run local OCR to scan this screenshot for sensitive PII and bounding boxes.
      </div>
    );
  }

  const severityBadge = (sev: string) => {
    if (sev === 'critical') return 'rose' as const;
    if (sev === 'high') return 'amber' as const;
    if (sev === 'medium') return 'blue' as const;
    return 'neutral' as const;
  };

  return (
    <div className="space-y-3">
      {/* Gate status banner */}
      <div
        className={`rounded-xl border p-3.5 flex items-start gap-3 ${
          summary.isSafeForTransmission
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : 'bg-rose-50 border-rose-200 text-rose-900'
        }`}
      >
        {summary.isSafeForTransmission ? (
          <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
        ) : (
          <ShieldAlert className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
        )}
        <div className="text-xs leading-relaxed">
          <p className="font-semibold">
            {summary.isSafeForTransmission
              ? 'Safe for Approved Redacted Transmission'
              : 'Transmission Blocked Until All PII Is Masked'}
          </p>
          <p className="opacity-85 mt-0.5">
            {summary.totalRedacted} of {summary.totalDetected} sensitive region(s) masked ({summary.style}). Residual PII:{' '}
            <strong>{summary.residualPiiCount}</strong>.
          </p>
        </div>
      </div>

      {/* List of regions */}
      {regions.length === 0 ? (
        <div className="flex items-center gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-600">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          No PII patterns detected by local scan. Review screenshot manually before approving AI analysis.
        </div>
      ) : (
        <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
          {regions.map((region) => (
            <label
              key={region.id}
              className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                region.enabled
                  ? 'bg-white border-slate-200 hover:border-blue-300'
                  : 'bg-amber-50/70 border-amber-300'
              }`}
            >
              <input
                type="checkbox"
                checked={region.enabled}
                onChange={() => onToggleRegion(region.id)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {PII_CATEGORY_LABELS[region.category] ?? region.category}
                  </span>
                  <Badge variant={severityBadge(region.severity)}>{region.severity}</Badge>
                </div>
                <p className="text-[11px] font-mono text-slate-600 mt-1">{region.maskedPreview}</p>
                <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                  {region.source === 'manual' ? 'Manual mask region' : region.reason}
                </p>
              </div>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
