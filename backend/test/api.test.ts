import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseBackendEnv } from '../src/config/env.js';
import type { AppDatabase } from '../src/db/database.js';

describe('Backend Config & Deprecation Guardrails', () => {
  it('loads custom branding and active model IDs from env', () => {
    const parsed = parseBackendEnv({
      APP_NAME: 'CustomStudioOS',
      PORT: '9090',
      ARCHITECT_MODEL: 'gemini-3.8-flash',
      FALLBACK_MODEL: 'gemini-3.5-flash-lite',
      DAILY_COMPILE_QUOTA_GUEST: '15',
    });

    expect(parsed.appName).toBe('CustomStudioOS');
    expect(parsed.port).toBe(9090);
    expect(parsed.architectModel).toBe('gemini-3.8-flash');
    expect(parsed.fallbackModel).toBe('gemini-3.5-flash-lite');
    expect(parsed.dailyCompileQuotaGuest).toBe(15);
  });

  it('throws a hard runtime error if deprecated gemini-2.5 is configured', () => {
    expect(() =>
      parseBackendEnv({
        ARCHITECT_MODEL: 'gemini-2.5-pro',
      })
    ).toThrow(/Deprecated model rejected/i);

    expect(() =>
      parseBackendEnv({
        VITE_FALLBACK_MODEL: 'gemini-2.5-flash',
      })
    ).toThrow(/Deprecated model rejected/i);
  });
});

