import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(REPO_ROOT, 'frontend', 'public');
const CATALOG_TS_PATH = path.join(REPO_ROOT, 'frontend', 'src', 'pwa', 'staticPwaCatalog.ts');
const API_BASE = process.env.PWA_SYNC_API_BASE || 'https://gadgetos-api.tweezing.app/api/v1';

// Deterministic pure-Node PNG generator guaranteeing exact 192x192 & 512x512 IHDR dimensions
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

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildPngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function hashSeed(seed) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const PALETTES = [
  { bg1: [6, 78, 59], bg2: [16, 185, 129], fg: [236, 253, 245] },
  { bg1: [30, 58, 138], bg2: [59, 130, 246], fg: [239, 246, 255] },
  { bg1: [124, 45, 18], bg2: [249, 115, 22], fg: [255, 247, 237] },
  { bg1: [88, 28, 135], bg2: [168, 85, 247], fg: [250, 245, 255] },
  { bg1: [136, 19, 55], bg2: [244, 63, 94], fg: [255, 241, 242] },
  { bg1: [15, 23, 42], bg2: [16, 185, 129], fg: [255, 255, 255] },
];

function generateCrispIconPng(seed, size, isPlatformRoot = false) {
  const pal = isPlatformRoot ? PALETTES[5] : PALETTES[hashSeed(seed) % (PALETTES.length - 1)];
  let state = hashSeed(seed || 'gadgetos');
  const grid = Array.from({ length: 5 }, () => Array(5).fill(false));
  let count = 0;
  for (let r = 0; r < 5; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const bit = isPlatformRoot
        ? (r === 0 && c === 2) || (r === 1 && c >= 1) || (r === 2) || (r === 3 && c >= 1) || (r === 4 && c === 2)
        : ((state >>> 16) & 1) === 1;
      grid[r][c] = bit;
      grid[r][4 - c] = bit;
      if (bit) count += c === 2 ? 1 : 2;
    }
  }
  if (count < 5) {
    grid[1][2] = true;
    grid[2][1] = true;
    grid[2][2] = true;
    grid[2][3] = true;
    grid[3][2] = true;
  }

  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  const pad = Math.round(size * 0.24);
  const cell = (size - pad * 2) / 5;

  for (let y = 0; y < size; y += 1) {
    const rowOff = y * stride;
    raw[rowOff] = 0;
    const ny = y / (size - 1);
    for (let x = 0; x < size; x += 1) {
      const nx = x / (size - 1);
      const t = Math.min(1, Math.max(0, (nx * 0.55 + ny * 0.45)));
      let r = Math.round(pal.bg1[0] + (pal.bg2[0] - pal.bg1[0]) * t);
      let g = Math.round(pal.bg1[1] + (pal.bg2[1] - pal.bg1[1]) * t);
      let b = Math.round(pal.bg1[2] + (pal.bg2[2] - pal.bg1[2]) * t);

      if (x >= pad && x < size - pad && y >= pad && y < size - pad) {
        const gx = Math.min(4, Math.floor((x - pad) / cell));
        const gy = Math.min(4, Math.floor((y - pad) / cell));
        const lx = ((x - pad) % cell) / cell;
        const ly = ((y - pad) % cell) / cell;
        if (grid[gy][gx] && lx > 0.08 && lx < 0.92 && ly > 0.08 && ly < 0.92) {
          r = pal.fg[0];
          g = pal.fg[1];
          b = pal.fg[2];
        }
      }

      const px = rowOff + 1 + x * 4;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    PNG_SIGNATURE,
    buildPngChunk('IHDR', ihdr),
    buildPngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    buildPngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function hasExactPngDimensions(buf, expectedSize) {
  if (!buf || buf.length < 24) return false;
  if (!buf.subarray(0, 8).equals(PNG_SIGNATURE)) return false;
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  return w === expectedSize && h === expectedSize;
}

async function fetchExactPngOrFallback(slug, size) {
  try {
    const res = await fetch(`${API_BASE}/pwa/${encodeURIComponent(slug)}/icon-${size}.png`);
    if (res.ok) {
      const arr = Buffer.from(await res.arrayBuffer());
      if (hasExactPngDimensions(arr, size)) {
        return arr;
      }
    }
  } catch {
    // Fallback to deterministic exact-dimension PNG
  }
  return generateCrispIconPng(slug, size, false);
}

async function main() {
  // 1. Root GadgetOS Platform PWA icons + manifest.webmanifest
  const rootIconsDir = path.join(PUBLIC_DIR, 'pwa-icons');
  fs.mkdirSync(rootIconsDir, { recursive: true });
  fs.writeFileSync(path.join(rootIconsDir, 'icon-192.png'), generateCrispIconPng('gadgetos-root', 192, true));
  fs.writeFileSync(path.join(rootIconsDir, 'icon-512.png'), generateCrispIconPng('gadgetos-root', 512, true));

  const rootManifest = {
    id: '/',
    name: 'GadgetOS — Hybrid AI Apps',
    short_name: 'GadgetOS',
    description: 'Build once with Cloud Gemini. Run personal apps locally on Gemini Nano for $0.00.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['window-controls-overlay', 'standalone'],
    orientation: 'any',
    background_color: '#0B0D11',
    theme_color: '#0B0D11',
    icons: [
      { src: '/pwa-icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/pwa-icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      {
        name: 'Explore App Store',
        short_name: 'Store',
        url: '/store',
        icons: [{ src: '/pwa-icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
  fs.writeFileSync(
    path.join(PUBLIC_DIR, 'manifest.webmanifest'),
    JSON.stringify(rootManifest, null, 2) + '\n',
    'utf8'
  );

  // 2. Collect Default Built-in Apps + Live Store Apps
  const apps = new Map([
    [
      'receipt-splitter',
      {
        slug: 'receipt-splitter',
        title: 'Receipt & Tip Split Studio',
        subtitle: 'Multimodal receipt line-item parser and fair party split calculator',
      },
    ],
    [
      'tone-studio',
      {
        slug: 'tone-studio',
        title: 'Executive Tone Studio',
        subtitle: 'Private local tone calibrator across concise, warm, and executive styles',
      },
    ],
    [
      'nda-scanner',
      {
        slug: 'nda-scanner',
        title: 'NDA & Contract Risk Scanner',
        subtitle: 'Chunked clause risk triage powered by local Gemini Nano',
      },
    ],
    [
      'action-board',
      {
        slug: 'action-board',
        title: 'Notes to Action Board',
        subtitle: 'Extract structured Kanban action items from notes and inter-app messages',
      },
    ],
  ]);

  try {
    const storeRes = await fetch(`${API_BASE}/store`);
    if (storeRes.ok) {
      const storeJson = await storeRes.json();
      for (const item of storeJson.listings || []) {
        if (item.storeSlug) {
          apps.set(item.storeSlug, {
            slug: item.storeSlug,
            title: item.title || item.storeSlug,
            subtitle: item.subtitle || item.storeDescription || 'Standalone Hybrid AI App on GadgetOS',
          });
        }
      }
    }
  } catch (err) {
    console.warn('[PWA Sync] Live Store fetch skipped, using defaults:', err.message);
  }

  const syncedSlugs = [];
  for (const [slug, meta] of apps.entries()) {
    const encoded = encodeURIComponent(slug);
    const appDir = path.join(PUBLIC_DIR, 'pwa', slug);
    fs.mkdirSync(appDir, { recursive: true });

    const [icon192, icon512] = await Promise.all([
      fetchExactPngOrFallback(slug, 192),
      fetchExactPngOrFallback(slug, 512),
    ]);
    fs.writeFileSync(path.join(appDir, 'icon-192.png'), icon192);
    fs.writeFileSync(path.join(appDir, 'icon-512.png'), icon512);

    const shortName = meta.title.length > 24 ? meta.title.slice(0, 24).trim() : meta.title;
    const appManifest = {
      id: `/app/${encoded}`,
      name: meta.title,
      short_name: shortName,
      description: `${meta.subtitle} — Powered by GadgetOS`,
      start_url: `/app/${encoded}`,
      scope: `/app/${encoded}`,
      display: 'standalone',
      display_override: ['window-controls-overlay', 'standalone'],
      orientation: 'any',
      background_color: '#0B0D11',
      theme_color: '#0B0D11',
      icons: [
        { src: `/pwa/${encoded}/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: `/pwa/${encoded}/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'maskable' },
        { src: `/pwa/${encoded}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: `/pwa/${encoded}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    };

    fs.writeFileSync(
      path.join(appDir, 'manifest.webmanifest'),
      JSON.stringify(appManifest, null, 2) + '\n',
      'utf8'
    );
    syncedSlugs.push(slug);
  }

  syncedSlugs.sort();
  const tsContent = [
    '// Auto-generated by scripts/sync-static-pwa-assets.mjs — same-origin WebAPK manifests on Firebase Hosting',
    'export const STATIC_SAME_ORIGIN_PWA_SLUGS: ReadonlySet<string> = new Set([',
    ...syncedSlugs.map((s) => `  ${JSON.stringify(s)},`),
    ']);',
    '',
  ].join('\n');
  fs.writeFileSync(CATALOG_TS_PATH, tsContent, 'utf8');

  console.log(`[PWA Sync] Generated root manifest + ${syncedSlugs.length} same-origin /pwa/:slug manifests.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
