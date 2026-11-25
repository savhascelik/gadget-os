import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Hono } from 'hono';
import type { BackendEnv } from '../config/env.js';
import type { AppDatabase } from '../db/database.js';
import type { AuthVariables } from '../middleware/auth.js';

const MAX_MEDIA_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

interface DetectedImageMeta {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  ext: '.png' | '.jpg' | '.webp';
  width: number;
  height: number;
}

export function inspectImageMagicBytes(buf: Buffer): DetectedImageMeta | null {
  if (buf.length >= 24) {
    const isPng =
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a &&
      buf.subarray(12, 16).toString('ascii') === 'IHDR';

    if (isPng) {
      return {
        mimeType: 'image/png',
        ext: '.png',
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
      };
    }
  }

  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let width = 0;
    let height = 0;
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) break;
      const marker = buf[offset + 1];
      if (marker === 0xc0 || marker === 0xc2) {
        height = buf.readUInt16BE(offset + 5);
        width = buf.readUInt16BE(offset + 7);
        break;
      }
      const segLen = buf.readUInt16BE(offset + 2);
      if (segLen < 2) break;
      offset += 2 + segLen;
    }
    return { mimeType: 'image/jpeg', ext: '.jpg', width, height };
  }

  if (
    buf.length >= 16 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: '.webp', width: 0, height: 0 };
  }

  return null;
}

export function readStoredMediaBuffer(
  db: AppDatabase,
  cfg: BackendEnv,
  mediaId: string
): { buffer: Buffer; mimeType: string } | null {
  const row = db.sqlite
    .prepare(`SELECT id, mime_type, file_name FROM media_assets WHERE id = ?`)
    .get(mediaId) as { id: string; mime_type: string; file_name: string } | undefined;

  if (!row) return null;

  if (db.isMemory) {
    const mem = db.memoryMediaBlobs.get(row.id);
    return mem ? { buffer: mem, mimeType: row.mime_type } : null;
  }

  const filePath = path.join(path.resolve(cfg.mediaStorageDir), path.basename(row.file_name));
  if (!fs.existsSync(filePath)) return null;
  return {
    buffer: fs.readFileSync(filePath),
    mimeType: row.mime_type,
  };
}

export function createMediaRoutes(db: AppDatabase, cfg: BackendEnv) {
  const router = new Hono<{ Variables: AuthVariables }>();

  router.post('/', async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required.' }, 401);

    let body: {
      dataBase64?: string;
      dataUrl?: string;
      mimeType?: string;
      purpose?: 'icon' | 'screenshot';
    };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON payload.' }, 400);
    }

    const rawInput =
      typeof body.dataBase64 === 'string' && body.dataBase64.trim()
        ? body.dataBase64.trim()
        : typeof body.dataUrl === 'string' && body.dataUrl.trim()
          ? body.dataUrl.trim()
          : '';

    if (!rawInput) {
      return c.json({ error: 'Base64 image data is required.' }, 400);
    }

    let declaredMime = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    let base64Payload = rawInput;
    const dataUrlMatch = /^data:([^;]+);base64,(.+)$/is.exec(rawInput);
    if (dataUrlMatch) {
      if (!declaredMime) declaredMime = dataUrlMatch[1].trim().toLowerCase();
      base64Payload = dataUrlMatch[2].trim();
    }

    if (!ALLOWED_MIMES.has(declaredMime)) {
      return c.json(
        { error: 'Unsupported media MIME type. Allowed: image/png, image/jpeg, image/webp.' },
        400
      );
    }

    const buffer = Buffer.from(base64Payload, 'base64');
    if (buffer.length === 0) {
      return c.json({ error: 'Decoded image buffer is empty.' }, 400);
    }
    if (buffer.length > MAX_MEDIA_BYTES) {
      return c.json({ error: 'Media asset exceeds maximum 2MB size limit.' }, 400);
    }

    const detected = inspectImageMagicBytes(buffer);
    if (!detected || detected.mimeType !== declaredMime) {
      return c.json(
        { error: 'Binary magic-byte signature does not match a valid PNG, JPEG, or WebP image.' },
        400
      );
    }

    const id = `med_${crypto.randomBytes(12).toString('hex')}`;
    const fileName = `${id}${detected.ext}`;
    const now = new Date().toISOString();

    if (db.isMemory) {
      db.memoryMediaBlobs.set(id, buffer);
    } else {
      const resolvedDir = path.resolve(cfg.mediaStorageDir);
      fs.mkdirSync(resolvedDir, { recursive: true });
      fs.writeFileSync(path.join(resolvedDir, fileName), buffer);
    }

    db.sqlite
      .prepare(
        `INSERT INTO media_assets (
          id, owner_id, mime_type, byte_size, width, height, file_name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, user.id, detected.mimeType, buffer.length, detected.width, detected.height, fileName, now);

    return c.json(
      {
        mediaId: id,
        url: `/api/v1/media/${id}`,
        mimeType: detected.mimeType,
        byteSize: buffer.length,
        width: detected.width,
        height: detected.height,
      },
      201
    );
  });

  router.get('/:id', (c) => {
    const mediaId = c.req.param('id');
    const stored = readStoredMediaBuffer(db, cfg, mediaId);
    if (!stored) {
      return c.json({ error: 'Media asset not found.' }, 404);
    }

    return new Response(new Uint8Array(stored.buffer), {
      status: 200,
      headers: {
        'Content-Type': stored.mimeType,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'",
        'Cache-Control': 'public, max-age=86400',
      },
    });
  });

  return router;
}
