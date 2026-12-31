import React, { useRef, useState } from 'react';
import { Eye, EyeOff, PlusSquare, Trash2 } from 'lucide-react';
import type { RedactionRegion, RedactionStyle } from '@idot-agent/shared';

interface RedactionCanvasProps {
  originalDataUrl: string;
  redactedDataUrl: string | null;
  regions: RedactionRegion[];
  style: RedactionStyle;
  onAddManualRegion: (bbox: { x: number; y: number; width: number; height: number }) => void;
  onClearManualRegions: () => void;
}

export function RedactionCanvas({
  originalDataUrl,
  redactedDataUrl,
  regions,
  onAddManualRegion,
  onClearManualRegions,
}: RedactionCanvasProps) {
  const [viewMode, setViewMode] = useState<'redacted' | 'original'>('redacted');
  const [drawing, setDrawing] = useState(false);
  const [startPt, setStartPt] = useState<{ x: number; y: number } | null>(null);
  const [draftBox, setDraftBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const manualCount = regions.filter((r) => r.source === 'manual').length;
  const displayUrl = viewMode === 'redacted' && redactedDataUrl ? redactedDataUrl : originalDataUrl;

  const toNaturalCoords = (clientX: number, clientY: number) => {
    const img = imgRef.current;
    if (!img) return null;
    const rect = img.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const scaleX = img.naturalWidth / rect.width;
    const scaleY = img.naturalHeight / rect.height;
    return {
      x: Math.max(0, Math.min(img.naturalWidth, (clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(img.naturalHeight, (clientY - rect.top) * scaleY)),
    };
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!drawing) return;
    const pt = toNaturalCoords(e.clientX, e.clientY);
    if (!pt) return;
    setStartPt(pt);
    setDraftBox({ x: pt.x, y: pt.y, width: 0, height: 0 });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!drawing || !startPt) return;
    const pt = toNaturalCoords(e.clientX, e.clientY);
    if (!pt) return;
    setDraftBox({
      x: Math.min(startPt.x, pt.x),
      y: Math.min(startPt.y, pt.y),
      width: Math.abs(pt.x - startPt.x),
      height: Math.abs(pt.y - startPt.y),
    });
  };

  const handleMouseUp = () => {
    if (!drawing || !draftBox) return;
    if (draftBox.width > 12 && draftBox.height > 8) {
      onAddManualRegion({
        x: Math.round(draftBox.x),
        y: Math.round(draftBox.y),
        width: Math.round(draftBox.width),
        height: Math.round(draftBox.height),
      });
    }
    setStartPt(null);
    setDraftBox(null);
  };

  const img = imgRef.current;
  const pct = (val: number, max?: number) => (max && max > 0 ? `${(val / max) * 100}%` : '0%');

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode('redacted')}
            disabled={!redactedDataUrl}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              viewMode === 'redacted'
                ? 'bg-navy-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-white'
            } disabled:opacity-40`}
          >
            <EyeOff className="h-3.5 w-3.5" />
            Redacted Output
          </button>
          <button
            type="button"
            onClick={() => setViewMode('original')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              viewMode === 'original'
                ? 'bg-amber-100 text-amber-900 border border-amber-200'
                : 'text-slate-600 hover:bg-white'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Original (Local Only)
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDrawing((d) => !d)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
              drawing
                ? 'bg-violet-600 text-white border-violet-600'
                : 'bg-white text-slate-700 border-slate-200 hover:border-violet-400'
            }`}
          >
            <PlusSquare className="h-3.5 w-3.5" />
            {drawing ? 'Drawing Mask (drag image)' : 'Draw Manual Mask'}
          </button>
          {manualCount > 0 && (
            <button
              type="button"
              onClick={onClearManualRegions}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear ({manualCount})
            </button>
          )}
        </div>
      </div>

      {/* Warning banner when viewing original */}
      {viewMode === 'original' && (
        <div className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-lg px-3 py-2">
          Viewing unredacted local preview. Only the <strong>Redacted Output</strong> canvas is ever permitted to leave your device.
        </div>
      )}

      {/* Interactive Image Frame */}
      <div
        className={`relative rounded-xl overflow-hidden border border-slate-200 bg-slate-900/5 select-none ${
          drawing ? 'cursor-crosshair' : 'cursor-default'
        }`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        <img
          ref={imgRef}
          src={displayUrl}
          alt={viewMode === 'redacted' ? 'Redacted screenshot preview' : 'Original local screenshot'}
          className="w-full h-auto block max-h-[520px] object-contain mx-auto bg-slate-100"
          draggable={false}
        />

        {/* Highlight boxes when viewing original so user verifies exact OCR coverage */}
        {viewMode === 'original' &&
          img &&
          regions.map((r) => (
            <div
              key={r.id}
              style={{
                left: pct(r.bbox.x, img.naturalWidth),
                top: pct(r.bbox.y, img.naturalHeight),
                width: pct(r.bbox.width, img.naturalWidth),
                height: pct(r.bbox.height, img.naturalHeight),
              }}
              className={`absolute pointer-events-none rounded-sm border-2 ${
                r.enabled ? 'border-rose-500 bg-rose-500/20' : 'border-dashed border-amber-500 bg-amber-400/10'
              }`}
              title={`${r.category}: ${r.maskedPreview}`}
            />
          ))}

        {/* Active drag box */}
        {draftBox && img && (
          <div
            style={{
              left: pct(draftBox.x, img.naturalWidth),
              top: pct(draftBox.y, img.naturalHeight),
              width: pct(draftBox.width, img.naturalWidth),
              height: pct(draftBox.height, img.naturalHeight),
            }}
            className="absolute border-2 border-violet-600 bg-violet-500/25 pointer-events-none"
          />
        )}
      </div>
    </div>
  );
}
