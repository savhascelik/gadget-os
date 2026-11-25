import { InferenceMode, InferenceSource, type GenerativeModel, type HybridParams, type ModelParams } from 'firebase/ai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseFrontendEnv } from '../../config/env';
import {
  CloudCredentialsRequiredError,
  compileGadgetWithMaster,
  normalizeInlineImageData,
  resetFirebaseRuntimeCache,
  runGlobalCodeMode,
  runMasterTask,
  runNanoTask,
  setModelProviderForTesting,
  warmupOnDeviceModel,
  buildFirebaseResponseSchema,
  buildJsonSchemaConstraint,
  pruneDeadNanoTaskFields,
  type NanoTaskSpec,
} from '../index';
import { ToolRegistry } from '../../runtime/toolRegistry';

const TEST_ENV = parseFrontendEnv({
  VITE_APP_NAME: 'UnitGadgetOS',
  VITE_ARCHITECT_MODEL: 'gemini-3.8-flash',
  VITE_FALLBACK_MODEL: 'gemini-3.5-flash-lite',
  VITE_FIREBASE_API_KEY: 'test-api-key',
  VITE_FIREBASE_PROJECT_ID: 'test-project',
  VITE_FIREBASE_APP_ID: '1:12345:web:abcdef',
  VITE_MAX_NANO_SCHEMA_FIELDS: '6',
});

afterEach(() => {
  resetFirebaseRuntimeCache();
  delete (globalThis as Record<string, unknown>).LanguageModel;
});

describe('Frontend Env & Model Deprecation Guard', () => {
  it('rejects deprecated gemini-2.5 models at startup', () => {
    expect(() =>
      parseFrontendEnv({
        VITE_ARCHITECT_MODEL: 'gemini-2.5-flash',
      })
    ).toThrow(/Deprecated model rejected/i);

    expect(() =>
      parseFrontendEnv({
        VITE_FALLBACK_MODEL: 'gemini-2.5-flash-lite',
      })
    ).toThrow(/Deprecated model rejected/i);
  });

  it('compiles Schema.object with explicit optionalProperties and delegation flags', () => {
    const schema = buildFirebaseResponseSchema(
      [
        { name: 'summary', type: 'string', description: 'Summary text', required: true },
        { name: 'confidence', type: 'number', description: 'Score 0..1', required: false },
        {
          name: 'riskLevel',
          type: 'string',
          description: 'Triage level',
          required: true,
          enumValues: ['SAFE', 'WATCH', 'HIGH_RISK'],
        },
      ],
      { allowDelegation: true, maxFields: 6 }
    );

    const serialized = JSON.parse(JSON.stringify(schema)) as { type: string };
    expect(serialized.type.toLowerCase()).toBe('object');
    expect(schema.optionalProperties).toContain('confidence');
    expect(schema.optionalProperties).toContain('_delegateToMaster');
    expect(schema.optionalProperties).toContain('_delegationReason');
    expect(schema.optionalProperties).not.toContain('summary');
  });
});

