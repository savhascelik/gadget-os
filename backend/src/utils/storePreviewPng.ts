import zlib from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const WIDTH = 640;
const HEIGHT = 360;
const STRIDE = WIDTH * 4 + 1;
type Rgb = readonly [number, number, number];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

const BASE_ROW = (() => {
  const row = Buffer.alloc(STRIDE);
  row[0] = 0;
  for (let x = 0; x < WIDTH; x += 1) {
    const px = 1 + x * 4;
    row[px] = 11; // #0B0D11
    row[px + 1] = 13;
    row[px + 2] = 17;
    row[px + 3] = 255;
  }
  return row;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function buildPngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function fillRect(raw: Buffer, x0: number, y0: number, w: number, h: number, [r, g, b]: Rgb): void {
  const left = Math.max(0, Math.floor(x0));
  const top = Math.max(0, Math.floor(y0));
  const right = Math.min(WIDTH, Math.floor(x0 + w));
  const bottom = Math.min(HEIGHT, Math.floor(y0 + h));
  if (left >= right || top >= bottom) return;
  for (let y = top; y < bottom; y += 1) {
    const rowStart = y * STRIDE + 1;
    for (let x = left; x < right; x += 1) {
      const px = rowStart + x * 4;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }
}

function strokeRect(raw: Buffer, x: number, y: number, w: number, h: number, t: number, c: Rgb): void {
  fillRect(raw, x, y, w, t, c);
  fillRect(raw, x, y + h - t, w, t, c);
  fillRect(raw, x, y, t, h, c);
  fillRect(raw, x + w - t, y, t, h, c);
}

function renderVariantOne(raw: Buffer, seed: number): void {
  const cardBg: Rgb = [18, 20, 26]; // #12141A
  const borderCol: Rgb = [36, 42, 54];
  const chromeBg: Rgb = [23, 27, 36];
  const inputBg: Rgb = [14, 16, 22];
  const emerald: Rgb = [16, 185, 129]; // #10B981
  const emeraldDeep: Rgb = [11, 61, 46];
  const slateBar: Rgb = [46, 54, 70];
  const slateDim: Rgb = [31, 37, 49];
  const secondaryCol: Rgb = (seed & 1) === 0 ? [56, 189, 248] : [245, 158, 11];

  fillRect(raw, 44, 26, 552, 308, cardBg);
  strokeRect(raw, 44, 26, 552, 308, 2, borderCol);
  fillRect(raw, 46, 28, 548, 34, chromeBg);
  fillRect(raw, 46, 62, 548, 1, borderCol);

  fillRect(raw, 62, 41, 8, 8, slateBar);
  fillRect(raw, 76, 41, 8, 8, slateBar);
  fillRect(raw, 98, 40, 120 + (seed % 50), 10, slateBar);
  fillRect(raw, 468, 36, 110, 18, emeraldDeep);
  strokeRect(raw, 468, 36, 110, 18, 1, emerald);
  fillRect(raw, 476, 42, 6, 6, emerald);
  fillRect(raw, 488, 43, 80, 4, emerald);

  fillRect(raw, 66, 80, 508, 86, inputBg);
  strokeRect(raw, 66, 80, 508, 86, 1, borderCol);
  fillRect(raw, 82, 96, 180 + ((seed >>> 3) % 90), 8, slateBar);
  fillRect(raw, 82, 112, 310 + ((seed >>> 6) % 110), 6, slateDim);
  fillRect(raw, 456, 134, 102, 22, emerald);

  for (let rowIdx = 0; rowIdx < 4; rowIdx += 1) {
    const ry = 184 + rowIdx * 34;
    fillRect(raw, 66, ry, 508, 26, inputBg);
    strokeRect(raw, 66, ry, 508, 26, 1, slateDim);
    const keyW = 90 + (((seed >>> (rowIdx * 4)) & 0x3f) % 64);
    const valW = 70 + (((seed >>> (rowIdx * 5 + 2)) & 0x3f) % 80);
    fillRect(raw, 80, ry + 9, keyW, 8, slateBar);
    fillRect(raw, 280, ry + 9, valW, 8, rowIdx === 0 ? emerald : slateDim);
    fillRect(raw, 520, ry + 8, 38, 10, rowIdx % 2 === 0 ? emeraldDeep : secondaryCol);
  }
}

function renderVariantTwo(raw: Buffer, seed: number): void {
  const cardBg: Rgb = [18, 20, 26]; // #12141A
  const borderCol: Rgb = [36, 42, 54];
  const subSurface: Rgb = [13, 15, 20];
  const slateAccent: Rgb = [100, 116, 139];
  const slateDim: Rgb = [38, 45, 58];
  const emerald: Rgb = [16, 185, 129]; // #10B981
  const emeraldDeep: Rgb = [11, 61, 46];
  const amber: Rgb = [245, 158, 11]; // #F59E0B
  const amberDeep: Rgb = [69, 39, 10];

  fillRect(raw, 36, 24, 568, 36, cardBg);
  strokeRect(raw, 36, 24, 568, 36, 1, borderCol);
  fillRect(raw, 52, 38, 154, 8, slateAccent);
  fillRect(raw, 482, 34, 106, 16, emeraldDeep);
  strokeRect(raw, 482, 34, 106, 16, 1, emerald);

  fillRect(raw, 204, 196, 32, 3, emerald);
  fillRect(raw, 404, 196, 32, 3, amber);

  const cols: Array<{ x: number; accent: Rgb; badge: Rgb }> = [
    { x: 36, accent: slateAccent, badge: slateDim },
    { x: 236, accent: emerald, badge: emeraldDeep },
    { x: 436, accent: amber, badge: amberDeep },
  ];

  cols.forEach((col, idx) => {
    fillRect(raw, col.x, 76, 168, 256, cardBg);
    strokeRect(raw, col.x, 76, 168, 256, 1, idx === 1 ? emerald : borderCol);
    fillRect(raw, col.x, 76, 168, 5, col.accent);
    fillRect(raw, col.x + 14, 96, 78, 16, col.badge);
    strokeRect(raw, col.x + 14, 96, 78, 16, 1, col.accent);

    for (let k = 0; k < 5; k += 1) {
      const boxY = 128 + k * 38;
      fillRect(raw, col.x + 14, boxY, 140, 28, subSurface);
      strokeRect(raw, col.x + 14, boxY, 140, 28, 1, slateDim);
      const barW = 54 + (((seed >>> ((idx * 5 + k) % 24)) & 0x3f) % 66);
      fillRect(raw, col.x + 24, boxY + 10, barW, 8, k === 0 ? col.accent : slateAccent);
    }
  });
}

const previewCache = new Map<string, Buffer>();

export function generateStorePreviewPng(seedSlug: string, variant: 1 | 2): Buffer {
  const normalized = (seedSlug || 'gadget').trim().toLowerCase() || 'gadget';
  const safeVariant: 1 | 2 = variant === 2 ? 2 : 1;
  const cacheKey = `${normalized}:v${safeVariant}`;
  const cached = previewCache.get(cacheKey);
  if (cached) return cached;

  const raw = Buffer.allocUnsafe(STRIDE * HEIGHT);
  for (let y = 0; y < HEIGHT; y += 1) BASE_ROW.copy(raw, y * STRIDE);

  const seed = hashSeed(`${normalized}:${safeVariant}`);
  strokeRect(raw, 12, 12, WIDTH - 24, HEIGHT - 24, 1, [24, 28, 37]);
  if (safeVariant === 1) renderVariantOne(raw, seed);
  else renderVariantTwo(raw, seed);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(WIDTH, 0);
  ihdr.writeUInt32BE(HEIGHT, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const compressed = zlib.deflateSync(raw, { level: 1 });
  const png = Buffer.concat([
    PNG_SIGNATURE,
    buildPngChunk('IHDR', ihdr),
    buildPngChunk('IDAT', compressed),
    buildPngChunk('IEND', Buffer.alloc(0)),
  ]);

  if (previewCache.size >= 64) {
    const oldest = previewCache.keys().next().value;
    if (oldest) previewCache.delete(oldest);
  }
  previewCache.set(cacheKey, png);
  return png;
}
