import zlib from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildPngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);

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

function buildSymmetricGlyphPattern(seed: string): boolean[][] {
  let state = hashSeed(seed || 'gadget');
  const grid: boolean[][] = Array.from({ length: 5 }, () => Array<boolean>(5).fill(false));
  let activeCount = 0;

  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const bit = ((state >>> 16) & 1) === 1;
      grid[row][col] = bit;
      grid[row][4 - col] = bit;
      if (bit) activeCount += col === 2 ? 1 : 2;
    }
  }

  // Guarantee a balanced, recognizable geometric centerpiece even for sparse hashes
  if (activeCount < 6) {
    grid[1][2] = true;
    grid[2][1] = true;
    grid[2][2] = true;
    grid[2][3] = true;
    grid[3][2] = true;
  }

  return grid;
}

function insideRoundedRect(
  x: number,
  y: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
  radius: number
): boolean {
  if (x < left || x > right || y < top || y > bottom) return false;
  const cx = x < left + radius ? left + radius : x > right - radius ? right - radius : x;
  const cy = y < top + radius ? top + radius : y > bottom - radius ? bottom - radius : y;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

const iconCache = new Map<string, Buffer>();

export function generateGadgetPngIcon(seedSlug: string, size: 192 | 512): Buffer {
  const normalizedSlug = (seedSlug || 'gadget').trim().toLowerCase() || 'gadget';
  const cacheKey = `${normalizedSlug}:${size}`;
  const cached = iconCache.get(cacheKey);
  if (cached) return cached;

  const pattern = buildSymmetricGlyphPattern(normalizedSlug);
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);

  const pad = Math.round(size * 0.05);
  const outerLeft = pad;
  const outerTop = pad;
  const outerRight = size - 1 - pad;
  const outerBottom = size - 1 - pad;
  const outerRadius = Math.round(size * 0.22);

  const borderThickness = Math.max(3, Math.round(size * 0.025));
  const innerLeft = outerLeft + borderThickness;
  const innerTop = outerTop + borderThickness;
  const innerRight = outerRight - borderThickness;
  const innerBottom = outerBottom - borderThickness;
  const innerRadius = Math.max(4, outerRadius - borderThickness);

  // Inner glyph bounding box
  const glyphBox = Math.round(size * 0.48);
  const glyphOrigin = Math.floor((size - glyphBox) / 2);
  const cellSize = glyphBox / 5;
  const cellGap = Math.max(2, Math.round(size * 0.014));

  for (let y = 0; y < size; y += 1) {
    const rowOffset = y * stride;
    raw[rowOffset] = 0; // Filter type 0 (None)

    for (let x = 0; x < size; x += 1) {
      const px = rowOffset + 1 + x * 4;

      if (!insideRoundedRect(x, y, outerLeft, outerTop, outerRight, outerBottom, outerRadius)) {
        // Opaque deep obsidian backdrop (#090A0D) for clean Android/Desktop maskable compatibility
        raw[px] = 9;
        raw[px + 1] = 10;
        raw[px + 2] = 13;
        raw[px + 3] = 255;
        continue;
      }

      if (!insideRoundedRect(x, y, innerLeft, innerTop, innerRight, innerBottom, innerRadius)) {
        // Crisp emerald (#10B981) tile border
        raw[px] = 16;
        raw[px + 1] = 185;
        raw[px + 2] = 129;
        raw[px + 3] = 255;
        continue;
      }

      // Dark slate surface (#0D0F14) with subtle top highlight
      let r = 13;
      let g = 15;
      let b = 20;
      if (y < innerTop + Math.round(size * 0.14)) {
        r = 18;
        g = 21;
        b = 28;
      }

      // Render 5x5 symmetric geometric glyph
      if (
        x >= glyphOrigin &&
        x < glyphOrigin + glyphBox &&
        y >= glyphOrigin &&
        y < glyphOrigin + glyphBox
      ) {
        const col = Math.min(4, Math.floor((x - glyphOrigin) / cellSize));
        const row = Math.min(4, Math.floor((y - glyphOrigin) / cellSize));
        const localX = x - glyphOrigin - col * cellSize;
        const localY = y - glyphOrigin - row * cellSize;

        if (
          pattern[row][col] &&
          localX >= cellGap &&
          localX < cellSize - cellGap &&
          localY >= cellGap &&
          localY < cellSize - cellGap
        ) {
          if (row === 2 && col === 2) {
            // Center core accent (#34D399)
            r = 52;
            g = 211;
            b = 153;
          } else {
            // Primary emerald (#10B981)
            r = 16;
            g = 185;
            b = 129;
          }
        }
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // Color type 6: RGBA
  ihdr[10] = 0; // Compression: deflate
  ihdr[11] = 0; // Filter: standard
  ihdr[12] = 0; // Interlace: none

  const compressed = zlib.deflateSync(raw, { level: 6 });
  const pngBuffer = Buffer.concat([
    PNG_SIGNATURE,
    buildPngChunk('IHDR', ihdr),
    buildPngChunk('IDAT', compressed),
    buildPngChunk('IEND', Buffer.alloc(0)),
  ]);

  if (iconCache.size >= 64) {
    const oldest = iconCache.keys().next().value;
    if (oldest) iconCache.delete(oldest);
  }
  iconCache.set(cacheKey, pngBuffer);
  return pngBuffer;
}