describe('Backend /api/v1 Endpoints', () => {
  let db: AppDatabase;
  let app: ReturnType<typeof createApp>['app'];

  beforeEach(() => {
    const instance = createApp({
      appName: 'TestGadgetOS',
      architectModel: 'gemini-3.8-flash',
      sqliteDbPath: ':memory:',
      jwtSecret: 'unit-test-secret',
      judgeInviteCode: 'UNIT-TEST-JUDGE-CODE',
      dailyCompileQuotaGuest: 2,
    });
    app = instance.app;
    db = instance.db;
  });

  afterEach(() => {
    db.close();
  });

  it('GET /api/v1/health returns appName from env and aggregate metrics', async () => {
    const res = await app.request('/api/v1/health');
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe('ok');
    expect(json.appName).toBe('TestGadgetOS');
    expect(json.models.architectModel).toBe('gemini-3.8-flash');
    expect(json.metrics).toEqual({
      cloudCompiles: 0,
      onDeviceRuns: 0,
      cloudFallbacks: 0,
      masterEscalations: 0,
      estimatedUsdSaved: 0,
      sharedGadgets: 0,
    });
  });

  it('creates, restores, claims, and signs into guest/judge sessions', async () => {
    const createRes = await app.request('/api/v1/auth/session', { method: 'POST' });
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.restored).toBe(false);
    expect(created.token).toMatch(/^gos_/);
    expect(created.user.role).toBe('guest');
    expect(created.quota.dailyCompileLimit).toBe(0);
    expect(created.quota.canCompile).toBe(false);

    const restoreRes = await app.request('/api/v1/auth/session', {
      method: 'POST',
      headers: { Authorization: `Bearer ${created.token}` },
    });
    expect(restoreRes.status).toBe(200);
    const restored = await restoreRes.json();
    expect(restored.restored).toBe(true);
    expect(restored.user.id).toBe(created.user.id);

    const claimRes = await app.request('/api/v1/auth/claim', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${created.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: 'architect@example.com',
        password: 'StrongPassword123!',
        displayName: 'Lead Architect',
      }),
    });
    expect(claimRes.status).toBe(200);
    const claimed = await claimRes.json();
    expect(claimed.claimed).toBe(true);
    expect(claimed.user.role).toBe('member');
    expect(claimed.user.email).toBe('architect@example.com');

    const badLogin = await app.request('/api/v1/auth/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'architect@example.com',
        password: 'WrongPassword999',
      }),
    });
    expect(badLogin.status).toBe(401);

    const goodLogin = await app.request('/api/v1/auth/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'architect@example.com',
        password: 'StrongPassword123!',
      }),
    });
    expect(goodLogin.status).toBe(200);
    const relogged = await goodLogin.json();
    expect(relogged.user.id).toBe(created.user.id);

    const judgeRes = await app.request('/api/v1/auth/judge-invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'UNIT-TEST-JUDGE-CODE' }),
    });
    expect(judgeRes.status).toBe(201);
    const judge = await judgeRes.json();
    expect(judge.user.role).toBe('judge');
    expect(judge.quota.dailyCompileLimit).toBe(100);
  });

  it('supports Gadget CRUD, version history increments, desktop layout persistence, sharing, and forking', async () => {
    const sessionRes = await app.request('/api/v1/auth/session', { method: 'POST' });
    const { token } = await sessionRes.json();
    const authHeaders = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    const createGadgetRes = await app.request('/api/v1/gadgets', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        userPrompt: 'Build a local receipt splitter with tip math',
        spec: {
          id: 'draft',
          slug: 'receipt-splitter',
          title: 'Receipt Splitter',
          subtitle: 'Local JPEG extraction with JS tip math',
          iconName: 'Receipt',
          version: 1,
          nanoTasks: [
            {
              id: 'extract_items',
              label: 'Extract Receipt Items',
              modality: 'image_and_text',
              instruction: 'Extract line items and tax total.',
              fields: [{ name: 'subtotal', type: 'number', description: 'Subtotal', required: true }],
            },
          ],
          architectSummary: {
            deterministicJs: 'Per-person tip and split arithmetic.',
            taughtToNano: 'Single-turn receipt item extraction.',
            reservedForMaster: 'Foreign currency dispute audit.',
          },
          htmlCode: '<div class="os-card">Receipt App v1</div>',
        },
      }),
    });

    expect(createGadgetRes.status).toBe(201);
    const { gadget: v1Gadget } = await createGadgetRes.json();
    expect(v1Gadget.version).toBe(1);
    expect(v1Gadget.title).toBe('Receipt Splitter');

    // Update window layout only -> should NOT increment spec version
    const moveRes = await app.request(`/api/v1/gadgets/${v1Gadget.id}`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        windowState: { x: 240, y: 180, width: 760, height: 560 },
      }),
    });
    expect(moveRes.status).toBe(200);
    const { gadget: movedGadget } = await moveRes.json();
    expect(movedGadget.version).toBe(1);
    expect(movedGadget.windowState.x).toBe(240);

    // Update spec -> SHOULD increment version to v2 and store history + conversational userPrompt
    const refineRes = await app.request(`/api/v1/gadgets/${v1Gadget.id}`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        userPrompt: 'Upgrade to Pro layout with EUR support',
        spec: {
          title: 'Receipt Splitter Pro',
          htmlCode: '<div class="os-card">Receipt App v2</div>',
        },
      }),
    });
    expect(refineRes.status).toBe(200);
    const { gadget: v2Gadget } = await refineRes.json();
    expect(v2Gadget.version).toBe(2);

    const detailRes = await app.request(`/api/v1/gadgets/${v1Gadget.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(detailRes.status).toBe(200);
    const detail = await detailRes.json();
    expect(detail.versions).toHaveLength(2);
    expect(detail.versions[0].version).toBe(2);
    expect(detail.versions[0].userPrompt).toBe('Upgrade to Pro layout with EUR support');
    expect(detail.versions[1].version).toBe(1);
    expect(detail.versions[1].userPrompt).toBe('Build a local receipt splitter with tip math');

    // Batch desktop layout update
    const layoutRes = await app.request('/api/v1/desktop/layout', {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        windows: {
          [v1Gadget.id]: { x: 320, y: 200, isMaximized: true },
        },
      }),
    });
    expect(layoutRes.status).toBe(200);
    const layoutJson = await layoutRes.json();
    expect(layoutJson.updatedCount).toBe(1);

    // Publish share link (/g/:slug)
    const shareRes = await app.request(`/api/v1/gadgets/${v1Gadget.id}/share`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(shareRes.status).toBe(200);
    const shared = await shareRes.json();
    expect(shared.shareSlug).toMatch(/^s_[A-Za-z0-9_-]{24,}$/);
    expect(shared.sharePath).toBe(`/g/${shared.shareSlug}`);

    // Public read without auth
    const publicRes = await app.request(`/api/v1/shared/${shared.shareSlug}`);
    expect(publicRes.status).toBe(200);
    const publicJson = await publicRes.json();
    expect(publicJson.gadget.title).toBe('Receipt Splitter Pro');

    // Fork by a brand-new anonymous visitor (auto-provisions guest session!)
    const forkRes = await app.request(`/api/v1/shared/${shared.shareSlug}/fork`, {
      method: 'POST',
    });
    expect(forkRes.status).toBe(201);
    const forked = await forkRes.json();
    expect(forked.token).toMatch(/^gos_/);
    expect(forked.gadget.id).not.toBe(v1Gadget.id);
    expect(forked.gadget.forkedFromSlug).toBe(shared.shareSlug);
    expect(forked.gadget.version).toBe(1);

    // Delete original gadget
    const delRes = await app.request(`/api/v1/gadgets/${v1Gadget.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(delRes.status).toBe(200);
  });

  it('tracks telemetry ledger and enforces daily role compile quota from DB roles', async () => {
    db.sqlite
      .prepare(`UPDATE roles SET max_daily_compiles = 2 WHERE slug IN ('free_user', 'member')`)
      .run();

    const regRes = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'quota_member',
        email: 'quota@example.com',
        password: 'QuotaPassword123!',
      }),
    });
    const { token } = await regRes.json();
    const authHeaders = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    // Record 5 free local runs and 1 cloud compile
    const rec1 = await app.request('/api/v1/telemetry/record', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        cloudCompiles: 1,
        onDeviceRuns: 5,
      }),
    });
    expect(rec1.status).toBe(200);
    const rec1Json = await rec1.json();
    expect(rec1Json.metrics.cloudCompiles).toBe(1);
    expect(rec1Json.metrics.onDeviceRuns).toBe(5);
    expect(rec1Json.metrics.estimatedUsdSaved).toBeGreaterThan(0);
    expect(rec1Json.quota.compilesRemaining).toBe(1);

    // Second compile reaches dailyCompileQuotaGuest = 2
    const rec2 = await app.request('/api/v1/telemetry/record', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ eventType: 'cloud_compile' }),
    });
    expect(rec2.status).toBe(200);
    const rec2Json = await rec2.json();
    expect(rec2Json.quota.compilesRemaining).toBe(0);
    expect(rec2Json.quota.canCompile).toBe(false);

    // Third compile is rejected with 429
    const rec3 = await app.request('/api/v1/telemetry/record', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ eventType: 'cloud_compile' }),
    });
    expect(rec3.status).toBe(429);

    // Free on-device runs STILL succeed even after cloud compile quota is exhausted!
    const localRunRes = await app.request('/api/v1/telemetry/record', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ eventType: 'on_device_run', latencyMs: 140 }),
    });
    expect(localRunRes.status).toBe(200);
  });

  it('supports non-destructive v1 <-> v2 version time-travel, owned Gadget 1-click Fork, and dynamic PWA manifest/PNG icons', async () => {
    const sessionRes = await app.request('/api/v1/auth/session', { method: 'POST' });
    const { token } = await sessionRes.json();
    const authHeaders = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    const createRes = await app.request('/api/v1/gadgets', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        spec: {
          id: 'draft_t08',
          slug: 'quote-builder',
          title: 'Quote Builder',
          subtitle: 'Client quote estimator',
          iconName: 'Calculator',
          version: 1,
          nanoTasks: [],
          declaredTools: [
            {
              name: 'quotes.computeTotal',
              description: 'Compute quote total',
              actionName: 'computeTotal',
              inputSchema: {},
            },
          ],
          architectSummary: {
            deterministicJs: 'Line item math.',
            taughtToNano: 'Scope extraction.',
            reservedForMaster: 'Terms review.',
          },
          htmlCode: '<div class="os-card">Quote Builder v1</div>',
        },
        windowState: { x: 120, y: 90, width: 700, height: 520 },
      }),
    });
    expect(createRes.status).toBe(201);
    const { gadget: created } = await createRes.json();
    expect(created.version).toBe(1);

    // Refine to v2
    const updateRes = await app.request(`/api/v1/gadgets/${created.id}`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        spec: {
          title: 'Quote Builder',
          htmlCode: '<div class="os-card">Quote Builder v2</div>',
        },
      }),
    });
    expect(updateRes.status).toBe(200);
    const { gadget: v2 } = await updateRes.json();
    expect(v2.version).toBe(2);
    expect(v2.spec.htmlCode).toContain('Quote Builder v2');

    // Roll back to v1 WITHOUT deleting v2
    const rollbackRes = await app.request(`/api/v1/gadgets/${created.id}/versions/1/activate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(rollbackRes.status).toBe(200);
    const rollbackData = await rollbackRes.json();
    expect(rollbackData.gadget.version).toBe(1);
    expect(rollbackData.gadget.spec.htmlCode).toContain('Quote Builder v1');
    expect(rollbackData.versions.map((v: { version: number }) => v.version)).toEqual([2, 1]);

    // Jump forward again to v2
    const forwardRes = await app.request(`/api/v1/gadgets/${created.id}/versions/2/activate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(forwardRes.status).toBe(200);
    const forwardData = await forwardRes.json();
    expect(forwardData.gadget.version).toBe(2);
    expect(forwardData.gadget.spec.htmlCode).toContain('Quote Builder v2');
    expect(forwardData.versions).toHaveLength(2);

    // 1-Click Independent Fork of owned Gadget
    const forkOwnedRes = await app.request(`/api/v1/gadgets/${created.id}/fork`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(forkOwnedRes.status).toBe(201);
    const { gadget: forkedOwned } = await forkOwnedRes.json();
    expect(forkedOwned.id).not.toBe(created.id);
    expect(forkedOwned.slug).toMatch(/^quote-builder-fork-/);
    expect(forkedOwned.title).toBe('Quote Builder (Fork)');
    expect(forkedOwned.forkedFromSlug).toBe(created.slug);
    expect(forkedOwned.version).toBe(1);
    expect(forkedOwned.windowState.x).toBe(120 + 36);
    expect(forkedOwned.windowState.y).toBe(90 + 36);
    expect(forkedOwned.windowState.isOpen).toBe(true);
    expect(forkedOwned.spec.declaredTools[0].name).not.toBe('quotes.computeTotal');
    expect(forkedOwned.spec.declaredTools[0].name).toContain('.computeTotal');

    // Dynamic PWA Manifest for saved SQLite Gadget + fallback built-in slug
    const manifestRes = await app.request(`/api/v1/pwa/${created.slug}/manifest.webmanifest`);
    expect(manifestRes.status).toBe(200);
    expect(manifestRes.headers.get('Content-Type')).toContain('application/manifest+json');
    const manifest = await manifestRes.json();
    expect(manifest.name).toBe('Quote Builder');
    expect(manifest.start_url).toBe(`/app/${created.slug}`);
    expect(manifest.scope).toBe(`/app/${created.slug}`);
    expect(manifest.display).toBe('standalone');
    expect(manifest.display_override).toEqual(['window-controls-overlay', 'standalone']);
    expect(manifest.icons).toHaveLength(4);
    expect(manifest.icons.map((i: { purpose: string }) => i.purpose)).toEqual([
      'any',
      'maskable',
      'any',
      'maskable',
    ]);

    const fallbackManifestRes = await app.request('/api/v1/pwa/receipt-splitter/manifest.webmanifest');
    expect(fallbackManifestRes.status).toBe(200);
    const fallbackManifest = await fallbackManifestRes.json();
    expect(fallbackManifest.name).toBe('Receipt Splitter');
    expect(fallbackManifest.start_url).toBe('/app/receipt-splitter');

    // Dynamic PWA Spec resolution for owner session
    const pwaSpecRes = await app.request(`/api/v1/pwa/${created.slug}/spec`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(pwaSpecRes.status).toBe(200);
    const pwaSpecJson = await pwaSpecRes.json();
    expect(pwaSpecJson.gadget.id).toBe(created.id);

    // Dynamic Raster PNG Icon verification (valid 8-byte PNG signature + IHDR dimensions)
    const icon192Res = await app.request(`/api/v1/pwa/${created.slug}/icon-192.png`);
    expect(icon192Res.status).toBe(200);
    expect(icon192Res.headers.get('Content-Type')).toBe('image/png');
    expect(icon192Res.headers.get('Cache-Control')).toContain('max-age=3600');
    const iconBytes = Buffer.from(await icon192Res.arrayBuffer());
    expect(Array.from(iconBytes.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(iconBytes.subarray(12, 16).toString('ascii')).toBe('IHDR');
    expect(iconBytes.readUInt32BE(16)).toBe(192);
    expect(iconBytes.readUInt32BE(20)).toBe(192);
  });
});