describe('Dual-Tier firebase/ai Hybrid Engine', () => {
  const sampleNanoTask: NanoTaskSpec = {
    id: 'scan_clause',
    label: 'Scan Legal Clause',
    modality: 'image_and_text',
    instruction: 'Classify risk level of the supplied clause.',
    fields: [
      {
        name: 'risk',
        type: 'string',
        description: 'Clause risk tier',
        required: true,
        enumValues: ['SAFE', 'WATCH', 'HIGH_RISK'],
      },
      { name: 'explanation', type: 'string', description: 'One sentence rationale', required: true },
    ],
    escalationHint: 'Escalate multi-jurisdiction indemnification traps.',
  };

  it('routes compileGadgetWithMaster to ONLY_IN_CLOUD with architectModel and clamps Nano fields', async () => {
    const capturedParams: Array<ModelParams | HybridParams> = [];

    setModelProviderForTesting({
      getModel(params) {
        capturedParams.push(params);
        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              text: () =>
                JSON.stringify({
                  title: 'Expense Split Studio',
                  subtitle: 'Local receipt parser and tip splitter',
                  slug: 'expense-split-studio',
                  iconName: 'Receipt',
                  windowWidth: 700,
                  windowHeight: 540,
                  nanoTasks: [
                    {
                      id: 'parse_receipt',
                      label: 'Parse Receipt',
                      modality: 'image_and_text',
                      instruction: 'Extract total and tax.',
                      fields: Array.from({ length: 9 }, (_, idx) => ({
                        name: `field_${idx}`,
                        type: 'string',
                        description: 'Field',
                        required: true,
                      })),
                    },
                  ],
                  masterTasks: [],
                  declaredTools: [
                    {
                      name: 'expenses.parse',
                      description: 'Parse receipt text into totals',
                      actionName: 'parseReceipt',
                    },
                  ],
                  architectSummary: {
                    deterministicJs: 'Per-person tip split math.',
                    taughtToNano: 'Receipt total extraction.',
                    reservedForMaster: 'None.',
                  },
                  htmlCode: '<div class="os-card">Ready</div>',
                }),
            },
          }),
        } as unknown as GenerativeModel;
      },
    });

    const compiled = await compileGadgetWithMaster('Build a receipt splitter', { cfg: TEST_ENV });
    expect(capturedParams).toHaveLength(1);
    const hybridParam = capturedParams[0] as HybridParams;
    expect(hybridParam.mode).toBe(InferenceMode.ONLY_IN_CLOUD);
    expect(hybridParam.inCloudParams?.model).toBe('gemini-3.8-flash');
    expect(compiled.gadget.nanoTasks[0].fields).toHaveLength(6);
    expect(compiled.gadget.version).toBe(1);
  });

  it('executes runNanoTask via PREFER_ON_DEVICE with multimodal JPEG inlineData and reads ON_DEVICE source', async () => {
    let capturedHybridParams: HybridParams | undefined;
    let capturedContents: unknown;

    setModelProviderForTesting({
      getModel(params) {
        capturedHybridParams = params as HybridParams;
        return {
          generateContent: vi.fn().mockImplementation(async (req) => {
            capturedContents = req;
            return {
              response: {
                inferenceSource: InferenceSource.ON_DEVICE,
                text: () => JSON.stringify({ risk: 'SAFE', explanation: 'Standard mutual NDA.' }),
              },
            };
          }),
        } as unknown as GenerativeModel;
      },
    });

    const res = await runNanoTask<{ risk: string; explanation: string }>(
      sampleNanoTask,
      {
        text: 'Mutual confidentiality applies for 2 years.',
        imageBase64: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      },
      { cfg: TEST_ENV }
    );

    expect(capturedHybridParams?.mode).toBe(InferenceMode.PREFER_ON_DEVICE);
    expect(capturedHybridParams?.onDeviceParams?.promptOptions?.responseConstraint).toBeDefined();
    expect(capturedHybridParams?.inCloudParams?.model).toBe('gemini-3.5-flash-lite');
    expect(res.source).toBe('on_device');
    expect(res.data).toEqual({ risk: 'SAFE', explanation: 'Standard mutual NDA.' });

    const reqObj = capturedContents as { contents: Array<{ parts: Array<Record<string, unknown>> }> };
    expect(reqObj.contents[0].parts).toHaveLength(2);
    expect(reqObj.contents[0].parts[1]).toEqual({
      type: 'inlineData',
      inlineData: {
        mimeType: 'image/jpeg',
        data: '/9j/4AAQSkZJRg==',
      },
    });
  });

  it('automatically delegates to runMasterTask (ONLY_IN_CLOUD) when Nano sets _delegateToMaster: true', async () => {
    const callModes: string[] = [];

    setModelProviderForTesting({
      getModel(params) {
        const hp = params as HybridParams;
        callModes.push(`${hp.mode}:${hp.inCloudParams?.model}`);

        if (hp.mode === InferenceMode.PREFER_ON_DEVICE) {
          return {
            generateContent: vi.fn().mockResolvedValue({
              response: {
                inferenceSource: InferenceSource.ON_DEVICE,
                text: () =>
                  JSON.stringify({
                    risk: 'HIGH_RISK',
                    explanation: 'Needs redline',
                    _delegateToMaster: true,
                    _delegationReason: 'Uncapped cross-border IP assignment detected.',
                  }),
              },
            }),
          } as unknown as GenerativeModel;
        }

        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              inferenceSource: InferenceSource.IN_CLOUD,
              text: () =>
                JSON.stringify({
                  redlineWording: 'Limit IP assignment strictly to paid deliverables.',
                }),
            },
          }),
        } as unknown as GenerativeModel;
      },
    });

    const res = await runNanoTask<{ redlineWording: string }>(
      sampleNanoTask,
      { text: 'Assign all past and future inventions worldwide in perpetuity.' },
      {
        masterEscalationTask: {
          id: 'draft_redline',
          label: 'Draft Redline',
          instruction: 'Provide balanced redline language.',
          fields: [
            { name: 'redlineWording', type: 'string', description: 'Replacement clause', required: true },
          ],
        },
        cfg: TEST_ENV,
      }
    );

    expect(callModes).toEqual([
      'prefer_on_device:gemini-3.5-flash-lite',
      'only_in_cloud:gemini-3.8-flash',
    ]);
    expect(res.source).toBe('cloud_master_delegated');
    expect(res.delegatedReason).toContain('Uncapped cross-border IP assignment');
    expect(res.data.redlineWording).toContain('paid deliverables');
  });

  it('supports direct Chrome window.LanguageModel when Firebase keys are not configured yet, and errors cleanly for Cloud Master', async () => {
    const unconfiguredEnv = parseFrontendEnv({
      VITE_APP_NAME: 'LocalDevOS',
    });

    // Without Firebase keys, Cloud Master throws clean CloudCredentialsRequiredError
    await expect(
      runMasterTask(sampleNanoTask, { text: 'Test' }, { cfg: unconfiguredEnv })
    ).rejects.toThrow(CloudCredentialsRequiredError);

    // With window.LanguageModel available in Chrome, local Nano tasks still execute at $0!
    (globalThis as Record<string, unknown>).LanguageModel = {
      create: vi.fn().mockResolvedValue({
        prompt: vi.fn().mockResolvedValue(
          JSON.stringify({
            risk: 'WATCH',
            explanation: 'Auto-renewal requires 60 days notice.',
          })
        ),
        destroy: vi.fn(),
      }),
    };

    const localRes = await runNanoTask<{ risk: string; explanation: string }>(
      sampleNanoTask,
      { text: 'Renews automatically unless cancelled 60 days prior.' },
      { cfg: unconfiguredEnv }
    );

    expect(localRes.source).toBe('on_device');
    expect(localRes.data.risk).toBe('WATCH');

    const progressSteps: number[] = [];
    const warm = await warmupOnDeviceModel((pct) => progressSteps.push(pct), unconfiguredEnv);
    expect(warm.ready).toBe(true);
    expect(warm.provider).toBe('chrome_language_model');
    expect(progressSteps).toContain(100);
  });

  it('accepts image/webp & image/jpg and rejects unsupported image MIME types for inlineData', () => {
    const webp = normalizeInlineImageData('data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=');
    expect(webp.mimeType).toBe('image/webp');
    const jpgAlias = normalizeInlineImageData('data:image/jpg;base64,/9j/4AAQSkZJRg==');
    expect(jpgAlias.mimeType).toBe('image/jpeg');

    expect(() => normalizeInlineImageData('data:image/gif;base64,R0lGODlhAQABAAAAACw=')).toThrow(
      /Unsupported image MIME type/i
    );
  });

  it('executes runGlobalCodeMode using progressive searchTools and sandboxed async JS', async () => {
    const registry = new ToolRegistry();
    registry.registerGlobalTool(
      {
        name: 'receipts.extractTotal',
        description: 'Extract total USD amount from a restaurant receipt string',
        actionName: 'extractTotal',
        inputSchema: { text: { type: 'string', description: 'Raw receipt text', required: true } },
      },
      async () => ({ totalUsd: 84.5 })
    );
    registry.registerGlobalTool(
      {
        name: 'board.createTask',
        description: 'Create an action item on the Kanban board',
        actionName: 'createTask',
        inputSchema: { title: { type: 'string', description: 'Task title', required: true } },
      },
      async (args) => ({ created: true, title: args.title })
    );
    registry.registerGlobalTool(
      {
        name: 'tone.polishDiplomatic',
        description: 'Rewrite rough email message in diplomatic executive English',
        actionName: 'polish',
        inputSchema: { draft: { type: 'string', description: 'Draft text', required: true } },
      },
      async () => ({ rewritten: 'Polite message' })
    );

    setModelProviderForTesting({
      getModel() {
        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              text: () =>
                JSON.stringify({
                  planSummary: 'Extract receipt total and add reimbursement task to board.',
                  matchedToolNames: ['receipts.extractTotal', 'board.createTask'],
                  asyncJsBody: `
                    const parsed = await tools.call('receipts.extractTotal', { text: 'Dinner $84.50' });
                    const card = await tools.call('board.createTask', { title: 'Reimburse $' + parsed.totalUsd });
                    bus.emit('workflow.completed', { card });
                    return { totalUsd: parsed.totalUsd, cardTitle: card.title };
                  `,
                }),
            },
          }),
        } as unknown as GenerativeModel;
      },
    });

    const emittedEvents: Array<{ topic: string; payload: unknown }> = [];
    const codeModeRes = await runGlobalCodeMode(
      'Extract total from dinner receipt and create task on board',
      {
        searchTools: (q, lim) => registry.searchTools(q, lim),
        callTool: (name, args) => registry.callTool(name, args),
        emitBusEvent: (topic, payload) => emittedEvents.push({ topic, payload }),
      },
      { cfg: TEST_ENV }
    );

    expect(codeModeRes.output).toEqual({
      totalUsd: 84.5,
      cardTitle: 'Reimburse $84.5',
    });
    expect(emittedEvents).toHaveLength(1);
    expect(emittedEvents[0].topic).toBe('workflow.completed');
  });

  it('prunes unreferenced array bloat during v1->v2 refinement while preserving dynamic data consumers and bounding maxItems', () => {
    const rawTasks: NanoTaskSpec[] = [
      {
        id: 'generate_lesson',
        label: 'Generate Lesson',
        modality: 'text',
        instruction: 'Generate title and activities.',
        fields: [
          { name: 'topicTitle', type: 'string', description: 'Short title', required: true },
          { name: 'targetGoal', type: 'string', description: 'Learning goal', required: true },
          {
            name: 'unusedLegacyActivities',
            type: 'object_array',
            description: 'Obsolete v1 array',
            required: true,
            itemFields: [
              { name: 'a', type: 'string', description: 'a' },
              { name: 'b', type: 'string', description: 'b' },
              { name: 'c', type: 'string', description: 'c' },
              { name: 'd', type: 'string', description: 'd' },
              { name: 'e', type: 'string', description: 'e' },
            ],
          },
        ],
      },
    ];

    // Case 1: htmlCode explicitly reads topicTitle & targetGoal, never references unusedLegacyActivities -> pruned!
    const pruned = pruneDeadNanoTaskFields(
      rawTasks,
      '<script>el.textContent = res.data.topicTitle + res.data.targetGoal;</script>',
      6
    );
    expect(pruned[0].fields.map((f) => f.name)).toEqual(['topicTitle', 'targetGoal']);

    // Case 2: htmlCode has English word "topicTitle" in HTML <h1>, while <script> inspects Object.values(res.data) -> nothing pruned!
    const preserved = pruneDeadNanoTaskFields(
      rawTasks,
      '<h1>topicTitle</h1><script>const vals = Object.values(res.data); window.os.bus.emit("lesson.ready", vals);</script>',
      6
    );
    expect(preserved[0].fields).toHaveLength(3);

    // Case 3: JSON schema constraint supports up to maxItems=20 and <=8 itemFields without silent 4-field truncation
    const constraint = buildJsonSchemaConstraint(rawTasks[0].fields, { maxFields: 6 }) as {
      properties: Record<string, { maxItems?: number; items?: { properties?: Record<string, unknown> } }>;
    };
    expect(constraint.properties.unusedLegacyActivities.maxItems).toBe(20);
    expect(
      Object.keys(constraint.properties.unusedLegacyActivities.items?.properties ?? {})
    ).toHaveLength(5);
  });

  it('maps compiled tool parameters into inputSchema and backfills registered tools for non-English (Turkish) Code Mode prompts', async () => {
    setModelProviderForTesting({
      getModel() {
        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              text: () =>
                JSON.stringify({
                  title: 'Live Chat Analyzer',
                  subtitle: 'Extracts live stream questions',
                  slug: 'live-chat-analyzer',
                  iconName: 'MessageSquare',
                  nanoTasks: [],
                  declaredTools: [
                    {
                      name: 'chat.filterQuestions',
                      description: 'Filter viewer questions from chat lines',
                      actionName: 'filterQuestions',
                      parameters: [
                        { name: 'rawLines', type: 'string', description: 'Newline-separated chat messages', required: true },
                      ],
                    },
                  ],
                  architectSummary: {
                    deterministicJs: 'Deduplication',
                    taughtToNano: 'Question tagging',
                    reservedForMaster: 'None',
                  },
                  htmlCode: '<div>Chat</div>',
                }),
            },
          }),
        } as unknown as GenerativeModel;
      },
    });

    const compiled = await compileGadgetWithMaster('Build live chat analyzer', { cfg: TEST_ENV });
    expect(compiled.gadget.declaredTools[0].inputSchema).toEqual({
      rawLines: {
        type: 'string',
        description: 'Newline-separated chat messages',
        required: true,
      },
    });

    // Turkish Code Mode prompt ("Fişteki toplam tutarı hesapla") with English tool registry -> backfills listTools() so LLM still sees tools!
    const registry = new ToolRegistry();
    registry.registerGlobalTool(
      {
        name: 'receipts.calculateTotal',
        description: 'Compute total amount with tax',
        actionName: 'calc',
        inputSchema: { subtotal: { type: 'number', description: 'Subtotal', required: true } },
      },
      async (args) => ({ total: Number(args.subtotal) * 1.18 })
    );

    let capturedSystemPrompt = '';
    setModelProviderForTesting({
      getModel(params) {
        capturedSystemPrompt = String((params as HybridParams).inCloudParams?.systemInstruction ?? '');
        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              text: () =>
                JSON.stringify({
                  planSummary: 'Toplam hesaplandı.',
                  matchedToolNames: ['receipts.calculateTotal'],
                  asyncJsBody: 'return await tools.call("receipts.calculateTotal", { subtotal: 100 });',
                }),
            },
          }),
        } as unknown as GenerativeModel;
      },
    });

    const trRes = await runGlobalCodeMode(
      'Fişteki toplam tutarı hesapla',
      {
        searchTools: (q, lim) => registry.searchTools(q, lim),
        listTools: () => registry.listTools(),
        callTool: (n, a) => registry.callTool(n, a),
      },
      { cfg: TEST_ENV }
    );
    expect(capturedSystemPrompt).toContain('receipts.calculateTotal');
    expect(trRes.output).toEqual({ total: 118 });
  });

  it('cascades gracefully: Firebase 403 -> window.LanguageModel ($0) -> /api/v1/ai/cloud nano_fallback for VIPs, or opens Chrome Flags Guide for guests', async () => {
    // 1. Firebase PREFER_ON_DEVICE throws 403 App Check error, but Chrome window.LanguageModel is enabled -> runs $0 local!
    setModelProviderForTesting({
      getModel() {
        return {
          generateContent: vi.fn().mockRejectedValue(new Error('[403] App Check token missing')),
        } as unknown as GenerativeModel;
      },
    });
    (globalThis as Record<string, unknown>).LanguageModel = {
      availability: vi.fn().mockResolvedValue('available'),
      create: vi.fn().mockResolvedValue({
        prompt: vi.fn().mockResolvedValue(
          JSON.stringify({ risk: 'SAFE', explanation: 'Executed locally via Chrome Prompt API.' })
        ),
        destroy: vi.fn(),
      }),
    };

    const localFallback = await runNanoTask<{ risk: string; explanation: string }>(
      sampleNanoTask,
      { text: 'Standard confidentiality clause.' },
      { cfg: TEST_ENV }
    );
    expect(localFallback.source).toBe('on_device');
    expect(localFallback.data.risk).toBe('SAFE');

    // 2. Standard browser WITHOUT window.LanguageModel + authenticated Judge VIP session -> falls back to /api/v1/ai/cloud (gemini-3.5-flash-lite) with inlineImage!
    resetFirebaseRuntimeCache();
    delete (globalThis as Record<string, unknown>).LanguageModel;
    localStorage.setItem('gadgetos:auth_token:v1', 'gos_test_judge_session_token');
    localStorage.setItem(
      'gadgetos:offline_user:v1',
      JSON.stringify({
        id: 'usr_judge_1',
        username: null,
        role: 'judge',
        email: null,
        displayName: 'Judge VIP #0001',
        createdAt: new Date().toISOString(),
      })
    );

    const origFetch = globalThis.fetch;
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            jobId: 'job_test_safety_net_1',
            status: 'running',
            assignedModelId: 'gemini-3.5-flash-lite',
            stageMessage: 'Queued for gemini-3.5-flash-lite',
            pollIntervalMs: 15,
          }),
          { status: 202, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            jobId: 'job_test_safety_net_1',
            status: 'succeeded',
            assignedModelId: 'gemini-3.5-flash-lite',
            stageMessage: 'Completed',
            elapsedMs: 32,
            result: {
              text: JSON.stringify({
                risk: 'WATCH',
                explanation: 'Executed on transparent Hybrid Safety Net.',
              }),
              modelUsed: 'gemini-3.5-flash-lite',
              assignedModelId: 'gemini-3.5-flash-lite',
              usage: {
                promptTokens: 40,
                completionTokens: 20,
                creditsCharged: 0.5,
                walletAfter: {
                  userId: 'usr_judge_1',
                  bonusCredits: 999.5,
                  purchasedCredits: 0,
                  totalBalance: 999.5,
                  totalEarnedBonus: 1000,
                  totalPurchased: 0,
                  totalSpent: 0.5,
                  updatedAt: new Date().toISOString(),
                },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    try {
      const serverSafetyNet = await runNanoTask<{ risk: string; explanation: string }>(
        sampleNanoTask,
        {
          text: 'Inspect receipt image.',
          imageBase64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        },
        { cfg: parseFrontendEnv({ VITE_APP_NAME: 'NoClientFirebaseApp' }) }
      );

      expect(serverSafetyNet.source).toBe('in_cloud_fallback');
      expect(serverSafetyNet.data.risk).toBe('WATCH');
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(String(fetchSpy.mock.calls[0][0])).toContain('/api/v1/ai/jobs');
      expect(String(fetchSpy.mock.calls[1][0])).toContain('/api/v1/ai/jobs/job_test_safety_net_1');
      const sentBody = JSON.parse(String((fetchSpy.mock.calls[0][1] as RequestInit).body));
      expect(sentBody.taskType).toBe('nano_fallback');
      expect(sentBody.modelId).toBeUndefined();
      expect(sentBody.inlineImage.mimeType).toBe('image/png');

      // 3. Unauthenticated Guest in standard browser without Nano -> $0 server calls + dispatches gadgetos:open-nano-guide!
      localStorage.removeItem('gadgetos:auth_token:v1');
      localStorage.removeItem('gadgetos:offline_user:v1');
      fetchSpy.mockClear();

      let guideEventFired = false;
      const listener = () => {
        guideEventFired = true;
      };
      window.addEventListener('gadgetos:open-nano-guide', listener);
      await expect(
        runNanoTask(
          sampleNanoTask,
          { text: 'Guest attempt without Nano flags' },
          { cfg: parseFrontendEnv({ VITE_APP_NAME: 'GuestNoNanoApp' }) }
        )
      ).rejects.toThrow(/Local Gemini Nano is not enabled/i);
      window.removeEventListener('gadgetos:open-nano-guide', listener);

      expect(guideEventFired).toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = origFetch;
      localStorage.removeItem('gadgetos:auth_token:v1');
      localStorage.removeItem('gadgetos:offline_user:v1');
    }
  });
});
