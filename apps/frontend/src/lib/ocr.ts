import { createWorker } from 'tesseract.js';
import type { OcrLine, OcrResult, OcrWord } from '@idot-agent/shared';

function loadImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('Failed to decode screenshot image for OCR.'));
    img.src = dataUrl;
  });
}

/**
 * Runs Tesseract.js OCR 100% LOCALLY in the browser.
 * Extracts word-level and line-level bounding boxes so PII redaction masks exact pixel coordinates.
 */
export async function runLocalOcr(
  imageDataUrl: string,
  onProgress?: (progress: number, status: string) => void,
): Promise<OcrResult> {
  const startedAt = performance.now();
  const { width, height } = await loadImageDimensions(imageDataUrl);

  const worker = await createWorker('eng', undefined, {
    logger: (msg) => {
      if (onProgress && typeof msg.progress === 'number') {
        onProgress(Math.round(msg.progress * 100), msg.status || 'Running local OCR...');
      }
    },
  });

  try {
    const { data } = await worker.recognize(imageDataUrl, {}, { blocks: true });

    const words: OcrWord[] = [];
    const lines: OcrLine[] = [];
    let lineIdx = 0;

    // Tesseract v6 exposes structured hierarchy under blocks -> paragraphs -> lines -> words
    const blocks = data.blocks ?? [];
    for (const block of blocks) {
      for (const paragraph of block.paragraphs ?? []) {
        for (const line of paragraph.lines ?? []) {
          const lineWords: OcrWord[] = [];
          for (const w of line.words ?? []) {
            const text = (w.text ?? '').trim();
            if (!text) continue;
            const wordObj: OcrWord = {
              text,
              confidence: w.confidence ?? 0,
              bbox: {
                x: w.bbox.x0,
                y: w.bbox.y0,
                width: Math.max(0, w.bbox.x1 - w.bbox.x0),
                height: Math.max(0, w.bbox.y1 - w.bbox.y0),
              },
              lineIndex: lineIdx,
            };
            words.push(wordObj);
            lineWords.push(wordObj);
          }
          if (lineWords.length > 0) {
            lines.push({
              text: line.text.trim(),
              confidence: line.confidence ?? 0,
              bbox: {
                x: line.bbox.x0,
                y: line.bbox.y0,
                width: Math.max(0, line.bbox.x1 - line.bbox.x0),
                height: Math.max(0, line.bbox.y1 - line.bbox.y0),
              },
              words: lineWords,
            });
            lineIdx += 1;
          }
        }
      }
    }

    return {
      fullText: data.text ?? '',
      confidence: data.confidence ?? 0,
      imageWidth: width,
      imageHeight: height,
      words,
      lines,
      durationMs: Math.round(performance.now() - startedAt),
    };
  } finally {
    await worker.terminate();
  }
}
