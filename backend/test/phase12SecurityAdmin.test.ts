import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { parseBackendEnv } from '../src/config/env.js';
import type { AppDatabase } from '../src/db/database.js';
import { seedRolesAndPermissions } from '../src/services/rbacService.js';
import { clearAppCheckTokenCache } from '../src/services/aiUpstreamClients.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_SRC_DIR = path.resolve(__dirname, '../src');

function collectTsFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectTsFiles(full, acc);
    else if (entry.isFile() && entry.name.endsWith('.ts')) acc.push(full);
  }
  return acc;
}

describe('Phase 12 — Security Hardening, Anti-Fraud, Rate Limiter, Firebase AI Logic & Admin Server', () => {
  let db: AppDatabase;
  let app: ReturnType<typeof createApp>['app'];
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    clearAppCheckTokenCache();
    fetchMock = vi.fn();
    const instance = createApp(
      {
        appName: 'GadgetOSSecurityTest',
        sqliteDbPath: ':memory:',
        jwtSecret: 'phase12-unit-test-hmac-secret',
        judgeInviteCode: 'PHASE12-JUDGE-SECRET-CODE',
        signupBonusCredits: 50,
        judgeBonusCredits: 1000,
        guestBonusCredits: 0,
        serverGeminiApiKey: '',
        firebaseApiKey: '',
        firebaseProjectId: '',
        firebaseAppId: '',
        firebaseAppCheckDebugToken: '',
        adminUsername: 'root_admin',
        adminEmail: 'admin@gadgetos.local',
        adminPassword: 'AdminStrongPassword99!',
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

  it('defaults economy to 0 guest / 50 signup / 1000 judge and blocks guests from cloud AI', async () => {
    const parsedDefaults = parseBackendEnv({});
    expect(parsedDefaults.guestBonusCredits).toBe(0);
    expect(parsedDefaults.signupBonusCredits).toBe(50);
    expect(parsedDefaults.judgeBonusCredits).toBe(1000);

    const guestRes = await app.request('/api/v1/auth/session', { method: 'POST' });
    expect(guestRes.status).toBe(201);
    const guest = await guestRes.json();
    expect(guest.wallet.bonusCredits).toBe(0);
    expect(guest.wallet.totalBalance).toBe(0);
    expect(guest.permissions.can_compile).toBe(false);
    expect(guest.quota.dailyCompileLimit).toBe(0);
    expect(guest.quota.canCompile).toBe(false);

    const cloudAttempt = await app.request('/api/v1/ai/cloud', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${guest.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        taskType: 'compile_gadget',
        modelId: 'gemini-3.8-flash',
        prompt: 'Build unauthorized guest app',
      }),
    });
    expect(cloudAttempt.status).toBe(403);
  });

  it('removes /grant-demo-pack (404), removes /auth/judge (404), and blocks client cloud metering (403)', async () => {
    const guest = await (await app.request('/api/v1/auth/session', { method: 'POST' })).json();

    const demoPackRes = await app.request('/api/v1/credits/grant-demo-pack', {
      method: 'POST',
      headers: { Authorization: `Bearer ${guest.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: 500 }),
    });
    expect(demoPackRes.status).toBe(404);

    const openJudgeRes = await app.request('/api/v1/auth/judge', { method: 'POST' });
    expect(openJudgeRes.status).toBe(404);

    const reg = await (
      await app.request('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.10' },
        body: JSON.stringify({
          email: 'honest@example.com',
          password: 'HonestUserPass123!',
        }),
      })
    ).json();
    expect(reg.wallet.bonusCredits).toBe(50);

    const clientCloudCheat = await app.request('/api/v1/credits/meter-client-usage', {
      method: 'POST',
      headers: { Authorization: `Bearer ${reg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: 'cloud_master',
        modelId: 'gemini-3.8-flash',
        promptTokens: 1000,
        completionTokens: 500,
      }),
    });
    expect(clientCloudCheat.status).toBe(403);
  });

  it('rejects Gmail +alias/dot-trick (409), disposable emails (422), and 3rd account from same IP in 24h (429)', async () => {
    const ipHeader = {
      'Content-Type': 'application/json',
      'X-Forwarded-For': '203.0.113.9',
    };

    // 1. Register alice@gmail.com -> receives 50 signup credits
    const reg1 = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: ipHeader,
      body: JSON.stringify({
        email: 'alice@gmail.com',
        password: 'ValidPassword123!',
      }),
    });
    expect(reg1.status).toBe(201);
    const reg1Json = await reg1.json();
    expect(reg1Json.wallet.bonusCredits).toBe(50);

    // 2. Gmail dot + alias trick -> 409 conflict
    const aliasTrick = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: ipHeader,
      body: JSON.stringify({
        username: 'sneaky_alice',
        email: 'a.l.i.c.e+spam@googlemail.com',
        password: 'ValidPassword123!',
      }),
    });
    expect(aliasTrick.status).toBe(409);

    // 3. Disposable email -> 422 + fraud log
    const disposable = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: ipHeader,
      body: JSON.stringify({
        email: 'burner99@tempmail.com',
        password: 'ValidPassword123!',
      }),
    });
    expect(disposable.status).toBe(422);
    const dispJson = await disposable.json();
    expect(dispJson.code).toBe('DISPOSABLE_EMAIL_BLOCKED');

    // 4. 2nd legitimate registration from 203.0.113.9 succeeds
    const reg2 = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: ipHeader,
      body: JSON.stringify({
        email: 'bob.builder@example.org',
        password: 'ValidPassword123!',
      }),
    });
    expect(reg2.status).toBe(201);

    // 5. 3rd registration from 203.0.113.9 within 24h -> 429 IP_REGISTRATION_LIMIT + MULTI_ACCOUNT_IP fraud log
    const reg3 = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: ipHeader,
      body: JSON.stringify({
        email: 'charlie@example.org',
        password: 'ValidPassword123!',
      }),
    });
    expect(reg3.status).toBe(429);
    const reg3Json = await reg3.json();
    expect(reg3Json.code).toBe('IP_REGISTRATION_LIMIT');

    const fraudRows = db.sqlite
      .prepare(`SELECT rule_key FROM fraud_detection_logs ORDER BY created_at ASC`)
      .all() as Array<{ rule_key: string }>;
    const rules = fraudRows.map((r) => r.rule_key);
    expect(rules).toContain('DISPOSABLE_EMAIL_ATTEMPT');
    expect(rules).toContain('MULTI_ACCOUNT_IP');
  });

  it('locks accounts after 5 failed logins (423), blocks brute-force judge IPs (403), and allows Admin unlock', async () => {
    const regRes = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.44' },
      body: JSON.stringify({
        username: 'lock_target',
        email: 'target@example.com',
        password: 'CorrectHorseBattery99!',
      }),
    });
    expect(regRes.status).toBe(201);
    const { user: targetUser } = await regRes.json();

    for (let i = 1; i <= 4; i++) {
      const bad = await app.request('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.44' },
        body: JSON.stringify({ identifier: 'lock_target', password: `WrongPass${i}` }),
      });
      expect(bad.status).toBe(401);
    }

    // 5th wrong attempt triggers 423 ACCOUNT_LOCKED + BRUTE_FORCE_LOGIN fraud log
    const fifthBad = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.44' },
      body: JSON.stringify({ identifier: 'lock_target', password: 'WrongPass5' }),
    });
    expect(fifthBad.status).toBe(423);
    expect((await fifthBad.json()).code).toBe('ACCOUNT_LOCKED');

    // Even with the right password, account remains 423 while locked
    const whileLocked = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.44' },
      body: JSON.stringify({ identifier: 'lock_target', password: 'CorrectHorseBattery99!' }),
    });
    expect(whileLocked.status).toBe(423);

    // Admin logs in via API Bearer token and unlocks the user
    const adminLogin = await (
      await app.request('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.1' },
        body: JSON.stringify({
          identifier: 'admin@gadgetos.local',
          password: 'AdminStrongPassword99!',
        }),
      })
    ).json();

    const unlockRes = await app.request(`/api/v1/admin/users/${targetUser.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminLogin.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ unlockAccount: true }),
    });
    expect(unlockRes.status).toBe(200);

    // Target user can now sign in again!
    const restoredLogin = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.44' },
      body: JSON.stringify({ identifier: 'lock_target', password: 'CorrectHorseBattery99!' }),
    });
    expect(restoredLogin.status).toBe(200);

    // Judge invite brute force from 203.0.113.77: 5 wrong codes -> IP auto-blocked (403 IP_BLOCKED)
    for (let i = 1; i <= 5; i++) {
      const r = await app.request('/api/v1/auth/judge-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.77' },
        body: JSON.stringify({ code: `BAD-CODE-${i}` }),
      });
      expect(r.status).toBe(403);
    }

    const blockedCheck = await app.request('/api/v1/health', {
      headers: { 'X-Forwarded-For': '203.0.113.77' },
    });
    expect(blockedCheck.status).toBe(403);
    expect((await blockedCheck.json()).code).toBe('IP_BLOCKED');
  });

  it('enforces multi-tier rate limits with headers and immediately restores access via Admin clear-rate-limit', async () => {
    const adminLogin = await (
      await app.request('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.0.0.2' },
        body: JSON.stringify({
          identifier: 'admin@gadgetos.local',
          password: 'AdminStrongPassword99!',
        }),
      })
    ).json();

    // Lower rl_auth_session_per_min to 3 via Admin settings
    await app.request('/api/v1/admin/settings', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminLogin.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ settings: { rl_auth_session_per_min: 3 } }),
    });

    const ip = '198.51.100.88';
    for (let i = 1; i <= 3; i++) {
      const okRes = await app.request('/api/v1/auth/session', {
        method: 'POST',
        headers: { 'X-Forwarded-For': ip },
      });
      expect(okRes.status).toBe(201);
      expect(okRes.headers.get('X-RateLimit-Limit')).toBe('3');
    }

    const limitedRes = await app.request('/api/v1/auth/session', {
      method: 'POST',
      headers: { 'X-Forwarded-For': ip },
    });
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.headers.get('X-RateLimit-Remaining')).toBe('0');
    expect(Number(limitedRes.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);

    // Admin clears rate limit for IP -> immediate 201 recovery!
    const clearRes = await app.request('/api/v1/admin/security/clear-rate-limit', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminLogin.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ targetType: 'ip', identifier: ip }),
    });
    expect(clearRes.status).toBe(200);

    const afterClear = await app.request('/api/v1/auth/session', {
      method: 'POST',
      headers: { 'X-Forwarded-For': ip },
    });
    expect(afterClear.status).toBe(201);
  });

  it('deduplicates Store installsCount per user while allowing multiple workspace copies', async () => {
    const userA = await (await app.request('/api/v1/auth/session', { method: 'POST' })).json();
    const userB = await (await app.request('/api/v1/auth/session', { method: 'POST' })).json();

    const first = await (
      await app.request('/api/v1/store/canvas-region-ocr-snipper/install', {
        method: 'POST',
        headers: { Authorization: `Bearer ${userA.token}` },
      })
    ).json();
    expect(first.installsCount).toBe(1);

    const duplicateByA = await (
      await app.request('/api/v1/store/canvas-region-ocr-snipper/install', {
        method: 'POST',
        headers: { Authorization: `Bearer ${userA.token}` },
      })
    ).json();
    expect(duplicateByA.installsCount).toBe(1); // Still 1!

    const installByB = await (
      await app.request('/api/v1/store/canvas-region-ocr-snipper/install', {
        method: 'POST',
        headers: { Authorization: `Bearer ${userB.token}` },
      })
    ).json();
    expect(installByB.installsCount).toBe(2);
  });

  it('wires Firebase AI Logic GoogleAIBackend + App Check exchange + failover + credit velocity cap', async () => {
    const fbInstance = createApp(
      {
        sqliteDbPath: ':memory:',
        jwtSecret: 'fb-ai-logic-secret',
        serverGeminiApiKey: '',
        firebaseApiKey: 'test-firebase-web-key',
        firebaseProjectId: 'gadget-os-demo',
        firebaseAppId: '1:123456:web:abcdef',
        firebaseAppCheckDebugToken: 'debug-tok-local-test',
        judgeInviteCode: 'FB-JUDGE-CODE',
        signupBonusCredits: 50,
      },
      undefined,
      { fetchImpl: fetchMock as unknown as typeof fetch }
    );

    const member = await (
      await fbInstance.app.request('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.200' },
        body: JSON.stringify({
          email: 'fb_builder@example.com',
          password: 'FirebaseUserPass99!',
        }),
      })
    ).json();

    // Tight hourly credit limit = 10 credits to test velocity circuit breaker
    fbInstance.db.sqlite
      .prepare(`UPDATE roles SET hourly_credit_limit = 10 WHERE slug = 'free_user'`)
      .run();

    // 1) App Check debug token exchange -> 2) Primary model 503 -> 3) Failover gemini-3.5-flash 200!
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ token: 'appcheck-jwt-verified' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(new Response('Service Unavailable', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '{"title":"Firebase Gadget"}' }] } }],
            usageMetadata: { promptTokenCount: 2000, completionTokenCount: 1000, candidatesTokenCount: 2000 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const res1 = await fbInstance.app.request('/api/v1/ai/cloud', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${member.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        taskType: 'compile_gadget',
        modelId: 'gemini-3.8-flash',
        prompt: 'Build receipt scanner',
      }),
    });
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1.text).toBe('{"title":"Firebase Gadget"}');
    expect(json1.modelUsed).toBe('gemini-3.5-flash');
    // gemini-3.8-flash pricing: 2k * 1.0 + 2k * 3.0 = 8.0 credits
    expect(json1.usage.creditsCharged).toBe(8);

    // Verify AppCheck header and firebasevertexai URL were called
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('content-firebaseappcheck.googleapis.com'),
      expect.objectContaining({ method: 'POST' })
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'https://firebasevertexai.googleapis.com/v1beta/projects/gadget-os-demo/models/gemini-3.5-flash:generateContent',
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-goog-api-key': 'test-firebase-web-key',
          'X-Firebase-AppCheck': 'appcheck-jwt-verified',
        }),
      })
    );

    // Next request requires min_charge 4.0, and 8.0 + 4.0 = 12.0 > hourly_credit_limit (10.0) -> 429 CREDIT_LIMIT_EXCEEDED!
    const res2 = await fbInstance.app.request('/api/v1/ai/cloud', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${member.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        taskType: 'compile_gadget',
        modelId: 'gemini-3.8-flash',
        prompt: 'Second rapid build',
      }),
    });
    expect(res2.status).toBe(429);
    expect((await res2.json()).code).toBe('CREDIT_LIMIT_EXCEEDED');

    // Global server-wide daily cap (MAX_DAILY_SERVER_AI_CALLS = 1) blocks even a brand-new Judge VIP!
    fbInstance.db.sqlite
      .prepare(`UPDATE system_settings SET value = '1' WHERE key = 'max_daily_server_ai_calls'`)
      .run();
    const vipJudge = await (
      await fbInstance.app.request('/api/v1/auth/judge-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.41' },
        body: JSON.stringify({ code: 'FB-JUDGE-CODE' }),
      })
    ).json();
    const blockedByGlobalCap = await fbInstance.app.request('/api/v1/ai/cloud', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${vipJudge.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        taskType: 'compile_gadget',
        modelId: 'gemini-3.8-flash',
        prompt: 'Blocked by global daily server AI cap',
      }),
    });
    expect(blockedByGlobalCap.status).toBe(429);
    expect((await blockedByGlobalCap.json()).code).toBe('GLOBAL_DAILY_BUDGET_REACHED');

    fbInstance.db.close();
  });

  it('serves Admin Server (/admin), enforces cookie + CSRF & RBAC, persists role edits, and records audit trail', async () => {
    // 1. Unauthenticated GET /admin redirects to /admin/login
    const unauthAdmin = await app.request('/admin');
    expect(unauthAdmin.status).toBe(302);
    expect(unauthAdmin.headers.get('Location')).toBe('/admin/login');

    const loginPage = await app.request('/admin/login');
    expect(loginPage.status).toBe(200);
    expect(loginPage.headers.get('X-Robots-Tag')).toContain('noindex');
    const loginHtml = await loginPage.text();
    expect(loginHtml).toContain('Control Plane');
    expect(loginHtml).not.toContain('Administrator Not Provisioned'); // Admin WAS bootstrapped!

    // 2. Non-admin users (free_user & judge) are strictly blocked (403) on /api/v1/admin/* and /admin/auth/login
    const freeReg = await (
      await app.request('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.51' },
        body: JSON.stringify({
          email: 'regular@example.com',
          password: 'RegularPassword99!',
        }),
      })
    ).json();
    const judgeSession = await (
      await app.request('/api/v1/auth/judge-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.52' },
        body: JSON.stringify({ code: 'PHASE12-JUDGE-SECRET-CODE' }),
      })
    ).json();

    expect(
      (
        await app.request('/api/v1/admin/overview', {
          headers: { Authorization: `Bearer ${freeReg.token}` },
        })
      ).status
    ).toBe(403);
    expect(
      (
        await app.request('/api/v1/admin/overview', {
          headers: { Authorization: `Bearer ${judgeSession.token}` },
        })
      ).status
    ).toBe(403);
    expect(
      (
        await app.request('/admin/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.51' },
          body: JSON.stringify({ identifier: 'regular@example.com', password: 'RegularPassword99!' }),
        })
      ).status
    ).toBe(403);

    // 3. Admin signs in via POST /admin/auth/login -> receives HttpOnly cookie + csrfToken
    const adminAuthRes = await app.request('/admin/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.10.0.1' },
      body: JSON.stringify({
        identifier: 'admin@gadgetos.local',
        password: 'AdminStrongPassword99!',
      }),
    });
    expect(adminAuthRes.status).toBe(200);
    const setCookie = adminAuthRes.headers.get('Set-Cookie') ?? '';
    expect(setCookie).toContain('gos_admin_session=');
    expect(setCookie).toContain('HttpOnly');
    const cookieHeader = setCookie.split(';')[0];
    const { csrfToken } = await adminAuthRes.json();

    // Authenticated GET /admin renders full 5-tab console HTML
    const consoleRes = await app.request('/admin', {
      headers: { Cookie: cookieHeader },
    });
    expect(consoleRes.status).toBe(200);
    const consoleHtml = await consoleRes.text();
    expect(consoleHtml).toContain('Overview &amp; Audit Trail');
    expect(consoleHtml).toContain('Security, Fraud &amp; Rate Limits');

    // Cookie mutation WITHOUT X-Admin-CSRF is rejected with 403 CSRF_INVALID!
    const missingCsrf = await app.request('/api/v1/admin/roles/free_user', {
      method: 'PUT',
      headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ initial_bonus_credits: 75 }),
    });
    expect(missingCsrf.status).toBe(403);

    // Cookie mutation WITH valid X-Admin-CSRF updates free_user signup bonus to 75
    const roleUpdate = await app.request('/api/v1/admin/roles/free_user', {
      method: 'PUT',
      headers: {
        Cookie: cookieHeader,
        'X-Admin-CSRF': csrfToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ initial_bonus_credits: 75 }),
    });
    expect(roleUpdate.status).toBe(200);

    // Re-running seedRolesAndPermissions (simulating backend reboot) MUST NOT overwrite 75!
    seedRolesAndPermissions(db.sqlite, parseBackendEnv({ SIGNUP_BONUS_CREDITS: '50' }));

    // Next registered user immediately gets 75 bonus credits!
    const nextUser = await (
      await app.request('/api/v1/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.99' },
        body: JSON.stringify({
          email: 'custom75@example.com',
          password: 'CustomBonusPass99!',
        }),
      })
    ).json();
    expect(nextUser.wallet.bonusCredits).toBe(75);

    // Admin grants +40 purchased credits, then deducts -25 bonus credits, then suspends user
    const grantRes = await (
      await app.request(`/api/v1/admin/users/${nextUser.user.id}/credits`, {
        method: 'POST',
        headers: {
          Cookie: cookieHeader,
          'X-Admin-CSRF': csrfToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ delta: 40, bucket: 'purchased', reason: 'Hackathon prize credit' }),
      })
    ).json();
    expect(grantRes.wallet.purchasedCredits).toBe(40);
    expect(grantRes.wallet.bonusCredits).toBe(75);

    const deductRes = await (
      await app.request(`/api/v1/admin/users/${nextUser.user.id}/credits`, {
        method: 'POST',
        headers: {
          Cookie: cookieHeader,
          'X-Admin-CSRF': csrfToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ delta: -25, bucket: 'bonus', reason: 'Abuse clawback adjustment' }),
      })
    ).json();
    expect(deductRes.wallet.bonusCredits).toBe(50);
    expect(deductRes.wallet.purchasedCredits).toBe(40);

    const suspendRes = await app.request(`/api/v1/admin/users/${nextUser.user.id}`, {
      method: 'PATCH',
      headers: {
        Cookie: cookieHeader,
        'X-Admin-CSRF': csrfToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ isSuspended: true, suspensionReason: 'Policy violation' }),
    });
    expect(suspendRes.status).toBe(200);

    // Suspended user cannot log in (403 ACCOUNT_SUSPENDED) and old token is revoked
    const suspLogin = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.99' },
      body: JSON.stringify({ identifier: 'custom75@example.com', password: 'CustomBonusPass99!' }),
    });
    expect(suspLogin.status).toBe(403);

    const overview = await (
      await app.request('/api/v1/admin/overview', {
        headers: { Cookie: cookieHeader },
      })
    ).json();
    expect(overview.suspendedUsers).toBe(1);
    expect(overview.recentAuditLogs.length).toBeGreaterThanOrEqual(4);
  });

  it('enforces Zero God-Components (<= 300 lines) across all backend/src TypeScript modules', () => {
    const files = collectTsFiles(BACKEND_SRC_DIR);
    expect(files.length).toBeGreaterThanOrEqual(25);
    for (const file of files) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).length;
      expect(lines, `${path.relative(BACKEND_SRC_DIR, file)} has ${lines} lines`).toBeLessThanOrEqual(
        300
      );
    }
  });
});
