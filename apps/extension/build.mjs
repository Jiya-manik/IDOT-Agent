import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import esbuild from 'esbuild';

const root = path.resolve(import.meta.dirname);
const dist = path.join(root, 'dist');
const iconsDir = path.join(dist, 'icons');

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(iconsDir, { recursive: true });

// Minimal pure-Node PNG generator for crisp dark-navy + blue/violet shield icons (16, 48, 128)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function generateIconPng(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const nx = x / (size - 1);
      const ny = y / (size - 1);
      // Rounded navy badge background with subtle blue-violet gradient
      const dx = Math.abs(nx - 0.5);
      const dy = Math.abs(ny - 0.5);
      const inCorner = dx > 0.34 && dy > 0.34 && Math.hypot(dx - 0.34, dy - 0.34) > 0.16;
      if (inCorner) {
        raw[idx] = 0; raw[idx + 1] = 0; raw[idx + 2] = 0; raw[idx + 3] = 0;
        continue;
      }
      // Shield glyph silhouette
      const inShield =
        ny >= 0.2 && ny <= 0.8 &&
        ((ny <= 0.55 && dx <= 0.24) || (ny > 0.55 && dx <= 0.24 * (1 - (ny - 0.55) / 0.27)));
      // Inner eye dot
      const distCenter = Math.hypot(nx - 0.5, ny - 0.48);
      if (distCenter < 0.085) {
        // Bright cyan/white privacy eye core
        raw[idx] = 240; raw[idx + 1] = 249; raw[idx + 2] = 255; raw[idx + 3] = 255;
      } else if (inShield) {
        // Blue -> Violet accent gradient
        raw[idx] = Math.round(59 + ny * 80);
        raw[idx + 1] = Math.round(130 - ny * 45);
        raw[idx + 2] = Math.round(246);
        raw[idx + 3] = 255;
      } else {
        // Dark navy base
        raw[idx] = Math.round(15 + nx * 12);
        raw[idx + 1] = Math.round(23 + ny * 10);
        raw[idx + 2] = Math.round(42 + ny * 18);
        raw[idx + 3] = 255;
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const size of [16, 48, 128]) {
  fs.writeFileSync(path.join(iconsDir, `icon${size}.png`), generateIconPng(size));
}

await Promise.all([
  esbuild.build({
    entryPoints: [path.join(root, 'src/background.ts')],
    bundle: true,
    outfile: path.join(dist, 'background.js'),
    format: 'esm',
    target: 'chrome120',
    platform: 'browser',
  }),
  esbuild.build({
    entryPoints: [path.join(root, 'src/content.ts')],
    bundle: true,
    outfile: path.join(dist, 'content.js'),
    format: 'iife',
    target: 'chrome120',
    platform: 'browser',
  }),
  esbuild.build({
    entryPoints: [path.join(root, 'src/popup/popup.ts')],
    bundle: true,
    outfile: path.join(dist, 'popup.js'),
    format: 'esm',
    target: 'chrome120',
    platform: 'browser',
  }),
]);

fs.copyFileSync(path.join(root, 'manifest.json'), path.join(dist, 'manifest.json'));
fs.copyFileSync(path.join(root, 'src/popup/popup.html'), path.join(dist, 'popup.html'));
fs.copyFileSync(path.join(root, 'src/popup/popup.css'), path.join(dist, 'popup.css'));

console.log('[Extension] Built Chrome Extension Manifest V3 to dist/');
