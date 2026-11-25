import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppDatabase } from '../src/db/database.js';
import { runDatabaseMigrations } from '../src/db/migrations.js';
import { grantCredits } from '../src/services/creditService.js';
import { generateGadgetPngIcon } from '../src/utils/pngIcon.js';

const SAMPLE_SPEC = {
  id: 'draft_p6',
  slug: 'invoice-auditor',
  title: 'Invoice Auditor',
  subtitle: 'Local line-item variance checker',
  iconName: 'Calculator',
  version: 1,
  nanoTasks: [
    {
      id: 'parse_inv',
      label: 'Parse Invoice',
      modality: 'text',
      instruction: 'Extract total.',
      fields: [{ name: 'total', type: 'number', description: 'Total', required: true }],
    },
  ],
  architectSummary: {
    deterministicJs: 'Variance math.',
    taughtToNano: 'Invoice total extraction.',
    reservedForMaster: 'Dispute memo.',
  },
  htmlCode: '<div class="os-card">Invoice Auditor</div>',
};

describe('Phase 6 — Auth, RBAC, Dual-Bucket Credits, Media, Store & Carbon AI Proxy', () => {
  let db: AppDatabase;
  let app: ReturnType<typeof createApp>['app'];
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    const instance = createApp(
      {
        appName: 'Phase6TestOS',
        sqliteDbPath: ':memory:',
        jwtSecret: 'test-hmac-secret-p6',
        judgeInviteCode: 'TEST-VIP-JUDGE-CODE',
        signupBonusCredits: 250,
        judgeBonusCredits: 10000,
        guestBonusCredits: 0,
        serverGeminiApiKey: 'test-only-gemini-placeholder',
        firebaseApiKey: '',
        firebaseProjectId: '',
        carbonApiBaseUrl: 'https://mock-carbon.local/v1',
        carbonApiKey: 'test-only-carbon-placeholder',
        carbonModelId: 'gemini-3.8-flash',
        carbonDisplayName: 'Carbon Ultra Architect',
      },
      undefined,
      { fetchImpl: fetchMock as unknown as typeof fetch }
    );
    app = instance.app;
    db = instance.db;
  });

  afterEach(() => {
    db.close();
  });

  it('registers accounts (250 bonus), upgrades guests preserving Gadgets, logs in by username or email, persists /me/settings, and logs out', async () => {
    // 1. Fresh registration grants 250 bonus credits
    const regRes = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'ada_lovelace',
        email: 'ada@analytical.org',
        password: 'SuperSafePassword99!',
        displayName: 'Ada Lovelace',
      }),
    });
    expect(regRes.status).toBe(201);
    const regJson = await regRes.json();
    expect(regJson.user.role).toBe('free_user');
    expect(regJson.user.username).toBe('ada_lovelace');
    expect(regJson.wallet.bonusCredits).toBe(250);
    expect(regJson.wallet.purchasedCredits).toBe(0);
    expect(regJson.permissions.can_publish_store).toBe(true);
    expect(regJson.permissions.can_use_carbon_models).toBe(false);

    // 2. Login via username AND via email
    const loginByUser = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'ada_lovelace', password: 'SuperSafePassword99!' }),
    });
    expect(loginByUser.status).toBe(200);

    const loginByEmail = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'ada@analytical.org', password: 'SuperSafePassword99!' }),
    });
    expect(loginByEmail.status).toBe(200);
    const { token: adaToken } = await loginByEmail.json();

    // 3. Persist /me/settings & reject deprecated gemini-2.5
    const badSettings = await app.request('/api/v1/me/settings', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adaToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ preferredArchitectModel: 'gemini-2.5-flash' }),
    });
    expect(badSettings.status).toBe(400);

    const saveSettings = await app.request('/api/v1/me/settings', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adaToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        theme: 'light',
        preferredArchitectModel: 'gemini-3.8-flash',
        displayName: 'Countess Ada',
        avatarColor: '#059669',
      }),
    });
    expect(saveSettings.status).toBe(200);

    const meRes = await app.request('/api/v1/me', {
      headers: { Authorization: `Bearer ${adaToken}` },
    });
    expect(meRes.status).toBe(200);
    const meJson = await meRes.json();
    expect(meJson.settings.theme).toBe('light');
    expect(meJson.settings.preferredArchitectModel).toBe('gemini-3.8-flash');
    expect(meJson.user.displayName).toBe('Countess Ada');
    expect(meJson.user.avatarColor).toBe('#059669');

    // 4. Guest session starts at 0 credits, creates a Gadget -> upgrades via register -> keeps Gadget + receives 250 signup bonus
    const guestSession = await (await app.request('/api/v1/auth/session', { method: 'POST' })).json();
    expect(guestSession.wallet.bonusCredits).toBe(0);

    const gRes = await app.request('/api/v1/gadgets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${guestSession.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ spec: SAMPLE_SPEC }),
    });
    expect(gRes.status).toBe(201);

    const upgradeRes = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${guestSession.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        username: 'upgraded_builder',
        email: 'builder@example.com',
        password: 'BuilderPassword88!',
      }),
    });
    expect(upgradeRes.status).toBe(201);
    const upgraded = await upgradeRes.json();
    expect(upgraded.user.id).toBe(guestSession.user.id);
    expect(upgraded.wallet.bonusCredits).toBe(250); // 0 guest starter + 250 signup bonus

    const ownedAfterUpgrade = await (
      await app.request('/api/v1/gadgets', {
        headers: { Authorization: `Bearer ${upgraded.token}` },
      })
    ).json();
    expect(ownedAfterUpgrade.gadgets).toHaveLength(1);

    // 5. Logout invalidates session token
    const logoutRes = await app.request('/api/v1/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adaToken}` },
    });
    expect(logoutRes.status).toBe(200);
    const meAfterLogout = await app.request('/api/v1/me', {
      headers: { Authorization: `Bearer ${adaToken}` },
    });
    expect(meAfterLogout.status).toBe(401);
  });

  it('provisions isolated VIP Judge workspaces (10,000 bonus + Carbon unlocked) and rejects invalid invite codes with 403', async () => {
    const badRes = await app.request('/api/v1/auth/judge-invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'WRONG-INVITE-CODE' }),
    });
    expect(badRes.status).toBe(403);

    const judge1Res = await app.request('/api/v1/auth/judge-invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'TEST-VIP-JUDGE-CODE' }),
    });
    expect(judge1Res.status).toBe(201);
    const judge1 = await judge1Res.json();

    const judge2Res = await app.request('/api/v1/auth/judge-invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'TEST-VIP-JUDGE-CODE' }),
    });
    expect(judge2Res.status).toBe(201);
    const judge2 = await judge2Res.json();

    expect(judge1.user.id).not.toBe(judge2.user.id);
    expect(judge1.user.role).toBe('judge');
    expect(judge1.user.displayName).toMatch(/^Judge VIP #/);
    expect(judge1.permissions.can_use_carbon_models).toBe(true);
    expect(judge1.wallet.bonusCredits).toBe(10000);
    expect(judge2.wallet.bonusCredits).toBe(10000);
  });

  it('drains bonus_credits first before purchased_credits via /ai/cloud, charges 0.00 for on_device Nano runs, and returns 402 when depleted', async () => {
    // Allow uncapped velocity in this specific unit test so we can test large 200+90 credit drains
    db.sqlite
      .prepare(`UPDATE roles SET hourly_credit_limit = -1, daily_credit_limit = -1 WHERE slug = 'free_user'`)
      .run();

    const reg = await (
      await app.request('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'econ_tester',
          email: 'econ@example.com',
          password: 'ValidPassword123!',
        }),
      })
    ).json();
    const headers = {
      Authorization: `Bearer ${reg.token}`,
      'Content-Type': 'application/json',
    };

    // Add 100 purchased credits -> 250 bonus + 100 purchased = 350 total
    const afterTopup = grantCredits(db.sqlite, reg.user.id, 100, 'purchased', 'Test purchased pack');
    expect(afterTopup.bonusCredits).toBe(250);
    expect(afterTopup.purchasedCredits).toBe(100);
    expect(afterTopup.totalBalance).toBe(350);

    // Spend 200 credits via server /ai/cloud gemini-3.8-flash (1.0/1k in -> 200k in = 200 credits)
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
          usageMetadata: { promptTokenCount: 200000, candidatesTokenCount: 0 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    const spend1 = await app.request('/api/v1/ai/cloud', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        taskType: 'master_task',
        modelId: 'gemini-3.8-flash',
        prompt: 'Analyze ledger batch 1',
      }),
    });
    expect(spend1.status).toBe(200);
    const spend1Json = await spend1.json();
    expect(spend1Json.usage.creditsCharged).toBe(200);
    expect(spend1Json.usage.walletAfter.bonusCredits).toBe(50);
    expect(spend1Json.usage.walletAfter.purchasedCredits).toBe(100); // Purchased untouched!

    // Spend 90 credits -> drains remaining 50 bonus + 40 from purchased (leaving 60 purchased)
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
          usageMetadata: { promptTokenCount: 90000, candidatesTokenCount: 0 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    const spend2 = await app.request('/api/v1/ai/cloud', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        taskType: 'master_task',
        modelId: 'gemini-3.8-flash',
        prompt: 'Analyze ledger batch 2',
      }),
    });
    expect(spend2.status).toBe(200);
    const spend2Json = await spend2.json();
    expect(spend2Json.usage.creditsCharged).toBe(90);
    expect(spend2Json.usage.walletAfter.bonusCredits).toBe(0);
    expect(spend2Json.usage.walletAfter.purchasedCredits).toBe(60);

    // Local Gemini Nano run charges 0.00 and records creditsSaved > 0
    const nanoRun = await app.request('/api/v1/credits/meter-client-usage', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        source: 'on_device',
        promptTokens: 800,
        completionTokens: 400,
      }),
    });
    expect(nanoRun.status).toBe(200);
    const nanoJson = await nanoRun.json();
    expect(nanoJson.charged).toBe(0);
    expect(nanoJson.creditsSaved).toBeGreaterThan(0);
    expect(nanoJson.wallet.purchasedCredits).toBe(60);

    // Ensure meter-client-usage does NOT double-count telemetry_events before /telemetry/record runs
    const healthBeforeTelemetry = await (await app.request('/api/v1/health')).json();
    expect(healthBeforeTelemetry.metrics.onDeviceRuns).toBe(0);
    const telRes = await app.request('/api/v1/telemetry/record', {
      method: 'POST',
      headers,
      body: JSON.stringify({ eventType: 'on_device_run', latencyMs: 2100 }),
    });
    expect(telRes.status).toBe(200);
    const telJson = await telRes.json();
    expect(telJson.metrics.onDeviceRuns).toBe(1);

    // Drain remaining 60 credits, then verify next request returns 402 Insufficient credits (< min_charge 4.0)
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
          usageMetadata: { promptTokenCount: 60000, candidatesTokenCount: 0 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    await app.request('/api/v1/ai/cloud', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        taskType: 'master_task',
        modelId: 'gemini-3.8-flash',
        prompt: 'Drain remaining 60 credits',
      }),
    });

    const depletedRes = await app.request('/api/v1/ai/cloud', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        taskType: 'master_task',
        modelId: 'gemini-3.8-flash',
        prompt: 'Attempt with 0 balance',
      }),
    });
    expect(depletedRes.status).toBe(402);
  });

  it('enforces cryptographic s_<random> unlisted share tokens, rotate/revoke, and strict 404 on private Gadgets', async () => {
    const owner = await (await app.request('/api/v1/auth/session', { method: 'POST' })).json();
    const stranger = await (await app.request('/api/v1/auth/session', { method: 'POST' })).json();

    const createdRes = await app.request('/api/v1/gadgets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${owner.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ spec: SAMPLE_SPEC }),
    });
    const { gadget } = await createdRes.json();
    expect(gadget.visibility).toBe('private');

    // Private Gadget MUST return 404 everywhere for non-owners
    expect((await app.request(`/api/v1/shared/${gadget.slug}`)).status).toBe(404);
    expect((await app.request(`/api/v1/shared/${gadget.id}`)).status).toBe(404);
    expect((await app.request(`/api/v1/store/${gadget.slug}`)).status).toBe(404);
    expect((await app.request(`/api/v1/pwa/${gadget.slug}/spec`)).status).toBe(404);
    expect(
      (
        await app.request(`/api/v1/pwa/${gadget.slug}/spec`, {
          headers: { Authorization: `Bearer ${stranger.token}` },
        })
      ).status
    ).toBe(404);

    // Owner CAN access their own private PWA spec
    expect(
      (
        await app.request(`/api/v1/pwa/${gadget.slug}/spec`, {
          headers: { Authorization: `Bearer ${owner.token}` },
        })
      ).status
    ).toBe(200);

    // Share -> issues 144-bit s_<random> token
    const shareRes = await app.request(`/api/v1/gadgets/${gadget.id}/share`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${owner.token}` },
    });
    expect(shareRes.status).toBe(200);
    const shared = await shareRes.json();
    expect(shared.shareSlug).toMatch(/^s_[A-Za-z0-9_-]{24,}$/);
    expect(shared.shareSlug.length).toBeGreaterThanOrEqual(26);

    // Guessing plain slug STILL 404s; exact cryptographic token succeeds
    expect((await app.request(`/api/v1/shared/${gadget.slug}`)).status).toBe(404);
    expect((await app.request(`/api/v1/pwa/${gadget.slug}/spec`)).status).toBe(404);
    expect((await app.request(`/api/v1/shared/${shared.shareSlug}`)).status).toBe(200);
    expect((await app.request(`/api/v1/pwa/${shared.shareSlug}/spec`)).status).toBe(200);

    // Rotate -> new cryptographic token works, previous token immediately 404s
    const rotateRes = await app.request(`/api/v1/gadgets/${gadget.id}/share/rotate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${owner.token}` },
    });
    expect(rotateRes.status).toBe(200);
    const rotated = await rotateRes.json();
    expect(rotated.shareSlug).not.toBe(shared.shareSlug);
    expect((await app.request(`/api/v1/shared/${shared.shareSlug}`)).status).toBe(404);
    expect((await app.request(`/api/v1/shared/${rotated.shareSlug}`)).status).toBe(200);

    // Revoke -> resets to private, rotated token immediately 404s
    const revokeRes = await app.request(`/api/v1/gadgets/${gadget.id}/share/revoke`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${owner.token}` },
    });
    expect(revokeRes.status).toBe(200);
    expect((await app.request(`/api/v1/shared/${rotated.shareSlug}`)).status).toBe(404);
  });

  it('validates PNG/JPEG/WebP magic bytes (rejecting fake HTML/SVG), serves custom PWA icons, and powers Store publish & install', async () => {
    const reg = await (
      await app.request('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'store_publisher',
          email: 'pub@example.com',
          password: 'PublisherPassword99!',
          displayName: 'Studio Creator',
        }),
      })
    ).json();
    const authHeaders = {
      Authorization: `Bearer ${reg.token}`,
      'Content-Type': 'application/json',
    };

    // 1. Reject fake SVG and HTML disguised as image/png
    const fakeSvgB64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>').toString(
      'base64'
    );
    const badSvgRes = await app.request('/api/v1/media', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ dataBase64: fakeSvgB64, mimeType: 'image/png' }),
    });
    expect(badSvgRes.status).toBe(400);

    const fakeHtmlB64 = Buffer.from('<!DOCTYPE html><script>x()</script>').toString('base64');
    const badHtmlRes = await app.request('/api/v1/media', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ dataBase64: fakeHtmlB64, mimeType: 'image/jpeg' }),
    });
    expect(badHtmlRes.status).toBe(400);

    // 2. Upload real raster PNG icon + valid WebP screenshot
    const customPng = generateGadgetPngIcon('custom-invoice-icon', 192);
    const pngUploadRes = await app.request('/api/v1/media', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        dataBase64: customPng.toString('base64'),
        mimeType: 'image/png',
        purpose: 'icon',
      }),
    });
    expect(pngUploadRes.status).toBe(201);
    const uploadedIcon = await pngUploadRes.json();

    const minimalWebp = Buffer.concat([
      Buffer.from('RIFF', 'ascii'),
      Buffer.from([0x10, 0x00, 0x00, 0x00]),
      Buffer.from('WEBP', 'ascii'),
      Buffer.from('VP8 ', 'ascii'),
      Buffer.from([0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
    ]);
    const webpRes = await app.request('/api/v1/media', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        dataBase64: minimalWebp.toString('base64'),
        mimeType: 'image/webp',
        purpose: 'screenshot',
      }),
    });
    expect(webpRes.status).toBe(201);
    const uploadedShot = await webpRes.json();

    const fetchMediaRes = await app.request(uploadedIcon.url);
    expect(fetchMediaRes.status).toBe(200);
    expect(fetchMediaRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(fetchMediaRes.headers.get('Content-Security-Policy')).toContain("default-src 'none'");

    // 3. Seeded Store catalog has 8 flagship Gadgets across all 5 categories with default 16:9 previews & zero fake installs
    const storeListRes = await app.request('/api/v1/store');
    expect(storeListRes.status).toBe(200);
    const storeList = await storeListRes.json();
    expect(storeList.listings.length).toBe(8);
    for (const item of storeList.listings) {
      expect(item.screenshotUrls.length).toBeGreaterThanOrEqual(2);
      expect(item.installsCount).toBe(0);
    }
    const storeSlugs = storeList.listings.map((item: { storeSlug: string }) => item.storeSlug);
    expect(storeSlugs).toContain('canvas-region-ocr-snipper');
    expect(storeSlugs).toContain('change-order-reply-desk');

    // Installing a seeded Store listing increments installsCount from 0 to 1
    const seededInstallRes = await app.request('/api/v1/store/canvas-region-ocr-snipper/install', {
      method: 'POST',
      headers: authHeaders,
    });
    expect(seededInstallRes.status).toBe(201);
    const seededInstalled = await seededInstallRes.json();
    expect(seededInstalled.installsCount).toBe(1);

    const preview1Res = await app.request('/api/v1/pwa/canvas-region-ocr-snipper/preview-1.png');
    expect(preview1Res.status).toBe(200);
    expect(preview1Res.headers.get('Content-Type')).toBe('image/png');
    const preview1Bytes = Buffer.from(await preview1Res.arrayBuffer());
    expect(Array.from(preview1Bytes.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(preview1Bytes.subarray(12, 16).toString('ascii')).toBe('IHDR');
    expect(preview1Bytes.readUInt32BE(16)).toBe(640);
    expect(preview1Bytes.readUInt32BE(20)).toBe(360);

    const preview2Res = await app.request('/api/v1/pwa/change-order-reply-desk/preview-2.png');
    expect(preview2Res.status).toBe(200);
    const preview2Bytes = Buffer.from(await preview2Res.arrayBuffer());
    expect(Array.from(preview2Bytes.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(preview2Bytes.equals(preview1Bytes)).toBe(false);

    const devToolsRes = await app.request('/api/v1/store?category=devtools&q=sanitizer');
    const devTools = await devToolsRes.json();
    expect(devTools.listings).toHaveLength(1);
    expect(devTools.listings[0].storeSlug).toBe('json-log-sanitizer');

    // 4. Guest cannot publish to Store (403); registered user CAN publish
    const guest = await (await app.request('/api/v1/auth/session', { method: 'POST' })).json();
    const guestGadget = await (
      await app.request('/api/v1/gadgets', {
        method: 'POST',
        headers: { Authorization: `Bearer ${guest.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ spec: SAMPLE_SPEC }),
      })
    ).json();
    const guestPub = await app.request(`/api/v1/gadgets/${guestGadget.gadget.id}/publish-store`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${guest.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: 'finance_freelance' }),
    });
    expect(guestPub.status).toBe(403);

    const pubGadget = await (
      await app.request('/api/v1/gadgets', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ spec: SAMPLE_SPEC }),
      })
    ).json();

    const publishRes = await app.request(`/api/v1/gadgets/${pubGadget.gadget.id}/publish-store`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        category: 'finance_freelance',
        storeDescription: 'Audits supplier invoices locally via Gemini Nano.',
        iconMediaId: uploadedIcon.mediaId,
        screenshotUrls: [uploadedShot.url],
      }),
    });
    expect(publishRes.status).toBe(200);
    const published = await publishRes.json();
    expect(published.storeSlug).toBe('invoice-auditor');

    // Custom PWA PNG icon is served directly from stored media asset!
    const pwaCustomIconRes = await app.request(`/api/v1/pwa/${published.storeSlug}/icon-192.png`);
    expect(pwaCustomIconRes.status).toBe(200);
    const servedBytes = Buffer.from(await pwaCustomIconRes.arrayBuffer());
    expect(servedBytes.equals(customPng)).toBe(true);

    // 5. Install from Store increments installsCount and clones private Gadget to caller's desktop
    const installRes = await app.request(`/api/v1/store/${published.storeSlug}/install`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${guest.token}` },
    });
    expect(installRes.status).toBe(201);
    const installed = await installRes.json();
    expect(installed.installsCount).toBe(1);
    expect(installed.gadget.visibility).toBe('private');
    expect(installed.gadget.forkedFromSlug).toBe('invoice-auditor');
  });

  it('enforces RBAC & credit deduction on POST /api/v1/ai/cloud and never leaks server keys in API responses', async () => {
    const freeUser = await (
      await app.request('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'cloud_free_user',
          email: 'free@example.com',
          password: 'FreeUserPassword123!',
        }),
      })
    ).json();

    const judgeUser = await (
      await app.request('/api/v1/auth/judge-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'TEST-VIP-JUDGE-CODE' }),
      })
    ).json();

    // 1. Ensure no endpoint leaks server keys or base URLs
    for (const path of ['/api/v1/health', '/api/v1/ai/models', '/api/v1/credits', '/api/v1/me']) {
      const res = await app.request(path, {
        headers: { Authorization: `Bearer ${judgeUser.token}` },
      });
      const rawBody = await res.text();
      expect(rawBody).not.toContain('test-only-gemini-placeholder');
      expect(rawBody).not.toContain('test-only-carbon-placeholder');
      expect(rawBody).not.toContain('mock-carbon.local');
    }

    // 2. free_user spoofing modelId: 'carbon-architect' has client modelId ignored -> runs role-assigned gemini-3.8-flash instead
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"title":"Standard Role Gadget"}' }] } }],
          usageMetadata: { promptTokenCount: 500, candidatesTokenCount: 250 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    const spoofedCarbon = await app.request('/api/v1/ai/cloud', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${freeUser.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        taskType: 'compile_gadget',
        modelId: 'carbon-architect',
        prompt: 'Build a Kanban board',
      }),
    });
    expect(spoofedCarbon.status).toBe(200);
    const spoofedJson = await spoofedCarbon.json();
    expect(spoofedJson.assignedModelId).toBe('gemini-3.8-flash');
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('gemini-3.8-flash');
    fetchMock.mockClear();

    // 3. Judge requesting carbon-architect succeeds (200) via OpenAI-compat Carbon endpoint & deducts bonus credits
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          model: 'gemini-3.8-flash',
          choices: [{ message: { content: '{"title":"VIP Carbon Gadget"}' } }],
          usage: { prompt_tokens: 2000, completion_tokens: 1000 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const judgeCarbonRes = await app.request('/api/v1/ai/cloud', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${judgeUser.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        taskType: 'compile_gadget',
        modelId: 'carbon-architect',
        systemInstruction: 'Return JSON.',
        prompt: 'Build VIP Carbon Gadget',
        responseJsonSchema: { type: 'OBJECT' },
      }),
    });
    expect(judgeCarbonRes.status).toBe(200);
    const carbonJson = await judgeCarbonRes.json();
    expect(carbonJson.text).toBe('{"title":"VIP Carbon Gadget"}');
    // 2k * 2.0 + 1k * 6.0 = 10.0 credits (>= min_charge 8.0)
    expect(carbonJson.usage.creditsCharged).toBe(10);
    expect(carbonJson.usage.walletAfter.bonusCredits).toBe(9990);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://mock-carbon.local/v1/chat/completions',
      expect.objectContaining({ method: 'POST' })
    );

    // 4. Unconfigured server keys cleanly return 503 SERVER_KEY_UNCONFIGURED
    const unconfigured = createApp({
      sqliteDbPath: ':memory:',
      serverGeminiApiKey: '',
      firebaseApiKey: '',
      firebaseProjectId: '',
      carbonApiKey: '',
    });
    const memberSession = await (
      await unconfigured.app.request('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: 'unconfigured_member',
          email: 'unconf@example.com',
          password: 'MemberPassword123!',
        }),
      })
    ).json();
    const fallback503 = await unconfigured.app.request('/api/v1/ai/cloud', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${memberSession.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        taskType: 'compile_gadget',
        modelId: 'gemini-3.8-flash',
        prompt: 'Build app',
      }),
    });
    expect(fallback503.status).toBe(503);
    const fbJson = await fallback503.json();
    expect(fbJson.code).toBe('SERVER_KEY_UNCONFIGURED');
    unconfigured.db.close();
  });

  it('migrates legacy Phase 1-5 SQLite schemas idempotently with zero data loss', () => {
    const rawSqlite = new DatabaseSync(':memory:');
    rawSqlite.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        role TEXT NOT NULL DEFAULT 'guest',
        email TEXT UNIQUE,
        password_hash TEXT,
        password_salt TEXT,
        display_name TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE gadgets (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        slug TEXT NOT NULL,
        share_slug TEXT UNIQUE,
        is_shared INTEGER NOT NULL DEFAULT 0,
        forked_from_slug TEXT,
        title TEXT NOT NULL,
        subtitle TEXT NOT NULL DEFAULT '',
        icon_name TEXT NOT NULL DEFAULT 'Box',
        version INTEGER NOT NULL DEFAULT 1,
        spec_json TEXT NOT NULL,
        window_state_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    rawSqlite
      .prepare(`INSERT INTO users (id, role, email, display_name, created_at) VALUES (?, 'member', ?, ?, ?)`)
      .run('usr_legacy', 'legacy@example.com', 'Legacy Builder', '2026-11-20T00:00:00Z');
    rawSqlite
      .prepare(
        `INSERT INTO gadgets (
          id, owner_id, slug, share_slug, is_shared, title, subtitle, icon_name, version, spec_json, window_state_json, created_at, updated_at
        ) VALUES (?, ?, 'old-app', 'old-app-abc123', 1, 'Old App', '', 'Box', 1, '{}', '{}', '2026-11-20T00:00:00Z', '2026-11-20T00:00:00Z')`
      )
      .run('gad_legacy', 'usr_legacy');

    // Run twice to prove strict idempotency
    runDatabaseMigrations(rawSqlite);
    runDatabaseMigrations(rawSqlite);

    const migratedGadget = rawSqlite
      .prepare(`SELECT visibility, unlisted_token, category FROM gadgets WHERE id = 'gad_legacy'`)
      .get() as { visibility: string; unlisted_token: string; category: string };

    expect(migratedGadget.visibility).toBe('unlisted');
    expect(migratedGadget.unlisted_token).toBe('old-app-abc123');
    expect(migratedGadget.category).toBe('productivity');
    rawSqlite.close();
  });
});
