import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppDatabase } from '../src/db/database.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

function walkSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '__tests__' || entry.name === 'node_modules' || entry.name === 'dist') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSourceFiles(full, acc);
    else if (entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx'))) {
      acc.push(full);
    }
  }
  return acc;
}

describe('Phase 13 — Permission-Driven RBAC, Idempotent Invite Sessions, Nginx /admin Proxy & Cross-Origin PWA Manifest', () => {
  let db: AppDatabase;
  let app: ReturnType<typeof createApp>['app'];

  beforeEach(() => {
    const instance = createApp({
      appName: 'GadgetOSPhase13Test',
      appDomain: 'gadget-os.web.app',
      corsOrigin: 'https://gadget-os.web.app,http://localhost:5173',
      sqliteDbPath: ':memory:',
      jwtSecret: 'phase13-rbac-hmac-secret',
      judgeInviteCode: 'PHASE13-JUDGE-SECRET',
      signupBonusCredits: 50,
      judgeBonusCredits: 1000,
      guestBonusCredits: 0,
      adminUsername: 'root_admin',
      adminEmail: 'admin@gadgetos.local',
      adminPassword: 'AdminStrongPassword99!',
    });
    app = instance.app;
    db = instance.db;
  });

  afterEach(() => {
    db.close();
  });

  it('enforces 100% permission-driven RBAC: custom roles with can_access_admin can manage /admin without role === "admin"', async () => {
    const rootAuth = await (
      await app.request('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.1.1' },
        body: JSON.stringify({
          identifier: 'admin@gadgetos.local',
          password: 'AdminStrongPassword99!',
        }),
      })
    ).json();

    // 1. Create a brand-new custom role "ops_lead" with can_access_admin = true
    const createRoleRes = await app.request('/api/v1/admin/roles', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${rootAuth.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        slug: 'ops_lead',
        displayName: 'Operations Lead',
        initial_bonus_credits: 250,
        hourly_credit_limit: 500,
        daily_credit_limit: 2000,
        max_gadgets: 120,
        max_daily_compiles: 80,
        can_compile: true,
        can_publish_store: true,
        can_use_carbon_models: true,
        can_access_admin: true,
      }),
    });
    expect(createRoleRes.status).toBe(201);
    const createdRole = await createRoleRes.json();
    expect(createdRole.role.slug).toBe('ops_lead');
    expect(createdRole.role.can_access_admin).toBe(true);

    // 2. Register an ordinary user, then assign them to custom role "ops_lead"
    const opsUser = await (
      await app.request('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.11' },
        body: JSON.stringify({
          username: 'ops_commander',
          email: 'ops@example.com',
          password: 'OpsStrongPassword99!',
        }),
      })
    ).json();

    const assignRes = await app.request(`/api/v1/admin/users/${opsUser.user.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${rootAuth.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'ops_lead' }),
    });
    expect(assignRes.status).toBe(200);
    expect((await assignRes.json()).role).toBe('ops_lead');

    // 3. Verify "ops_lead" (NOT "admin"!) can sign into /admin/auth/login and read /api/v1/admin/overview
    const opsAdminLogin = await app.request('/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.11' },
      body: JSON.stringify({
        identifier: 'ops@example.com',
        password: 'OpsStrongPassword99!',
      }),
    });
    expect(opsAdminLogin.status).toBe(200);
    const opsCookie = (opsAdminLogin.headers.get('Set-Cookie') ?? '').split(';')[0];

    const opsConsoleRes = await app.request('/admin', { headers: { Cookie: opsCookie } });
    expect(opsConsoleRes.status).toBe(200);

    const opsOverviewRes = await app.request('/api/v1/admin/overview', {
      headers: { Authorization: `Bearer ${opsUser.token}` },
    });
    expect(opsOverviewRes.status).toBe(200);

    // 4. Revoke can_access_admin on "ops_lead" -> immediate 403 on both API and /admin web!
    const revokeRes = await app.request('/api/v1/admin/roles/ops_lead', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${rootAuth.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ can_access_admin: false }),
    });
    expect(revokeRes.status).toBe(200);

    const opsBlockedApi = await app.request('/api/v1/admin/overview', {
      headers: { Authorization: `Bearer ${opsUser.token}` },
    });
    expect(opsBlockedApi.status).toBe(403);

    const opsBlockedWeb = await app.request('/admin', { headers: { Cookie: opsCookie } });
    expect(opsBlockedWeb.status).toBe(302);
    expect(opsBlockedWeb.headers.get('Location')).toBe('/admin/login');
  });

  it('keeps /api/v1/auth/judge-invite idempotent on repeat opens: preserves user ID, Gadgets, and wallet without duplicate credit minting', async () => {
    // 1. First redemption upgrades guest session to Judge VIP (+1,000 cr)
    const guestSession = await (
      await app.request('/api/v1/auth/session', {
        method: 'POST',
        headers: { 'X-Forwarded-For': '198.51.100.71' },
      })
    ).json();

    const firstRedeem = await app.request('/api/v1/auth/judge-invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.71' },
      body: JSON.stringify({
        code: 'PHASE13-JUDGE-SECRET',
        existingToken: guestSession.token,
      }),
    });
    expect(firstRedeem.status).toBe(200);
    const judge1 = await firstRedeem.json();
    expect(judge1.upgraded).toBe(true);
    expect(judge1.user.id).toBe(guestSession.user.id);
    expect(judge1.wallet.bonusCredits).toBe(1000);

    // 2. Judge creates a custom Gadget in their workspace
    const createGadgetRes = await app.request('/api/v1/gadgets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${judge1.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        spec: {
          id: 'gad_judge_keep',
          slug: 'judge-bookmark-test',
          title: 'Judge Persistent App',
          subtitle: 'Must survive bookmark reload',
          iconName: 'Sparkles',
          version: 1,
          nanoTasks: [],
          architectSummary: {
            deterministicJs: 'Math',
            taughtToNano: 'Summarize',
            reservedForMaster: 'None',
          },
          htmlCode: '<div>Persistent Judge App</div>',
        },
      }),
    });
    expect(createGadgetRes.status).toBe(201);

    // 3. Judge re-opens bookmarked /?judge=PHASE13-JUDGE-SECRET link with existingToken!
    const secondRedeem = await app.request('/api/v1/auth/judge-invite', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${judge1.token}`,
        'Content-Type': 'application/json',
        'X-Forwarded-For': '198.51.100.71',
      },
      body: JSON.stringify({
        code: 'PHASE13-JUDGE-SECRET',
        existingToken: judge1.token,
      }),
    });
    expect(secondRedeem.status).toBe(200);
    const judge2 = await secondRedeem.json();

    expect(judge2.alreadyActive).toBe(true);
    expect(judge2.upgraded).toBe(false);
    expect(judge2.user.id).toBe(judge1.user.id);
    expect(judge2.token).toBe(judge1.token);
    expect(judge2.wallet.bonusCredits).toBe(1000); // NOT 2000!

    // Verify Judge's compiled Gadget is still intact!
    const gadgetsRes = await (
      await app.request('/api/v1/gadgets', {
        headers: { Authorization: `Bearer ${judge2.token}` },
      })
    ).json();
    expect(gadgetsRes.gadgets.some((g: { slug: string }) => g.slug === 'judge-bookmark-test')).toBe(
      true
    );
  });

  it('proxies /admin in nginx.conf before SPA fallback and resolves cross-origin PWA manifest start_url safely', async () => {
    const nginxConf = fs.readFileSync(path.join(REPO_ROOT, 'frontend', 'nginx.conf'), 'utf8');
    const adminIdx = nginxConf.indexOf('location /admin/');
    const spaRootIdx = nginxConf.indexOf('location / {');
    expect(adminIdx).toBeGreaterThan(-1);
    expect(spaRootIdx).toBeGreaterThan(adminIdx);
    expect(nginxConf).toContain('proxy_pass http://backend:8787/admin');

    // Same-origin manifest (no ?origin=) keeps relative /app/:slug
    const sameOriginRes = await app.request('/api/v1/pwa/receipt-splitter/manifest.webmanifest');
    expect(sameOriginRes.status).toBe(200);
    const sameOriginManifest = await sameOriginRes.json();
    expect(sameOriginManifest.start_url).toBe('/app/receipt-splitter');

    // Cross-origin validated ?origin=https://gadget-os.web.app resolves start_url & scope to frontend domain
    const crossOriginRes = await app.request(
      'https://api.example.org/api/v1/pwa/receipt-splitter/manifest.webmanifest?origin=https%3A%2F%2Fgadget-os.web.app'
    );
    expect(crossOriginRes.status).toBe(200);
    const crossManifest = await crossOriginRes.json();
    expect(crossManifest.start_url).toBe('https://gadget-os.web.app/app/receipt-splitter');
    expect(crossManifest.scope).toBe('https://gadget-os.web.app/app/receipt-splitter');
    expect(crossManifest.icons[0].src).toBe(
      'https://api.example.org/api/v1/pwa/receipt-splitter/icon-192.png'
    );

    // Reverse-proxy internal container URL (http://backend:8787) + X-Forwarded-Proto/Host resolves external HTTPS origin
    const proxiedRes = await app.request(
      'http://backend:8787/api/v1/pwa/receipt-splitter/manifest.webmanifest?origin=https%3A%2F%2Fgadget-os.web.app',
      {
        headers: {
          Host: 'backend:8787',
          'X-Forwarded-Proto': 'https',
          'X-Forwarded-Host': 'api.gadget-os.org',
        },
      }
    );
    expect(proxiedRes.status).toBe(200);
    const proxiedManifest = await proxiedRes.json();
    expect(proxiedManifest.icons[0].src).toBe(
      'https://api.gadget-os.org/api/v1/pwa/receipt-splitter/icon-192.png'
    );
    expect(proxiedManifest.icons[0].src).not.toContain('backend:8787');

    // Verify frontend <link rel="manifest"> uses crossorigin="anonymous" (never "use-credentials")
    const pwaHookSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'frontend', 'src', 'pwa', 'usePwaInstallPrompt.ts'),
      'utf8'
    );
    expect(pwaHookSrc).toContain("isCrossOrigin ? 'anonymous' : undefined");
    expect(pwaHookSrc).not.toContain('use-credentials');

    // Untrusted ?origin=https://evil.attacker.tld is ignored and falls back to relative path
    const untrustedRes = await app.request(
      'https://api.example.org/api/v1/pwa/receipt-splitter/manifest.webmanifest?origin=https%3A%2F%2Fevil.attacker.tld'
    );
    const untrustedManifest = await untrustedRes.json();
    expect(untrustedManifest.start_url).toBe('/app/receipt-splitter');
  });

  it('eliminates hardcoded role === "admin" / "judge" / "guest" authorization checks across backend/src and frontend/src', () => {
    const allFiles = [
      ...walkSourceFiles(path.join(REPO_ROOT, 'backend', 'src')),
      ...walkSourceFiles(path.join(REPO_ROOT, 'frontend', 'src')),
    ];

    const forbiddenRoleComparisons = /\b(?:user|account|session\.user|candidateUser|currentUser|targetUser|quota)\.role\s*(?:===|!==)\s*['"](?:admin|judge|guest)['"]/;

    for (const file of allFiles) {
      const rel = path.relative(REPO_ROOT, file);
      const content = fs.readFileSync(file, 'utf8');
      expect(
        forbiddenRoleComparisons.test(content),
        `Hardcoded role comparison found in ${rel}`
      ).toBe(false);
    }
  });

  it('supports multimodal inlineImage and nano_fallback telemetry on POST /api/v1/ai/cloud', async () => {
    let capturedUpstreamBody: Record<string, unknown> | null = null;
    const mockFetch = async (_url: string | URL | Request, init?: RequestInit) => {
      if (init?.body) {
        capturedUpstreamBody = JSON.parse(String(init.body));
      }
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"merchant":"Cafe","total":18.5}' }] } }],
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 30 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const mmInstance = createApp(
      {
        sqliteDbPath: ':memory:',
        jwtSecret: 'mm-fallback-secret',
        judgeInviteCode: 'MM-JUDGE-VIP',
        serverGeminiApiKey: 'mock-gemini-server-key',
      },
      undefined,
      { fetchImpl: mockFetch as unknown as typeof fetch }
    );

    try {
      const judge = await (
        await mmInstance.app.request('/api/v1/auth/judge-invite', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: 'MM-JUDGE-VIP' }),
        })
      ).json();

      const res = await mmInstance.app.request('/api/v1/ai/cloud', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${judge.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          taskType: 'nano_fallback',
          modelId: 'gemini-3.5-flash-lite',
          prompt: 'Extract receipt total',
          inlineImage: {
            mimeType: 'image/png',
            data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
          },
        }),
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.text).toBe('{"merchant":"Cafe","total":18.5}');

      const contents = (capturedUpstreamBody as { contents: Array<{ parts: unknown[] }> }).contents;
      expect(contents[0].parts).toHaveLength(2);
      expect(mmInstance.db.getCommunityMetrics().cloudFallbacks).toBe(1);
    } finally {
      mmInstance.db.close();
    }
  });
});
