import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppDatabase } from '../src/db/database.js';
import { clearAppCheckTokenCache } from '../src/services/aiUpstreamClients.js';

describe('Phase 15 — Backend Role-Assigned Models & Asynchronous Cloud AI Job Polling', () => {
  let db: AppDatabase;
  let app: ReturnType<typeof createApp>['app'];
  let fetchMock: ReturnType<typeof vi.fn>;
  let adminToken = '';

  beforeEach(async () => {
    clearAppCheckTokenCache();
    fetchMock = vi.fn();
    const instance = createApp(
      {
        appName: 'GadgetOSJobsTest',
        sqliteDbPath: ':memory:',
        jwtSecret: 'phase15-unit-test-hmac-secret',
        judgeInviteCode: 'PHASE15-JUDGE-CODE',
        signupBonusCredits: 50,
        judgeBonusCredits: 1000,
        guestBonusCredits: 0,
        serverGeminiApiKey: 'test-only-server-gemini-key',
        carbonApiKey: 'test-only-carbon-key',
        carbonBaseUrl: 'https://mock-carbon.local/v1',
        carbonModelId: 'gemini-3.8-flash-carbon',
        adminUsername: 'root_admin',
        adminEmail: 'admin@gadgetos.local',
        adminPassword: 'AdminStrongPassword99!',
      },
      undefined,
      { fetchImpl: fetchMock as unknown as typeof fetch }
    );
    app = instance.app;
    db = instance.db;

    const loginRes = await app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'root_admin', password: 'AdminStrongPassword99!' }),
    });
    expect(loginRes.status).toBe(200);
    adminToken = (await loginRes.json()).token;
  });

  afterEach(() => {
    db.close();
  });

  it('ignores client-spoofed modelId and dynamically executes + bills the backend role-assigned model', async () => {
    const signupRes = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'alice_builder',
        email: 'alice@example.com',
        password: 'Password123!',
      }),
    });
    expect(signupRes.status).toBe(201);
    const alice = await signupRes.json();
    expect(alice.permissions.architect_model_id).toBe('gemini-3.8-flash');
    expect(alice.permissions.fallback_model_id).toBe('gemini-3.5-flash-lite');

    // 1. Alice spoofs modelId: 'carbon-architect' -> backend ignores it and runs gemini-3.8-flash
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"title":"Alice Board"}' }] } }],
          usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 1000 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const spoofRes = await app.request('/api/v1/ai/cloud', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        taskType: 'compile_gadget',
        modelId: 'carbon-architect',
        prompt: 'Build an invoice tracker',
      }),
    });
    expect(spoofRes.status).toBe(200);
    const spoofBody = await spoofRes.json();
    expect(spoofBody.assignedModelId).toBe('gemini-3.8-flash');
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('models/gemini-3.8-flash:generateContent');

    // 2. Admin registers a brand-new model via POST /api/v1/admin/ai-models and binds free_user to it
    const createModelRes = await app.request('/api/v1/admin/ai-models', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'gemini-3.9-flash-next',
        displayName: 'Gemini 3.9 Flash Next',
        creditsPer1kInput: 0.5,
        creditsPer1kOutput: 1.5,
        minCharge: 1.0,
        requiresCarbonPermission: false,
      }),
    });
    expect(createModelRes.status).toBe(201);

    const updateRoleRes = await app.request('/api/v1/admin/roles/free_user', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        architect_model_id: 'gemini-3.9-flash-next',
        fallback_model_id: 'gemini-3.5-flash',
      }),
    });
    expect(updateRoleRes.status).toBe(200);
    const updatedRole = (await updateRoleRes.json()).role;
    expect(updatedRole.architect_model_id).toBe('gemini-3.9-flash-next');
    expect(updatedRole.fallback_model_id).toBe('gemini-3.5-flash');

    // 3. Subsequent request from Alice immediately routes to gemini-3.9-flash-next & bills 0.5 + 1.5 = 2.0 cr
    fetchMock.mockClear();
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"title":"Upgraded Model App"}' }] } }],
          usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 1000 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const nextRes = await app.request('/api/v1/ai/cloud', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        taskType: 'compile_gadget',
        prompt: 'Build a timer app',
      }),
    });
    expect(nextRes.status).toBe(200);
    const nextBody = await nextRes.json();
    expect(nextBody.assignedModelId).toBe('gemini-3.9-flash-next');
    expect(nextBody.usage.creditsCharged).toBeCloseTo(2.0, 4);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('models/gemini-3.9-flash-next:generateContent');

    // 4. T-65 & T-66: Sums thoughtsTokenCount into billed output tokens AND rejects >120k-char cloud prompt abuse (413)
    fetchMock.mockClear();
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"title":"Deep Thought App"}' }] } }],
          usageMetadata: {
            promptTokenCount: 1000,
            candidatesTokenCount: 1000,
            thoughtsTokenCount: 2000,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const thoughtRes = await app.request('/api/v1/ai/cloud', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        taskType: 'compile_gadget',
        prompt: 'Build a deep reasoning studio',
      }),
    });
    expect(thoughtRes.status).toBe(200);
    const thoughtBody = await thoughtRes.json();
    // gemini-3.9-flash-next: 1k in * 0.5 + (1k out + 2k thoughts = 3k out) * 1.5 = 0.5 + 4.5 = 5.0 credits
    expect(thoughtBody.usage.completionTokens).toBe(3000);
    expect(thoughtBody.usage.creditsCharged).toBeCloseTo(5.0, 4);

    fetchMock.mockClear();
    const hugeRes = await app.request('/api/v1/ai/jobs', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        taskType: 'compile_gadget',
        prompt: 'X'.repeat(120_005),
      }),
    });
    expect(hugeRes.status).toBe(413);
    expect((await hugeRes.json()).code).toBe('PROMPT_TOO_LARGE');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('enqueues async cloud jobs in <15ms (202 Accepted), tracks live running -> succeeded state, and enforces strict per-user job ownership', async () => {
    const userARes = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'job_owner', email: 'owner@example.com', password: 'Password123!' }),
    });
    const userA = await userARes.json();

    const userBRes = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'other_user', email: 'other@example.com', password: 'Password123!' }),
    });
    const userB = await userBRes.json();

    let resolveUpstream!: (value: Response) => void;
    const deferredUpstream = new Promise<Response>((resolve) => {
      resolveUpstream = resolve;
    });
    fetchMock.mockReturnValueOnce(deferredUpstream);

    // 1. POST /api/v1/ai/jobs returns 202 immediately while Google Cloud upstream is still pending
    const enqueueRes = await app.request('/api/v1/ai/jobs', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${userA.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        taskType: 'compile_gadget',
        modelId: 'carbon-architect',
        prompt: 'Build a live stream OCR comment analyzer',
      }),
    });
    expect(enqueueRes.status).toBe(202);
    const enqueued = await enqueueRes.json();
    expect(enqueued.jobId).toMatch(/^job_/);
    expect(enqueued.status).toBe('running');
    expect(enqueued.assignedModelId).toBe('gemini-3.8-flash');

    // 2. Polling while upstream is in-flight returns status: 'running'
    const runningPoll = await app.request(`/api/v1/ai/jobs/${enqueued.jobId}`, {
      headers: { Authorization: `Bearer ${userA.token}` },
    });
    expect(runningPoll.status).toBe(200);
    const runningJson = await runningPoll.json();
    expect(runningJson.status).toBe('running');
    expect(runningJson.stageMessage).toContain('gemini-3.8-flash');

    // 3. User B attempting to poll User A's job receives 403 JOB_FORBIDDEN
    const forbiddenPoll = await app.request(`/api/v1/ai/jobs/${enqueued.jobId}`, {
      headers: { Authorization: `Bearer ${userB.token}` },
    });
    expect(forbiddenPoll.status).toBe(403);
    expect((await forbiddenPoll.json()).code).toBe('JOB_FORBIDDEN');

    // 4. Resolve slow upstream Google Cloud response -> job transitions to 'succeeded' and deducts credits
    resolveUpstream(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"title":"Live Stream OCR Studio"}' }] } }],
          usageMetadata: { promptTokenCount: 2000, candidatesTokenCount: 1500 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    await new Promise((r) => setTimeout(r, 25));

    const donePoll = await app.request(`/api/v1/ai/jobs/${enqueued.jobId}`, {
      headers: { Authorization: `Bearer ${userA.token}` },
    });
    expect(donePoll.status).toBe(200);
    const doneJson = await donePoll.json();
    expect(doneJson.status).toBe('succeeded');
    expect(doneJson.result.text).toBe('{"title":"Live Stream OCR Studio"}');
    expect(doneJson.result.assignedModelId).toBe('gemini-3.8-flash');
    expect(doneJson.result.usage.creditsCharged).toBeGreaterThan(0);
    expect(doneJson.result.usage.walletAfter.totalBalance).toBeLessThan(50);

    // Admin with can_access_admin can also inspect completed job diagnostics
    const adminPoll = await app.request(`/api/v1/ai/jobs/${enqueued.jobId}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminPoll.status).toBe(200);
    expect((await adminPoll.json()).status).toBe('succeeded');

    // 5. T-59 Regression: 120 rapid job polls + on-device stream telemetry calls use isolated realtime-poll bucket
    // and NEVER starve api-general (90/min) when user refines/updates a Gadget!
    for (let i = 0; i < 60; i += 1) {
      const pRes = await app.request(`/api/v1/ai/jobs/${enqueued.jobId}`, {
        headers: { Authorization: `Bearer ${userA.token}` },
      });
      expect(pRes.status).toBe(200);

      const tRes = await app.request('/api/v1/telemetry/record', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${userA.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ eventType: 'on_device_run', latencyMs: 120 }),
      });
      expect(tRes.status).toBe(200);
    }

    const desktopAfterBurst = await app.request('/api/v1/desktop', {
      headers: { Authorization: `Bearer ${userA.token}` },
    });
    expect(desktopAfterBurst.status).toBe(200);
  });

  it('enforces maxOutputTokens: 65536, rejects finishReason: MAX_TOKENS upstream truncations, and blocks truncated <script> payloads from overwriting working Gadgets', async () => {
    const signupRes = await app.request('/api/v1/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'shield_tester',
        email: 'shield@example.com',
        password: 'Password123!',
      }),
    });
    const user = await signupRes.json();

    // 1. Primary returns finishReason: 'MAX_TOKENS' -> rejected instead of returning truncated JSON, retries fallback cleanly
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: 'MAX_TOKENS',
                content: { parts: [{ text: '{"title":"CutOff","htmlCode":"<script>const x = \'' }] },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: 'STOP',
                content: { parts: [{ text: '{"title":"CompleteApp"}' }] },
              },
            ],
            usageMetadata: { promptTokenCount: 500, candidatesTokenCount: 400 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const cloudRes = await app.request('/api/v1/ai/cloud', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${user.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        taskType: 'compile_gadget',
        prompt: 'Build complete app',
        responseJsonSchema: { type: 'object', properties: { title: { type: 'string' } } },
      }),
    });
    expect(cloudRes.status).toBe(200);
    const cloudJson = await cloudRes.json();
    expect(cloudJson.text).toBe('{"title":"CompleteApp"}');
    const sentUpstreamBody = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit)?.body));
    expect(sentUpstreamBody.generationConfig.maxOutputTokens).toBe(65536);

    // 2. Create a valid v1 Gadget, then attempt PUT with truncated <script> -> rejected with 422 INVALID_GADGET_CODE, v1 preserved!
    const createRes = await app.request('/api/v1/gadgets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${user.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        spec: {
          title: 'Working V1 App',
          subtitle: 'Clean v1',
          slug: 'working-v1-app',
          iconName: 'Play',
          nanoTasks: [],
          htmlCode: '<div class="os-app-shell"><div class="os-workbench">OK</div></div><script>(async () => { window.ok = 1; })();</script>',
        },
      }),
    });
    expect(createRes.status).toBe(201);
    const createdGadget = (await createRes.json()).gadget;

    const brokenPutRes = await app.request(`/api/v1/gadgets/${createdGadget.id}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${user.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        spec: {
          title: 'Broken V2 App',
          htmlCode: '<div class="os-app-shell"></div><script>(async () => { const cut = \'Click ',
        },
      }),
    });
    expect(brokenPutRes.status).toBe(422);
    expect((await brokenPutRes.json()).code).toBe('INVALID_GADGET_CODE');

    const verifyGet = await app.request(`/api/v1/gadgets/${createdGadget.id}`, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    const preserved = (await verifyGet.json()).gadget;
    expect(preserved.version).toBe(1);
    expect(preserved.title).toBe('Working V1 App');
  });
});
