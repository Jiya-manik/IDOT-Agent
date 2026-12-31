import type { RedactionRegion, RedactionStyle } from '@idot-agent/shared';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load screenshot image.'));
    img.src = src;
  });
}

/**
 * Computes SHA-256 hex digest of a base64 data URL (used in privacy audit logs).
 */
export async function computeSha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Renders permanent local pixel redaction onto an offscreen canvas.
 * Supports solid blackout, heavy Gaussian blur, and coarse pixelation.
 * Returns a NEW redacted PNG data URL — original pixels inside masked regions are destroyed.
 */
export async function applyPixelRedaction(
  originalDataUrl: string,
  regions: RedactionRegion[],
  style: RedactionStyle = 'blackout',
): Promise<{ redactedDataUrl: string; imageHashSha256: string }> {
  const img = await loadImage(originalDataUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('HTML5 Canvas 2D context is unavailable.');

  ctx.drawImage(img, 0, 0);

  for (const region of regions) {
    if (!region.enabled) continue;
    const x = Math.max(0, Math.floor(region.bbox.x));
    const y = Math.max(0, Math.floor(region.bbox.y));
    const w = Math.min(canvas.width - x, Math.ceil(region.bbox.width));
    const h = Math.min(canvas.height - y, Math.ceil(region.bbox.height));
    if (w <= 0 || h <= 0) continue;

    if (style === 'blackout') {
      ctx.fillStyle = '#0b1224';
      ctx.fillRect(x, y, w, h);
      // Subtle category label bar inside larger regions
      if (w >= 64 && h >= 18) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = `600 ${Math.min(12, Math.max(9, Math.floor(h * 0.45)))}px Inter, sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.fillText(`REDACTED`, x + 6, y + h / 2);
      }
    } else if (style === 'pixelate') {
      const pixelSize = Math.max(8, Math.min(20, Math.floor(Math.min(w, h) * 0.45)));
      const imageData = ctx.getImageData(x, y, w, h);
      const data = imageData.data;
      for (let py = 0; py < h; py += pixelSize) {
        for (let px = 0; px < w; px += pixelSize) {
          let r = 0, g = 0, b = 0, count = 0;
          for (let dy = 0; dy < pixelSize && py + dy < h; dy++) {
            for (let dx = 0; dx < pixelSize && px + dx < w; dx++) {
              const i = ((py + dy) * w + (px + dx)) * 4;
              r += data[i]; g += data[i + 1]; b += data[i + 2]; count++;
            }
          }
          ctx.fillStyle = `rgb(${Math.round(r / count)},${Math.round(g / count)},${Math.round(b / count)})`;
          ctx.fillRect(x + px, y + py, Math.min(pixelSize, w - px), Math.min(pixelSize, h - py));
        }
      }
    } else {
      // Heavy multi-pass blur + slight translucent overlay to prevent edge reconstruction
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.filter = 'blur(14px)';
      ctx.drawImage(img, 0, 0);
      ctx.drawImage(img, 0, 0);
      ctx.filter = 'none';
      ctx.fillStyle = 'rgba(11, 18, 36, 0.35)';
      ctx.fillRect(x, y, w, h);
      ctx.restore();
    }
  }

  const redactedDataUrl = canvas.toDataURL('image/png');
  const imageHashSha256 = await computeSha256Hex(redactedDataUrl);
  return { redactedDataUrl, imageHashSha256 };
}

/**
 * Generates a realistic synthetic sample browser invoice/profile screenshot purely locally
 * using clearly fictional placeholder PII so users can immediately test local OCR & redaction.
 */
export function generateSampleTestScreenshot(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1120;
  canvas.height = 680;
  const ctx = canvas.getContext('2d')!;

  // White browser viewport
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Top browser chrome bar
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, 52);
  ctx.fillStyle = '#334155';
  ctx.fillRect(140, 14, 700, 24);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '14px Inter, sans-serif';
  ctx.fillText('https://portal.example-saas.org/account/overview', 156, 31);

  // Card
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.fillRect(80, 96, 960, 520);
  ctx.strokeRect(80, 96, 960, 520);

  // Heading
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 30px Inter, sans-serif';
  ctx.fillText('Customer Support Ticket #48291', 124, 158);

  ctx.fillStyle = '#475569';
  ctx.font = '18px Inter, sans-serif';
  ctx.fillText('Review ticket details and locate the Export Summary button.', 124, 198);

  // Synthetic PII lines (high contrast for accurate OCR)
  const rows: Array<[string, string]> = [
    ['Account Owner:', 'Alex Rivera'],
    ['Email Address:', 'alex.rivera@example-corp.org'],
    ['Phone Number:', '415-555-0194'],
    ['Client IP:', '192.168.10.42'],
    ['SSN Reference:', '123-45-6789'],
    ['Billing Address:', '742 Evergreen Terrace Ave'],
    ['Issue Summary:', 'Dashboard CSV export button returns a timeout error.'],
  ];

  let y = 264;
  for (const [label, value] of rows) {
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 20px Inter, sans-serif';
    ctx.fillText(label, 124, y);
    ctx.fillStyle = '#0f172a';
    ctx.font = '20px Inter, sans-serif';
    ctx.fillText(value, 330, y);
    y += 48;
  }

  // Action button
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(124, 540, 210, 46);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px Inter, sans-serif';
  ctx.fillText('Export Summary', 162, 570);

  return canvas.toDataURL('image/png');
}
