import {
  BoundingBox,
  OcrResult,
  PiiCategory,
  PiiMatch,
  RedactionRegion,
  RedactionStyle,
  RedactionSummary,
} from './types.js';
import { detectPii } from './piiDetector.js';
import { DEFAULT_ENABLED_CATEGORIES } from './schemas.js';

interface WordSpan {
  start: number;
  end: number;
  bbox: BoundingBox;
  text: string;
}

function clampBox(box: BoundingBox, maxWidth: number, maxHeight: number, padding: number): BoundingBox {
  const x = Math.max(0, Math.floor(box.x - padding));
  const y = Math.max(0, Math.floor(box.y - padding));
  const right = Math.min(maxWidth > 0 ? maxWidth : Number.MAX_SAFE_INTEGER, Math.ceil(box.x + box.width + padding));
  const bottom = Math.min(maxHeight > 0 ? maxHeight : Number.MAX_SAFE_INTEGER, Math.ceil(box.y + box.height + padding));
  return {
    x,
    y,
    width: Math.max(0, right - x),
    height: Math.max(0, bottom - y),
  };
}

function unionBoxes(boxes: BoundingBox[]): BoundingBox {
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.width));
  const maxY = Math.max(...boxes.map((b) => b.y + b.height));
  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

function boxesCloseOrOverlapping(a: BoundingBox, b: BoundingBox, gap = 2): boolean {
  return !(
    a.x + a.width + gap < b.x ||
    b.x + b.width + gap < a.x ||
    a.y + a.height + gap < b.y ||
    b.y + b.height + gap < a.y
  );
}

/**
 * Maps OCR word bounding boxes into exact character spans over a reconstructed text
 * so multi-word PII (phone numbers, addresses, spaced credit cards) yields precise mask rectangles.
 */
export function buildRedactionPlanFromOcr(
  ocr: OcrResult,
  options: {
    enabledCategories?: Partial<Record<PiiCategory, boolean>>;
    paddingPx?: number;
    style?: RedactionStyle;
  } = {},
): {
  matches: PiiMatch[];
  regions: RedactionRegion[];
  reconstructedText: string;
  redactedText: string;
  summary: RedactionSummary;
} {
  const enabledCategories = options.enabledCategories ?? DEFAULT_ENABLED_CATEGORIES;
  const paddingPx = options.paddingPx ?? 4;
  const style = options.style ?? 'blackout';

  const wordSpans: WordSpan[] = [];
  let cursor = 0;
  let lastLineIndex: number | undefined;
  let reconstructed = '';

  for (const word of ocr.words) {
    const clean = word.text ?? '';
    if (!clean.trim()) continue;
    if (cursor > 0) {
      const separator = lastLineIndex !== undefined && word.lineIndex !== lastLineIndex ? '\n' : ' ';
      reconstructed += separator;
      cursor += separator.length;
    }
    wordSpans.push({
      start: cursor,
      end: cursor + clean.length,
      bbox: word.bbox,
      text: clean,
    });
    reconstructed += clean;
    cursor += clean.length;
    lastLineIndex = word.lineIndex;
  }

  const textToScan = reconstructed || ocr.fullText;
  const detected = detectPii(textToScan, enabledCategories);
  const regions: RedactionRegion[] = [];

  for (const match of detected.matches) {
    const overlappingWords = wordSpans.filter((ws) => ws.start < match.endIndex && ws.end > match.startIndex);
    if (overlappingWords.length === 0) continue;

    // Group words that are vertically aligned (same line) into merged bounding boxes
    const lines: BoundingBox[][] = [];
    for (const ow of overlappingWords) {
      const targetLine = lines.find((line) => {
        const ref = line[0];
        const refMidY = ref.y + ref.height / 2;
        const curMidY = ow.bbox.y + ow.bbox.height / 2;
        return Math.abs(refMidY - curMidY) <= Math.max(ref.height, ow.bbox.height) * 0.7;
      });
      if (targetLine) {
        targetLine.push(ow.bbox);
      } else {
        lines.push([ow.bbox]);
      }
    }

    lines.forEach((lineBoxes, lineIdx) => {
      const merged = clampBox(unionBoxes(lineBoxes), ocr.imageWidth, ocr.imageHeight, paddingPx);
      if (merged.width > 0 && merged.height > 0) {
        regions.push({
          id: lines.length === 1 ? match.id : `${match.id}_line_${lineIdx + 1}`,
          category: match.category,
          severity: match.severity,
          maskedPreview: match.maskedValue,
          bbox: merged,
          enabled: true,
          reason: match.reason,
          source: 'ocr',
        });
      }
    });
  }

  // Merge strictly overlapping regions of same priority if they collide visually
  const mergedRegions = mergeOverlappingRegions(regions);
  const summary = computeRedactionSummary(mergedRegions, detected.redactedText, enabledCategories, style);

  return {
    matches: detected.matches,
    regions: mergedRegions,
    reconstructedText: textToScan,
    redactedText: detected.redactedText,
    summary,
  };
}

export function mergeOverlappingRegions(regions: RedactionRegion[]): RedactionRegion[] {
  const result: RedactionRegion[] = [];
  for (const region of regions) {
    const existing = result.find(
      (r) => r.enabled === region.enabled && r.category === region.category && boxesCloseOrOverlapping(r.bbox, region.bbox, 2),
    );
    if (existing) {
      existing.bbox = unionBoxes([existing.bbox, region.bbox]);
    } else {
      result.push({ ...region, bbox: { ...region.bbox } });
    }
  }
  return result;
}

/**
 * Re-scans redacted text to confirm zero residual sensitive values remain before external transmission.
 */
export function computeRedactionSummary(
  regions: RedactionRegion[],
  redactedText: string,
  enabledCategories: Partial<Record<PiiCategory, boolean>> = DEFAULT_ENABLED_CATEGORIES,
  style: RedactionStyle = 'blackout',
  imageHashSha256?: string,
): RedactionSummary {
  const active = regions.filter((r) => r.enabled);
  const skipped = regions.filter((r) => !r.enabled);
  const categories: Record<string, number> = {};
  for (const r of active) {
    categories[r.category] = (categories[r.category] ?? 0) + 1;
  }

  const residualCheck = detectPii(redactedText, enabledCategories);
  const residualPiiCount = residualCheck.matches.length;

  return {
    totalDetected: regions.length,
    totalRedacted: active.length,
    totalSkipped: skipped.length,
    categories,
    residualPiiCount,
    isSafeForTransmission: residualPiiCount === 0 && skipped.length === 0,
    imageHashSha256,
    style,
  };
}
