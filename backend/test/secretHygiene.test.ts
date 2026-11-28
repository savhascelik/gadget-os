import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

function walkFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === 'build' ||
      entry.name === 'data' ||
      entry.name === '.git' ||
      entry.name === '.vite'
    ) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, acc);
    } else if (entry.isFile()) {
      acc.push(full);
    }
  }
  return acc;
}

describe('Repository Secret-Leakage, Brand Isolation & Zero God-Files Guardrails (T-12 & T-21)', () => {
  it('contains zero leaked API keys, OpenAI sk- tokens, commercial brand names, or App Check debug UUIDs across tracked files', () => {
    const trackedSet = new Set<string>([
      ...walkFiles(path.join(REPO_ROOT, 'backend', 'src')),
      ...walkFiles(path.join(REPO_ROOT, 'backend', 'test')),
      ...walkFiles(path.join(REPO_ROOT, 'frontend', 'src')),
    ]);

    const explicitRelFiles = [
      '.env.example',
      'docker-compose.yml',
      'frontend/Dockerfile',
      'backend/Dockerfile',
      'docs/DESIGN_AND_ARCHITECTURE.md',
      'TASKS.md',
      'README.md',
      'firebase.json',
      '.firebaserc',
      '.github/workflows/firebase-hosting.yml',
    ];

    for (const relPath of explicitRelFiles) {
      const fullPath = path.join(REPO_ROOT, relPath);
      if (fs.existsSync(fullPath)) {
        trackedSet.add(fullPath);
      }
    }

    const trackedFiles = Array.from(trackedSet);
    const googleKeyPattern = new RegExp('AIza' + 'Sy[A-Za-z0-9_-]{20,}');
    const skKeyPattern = new RegExp('\\bsk-' + '[A-Za-z0-9_-]{20,}');
    const bannedBrandPattern = new RegExp('flow' + 'nie|brow' + 'nie', 'i');
    const uuidFinder = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
    // Irreversible SHA-256 digest of developer's local App Check debug token (never store raw token in repo!)
    const bannedTokenSha256 = '9573b8901974e11cff3a0f8bfd197b04c4c78ba6a4ef7ab3d2809fb4140fd21f';

    expect(trackedFiles.length).toBeGreaterThan(25);

    for (const filePath of trackedFiles) {
      const rel = path.relative(REPO_ROOT, filePath);
      const content = fs.readFileSync(filePath, 'utf8');

      expect(googleKeyPattern.test(content), `Leaked Google API key in ${rel}`).toBe(false);
      expect(skKeyPattern.test(content), `Leaked sk- secret key in ${rel}`).toBe(false);
      expect(bannedBrandPattern.test(content), `Leaked commercial brand name in ${rel}`).toBe(
        false
      );
      const uuids = content.match(uuidFinder) ?? [];
      for (const u of uuids) {
        const digest = crypto.createHash('sha256').update(u.toUpperCase()).digest('hex');
        expect(digest, `Leaked App Check debug UUID in ${rel}`).not.toBe(bannedTokenSha256);
      }
    }
  });

  it('keeps all secret placeholders empty or safe in .env.example and defaults to gadget-os.web.app', () => {
    const envExamplePath = path.join(REPO_ROOT, '.env.example');
    const raw = fs.readFileSync(envExamplePath, 'utf8');
    const kv = new Map<string, string>();

    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.indexOf('=');
      if (idx === -1) continue;
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed
        .slice(idx + 1)
        .trim()
        .replace(/^"(.*)"$/, '$1')
        .replace(/^'(.*)'$/, '$1');
      kv.set(key, val);
    }

    const mustBeEmptyKeys = [
      'VITE_FIREBASE_API_KEY',
      'VITE_FIREBASE_PROJECT_ID',
      'VITE_FIREBASE_APP_ID',
      'VITE_RECAPTCHA_SITE_KEY',
      'VITE_APPCHECK_DEBUG_TOKEN',
      'FIREBASE_API_KEY',
      'FIREBASE_PROJECT_ID',
      'FIREBASE_APP_ID',
      'FIREBASE_APPCHECK_DEBUG_TOKEN',
      'ADMIN_USERNAME',
      'ADMIN_EMAIL',
      'ADMIN_PASSWORD',
      'SERVER_GEMINI_API_KEY',
      'CARBON_API_KEY',
    ];

    for (const k of mustBeEmptyKeys) {
      expect(kv.get(k) ?? '', `${k} must be empty in .env.example`).toBe('');
    }

    expect(kv.get('VITE_APP_DOMAIN')).toBe('gadget-os.web.app');
    expect(kv.get('JUDGE_INVITE_CODE')).toBe('change-me-judge-invite-code');
    expect(kv.get('JWT_SECRET')).toContain('change-me');

    const wfPath = path.join(REPO_ROOT, '.github', 'workflows', 'firebase-hosting.yml');
    if (fs.existsSync(wfPath)) {
      const wfRaw = fs.readFileSync(wfPath, 'utf8');
      expect(wfRaw).not.toContain('VITE_FIREBASE_API_KEY');
      expect(wfRaw).not.toContain('VITE_FIREBASE_APP_ID');
    }
  });

  it('enforces <= 300 lines per .ts module inside backend/src (Zero God-Files)', () => {
    const backendSrcFiles = walkFiles(path.join(REPO_ROOT, 'backend', 'src')).filter((f) =>
      f.endsWith('.ts')
    );
    expect(backendSrcFiles.length).toBeGreaterThanOrEqual(15);

    for (const filePath of backendSrcFiles) {
      const rel = path.relative(REPO_ROOT, filePath);
      const lineCount = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).length;
      expect(lineCount, `${rel} has ${lineCount} lines (limit is 300)`).toBeLessThanOrEqual(300);
    }
  });
});
