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
  runAdHocNanoPrompt,
  setModelProviderForTesting,
  warmupOnDeviceModel,
  buildFirebaseResponseSchema,
  buildJsonSchemaConstraint,
  buildArchitectSystemPrompt,
  clearNanoSessionPool,
  getNanoSessionPoolStats,
  hasUnconstrainedObjectField,
  type NanoTaskSpec,
} from '../index';
import * as aiModuleExports from '../index';
import { lintGadgetHtml } from '../gadgetHtmlLinter';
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
  clearNanoSessionPool();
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
    expect(compiled.gadget.nanoTasks[0].fields).toHaveLength(9);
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

  it('enforces Zero Code Meddling: preserves all Architect fields, leaves unspecified object_array items open (zero fake label), declares multimodal image input on LanguageModel.create without languages:[en], and supports runAdHocNanoPrompt', async () => {
    expect('pruneDeadNanoTaskFields' in aiModuleExports).toBe(false);

    // 1. Open object_array without itemFields -> items: { type: 'object' }, ZERO fake 'label', ZERO maxItems cap
    const streamTask: NanoTaskSpec = {
      id: 'ocr_chat_stream',
      label: 'OCR Live Chat',
      modality: 'image_and_text',
      instruction: 'Extract author, text, and intent for every visible chat line.',
      fields: [
        {
          name: 'messages',
          type: 'object_array',
          description: 'Visible chat messages',
          required: true,
        },
      ],
    };

    expect(hasUnconstrainedObjectField(streamTask.fields)).toBe(true);
    const openConstraint = buildJsonSchemaConstraint(streamTask.fields) as {
      properties: { messages: { maxItems?: number; items: Record<string, unknown> } };
    };
    expect(openConstraint.properties.messages.maxItems).toBeUndefined();
    expect(openConstraint.properties.messages.items).toEqual({ type: 'object' });
    expect(openConstraint.properties.messages.items.properties).toBeUndefined();

    // 2. Explicit object_array WITH itemFields -> preserves all fields without 4/6/8 truncation
    const explicitConstraint = buildJsonSchemaConstraint([
      {
        name: 'rows',
        type: 'object_array',
        description: 'Table rows',
        itemFields: Array.from({ length: 10 }, (_, idx) => ({
          name: `col_${idx}`,
          type: 'string' as const,
          description: `Column ${idx}`,
        })),
      },
    ]) as {
      properties: { rows: { items: { properties: Record<string, unknown> } } };
    };
    expect(Object.keys(explicitConstraint.properties.rows.items.properties)).toHaveLength(10);

    // 3. Direct Chrome window.LanguageModel multimodal call passes expectedInputs:[text, image] with ZERO hardcoded languages:['en']
    const createSpy = vi.fn().mockResolvedValue({
      prompt: vi.fn().mockResolvedValue(
        JSON.stringify({
          messages: [{ author: 'Savas', text: 'Yayin harika gidiyor', intent: 'feedback' }],
        })
      ),
      destroy: vi.fn(),
    });
    (globalThis as Record<string, unknown>).LanguageModel = {
      availability: vi.fn().mockResolvedValue('available'),
      create: createSpy,
    };

    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(new Uint8Array([137, 80, 78, 71]), { headers: { 'Content-Type': 'image/png' } })
    ) as unknown as typeof fetch;

    try {
      const streamRes = await runNanoTask<{
        messages: Array<{ author: string; text: string; intent: string }>;
      }>(
        streamTask,
        {
          text: 'Extract visible chat lines.',
          imageBase64:
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        },
        { cfg: parseFrontendEnv({ VITE_APP_NAME: 'PureBridgeOS' }) }
      );

      expect(streamRes.source).toBe('on_device');
      expect(streamRes.data.messages[0]).toEqual({
        author: 'Savas',
        text: 'Yayin harika gidiyor',
        intent: 'feedback',
      });
      const createOpts = createSpy.mock.calls[0][0];
      expect(createOpts.expectedInputs).toEqual([{ type: 'text' }, { type: 'image' }]);
      expect(JSON.stringify(createOpts)).not.toContain('"languages"');

      // 4. Ad-hoc runtime prompt (window.os.ai.prompt) works with custom schema or free text
      (globalThis as Record<string, unknown>).LanguageModel = {
        availability: vi.fn().mockResolvedValue('available'),
        create: vi.fn().mockResolvedValue({
          prompt: vi.fn().mockResolvedValue('Serbest metin ozeti tamamlandi.'),
          destroy: vi.fn(),
        }),
      };
      const adHocRes = await runAdHocNanoPrompt<{ text: string }>(
        { systemPrompt: 'Ozetle.', text: 'Uzun toplanti notlari...' },
        { cfg: parseFrontendEnv({ VITE_APP_NAME: 'PureBridgeOS' }) }
      );
      expect(adHocRes.data.text).toBe('Serbest metin ozeti tamamlandi.');

      // 5. T-67: Custom runtime responseSchema in runAdHocNanoPrompt is injected into cloud fallback systemInstruction!
      delete (globalThis as Record<string, unknown>).LanguageModel;
      localStorage.setItem('gadgetos:auth_token:v1', 'gos_test_vip_schema_fallback');
      localStorage.setItem(
        'gadgetos:offline_user:v1',
        JSON.stringify({
          id: 'usr_judge_schema',
          username: null,
          role: 'judge',
          email: null,
          displayName: 'Judge VIP',
          createdAt: new Date().toISOString(),
        })
      );
      const cloudFallbackSpy = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              jobId: 'job_custom_schema_1',
              status: 'succeeded',
              assignedModelId: 'gemini-3.5-flash-lite',
              stageMessage: 'Completed',
              result: {
                text: JSON.stringify({ author: 'Zeynep', score: 98 }),
                modelUsed: 'gemini-3.5-flash-lite',
                usage: {
                  promptTokens: 30,
                  completionTokens: 15,
                  creditsCharged: 0.5,
                  walletAfter: {
                    userId: 'usr_judge_schema',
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
      globalThis.fetch = cloudFallbackSpy as unknown as typeof fetch;

      const customSchema = {
        type: 'object',
        properties: { author: { type: 'string' }, score: { type: 'number' } },
        required: ['author', 'score'],
      };
      const cloudSchemaRes = await runAdHocNanoPrompt<{ author: string; score: number }>(
        {
          systemPrompt: 'Score this comment.',
          text: 'Zeynep: Super yayin!',
          responseSchema: customSchema,
        },
        { cfg: parseFrontendEnv({ VITE_APP_NAME: 'PureBridgeOS' }) }
      );
      expect(cloudSchemaRes.source).toBe('in_cloud_fallback');
      expect(cloudSchemaRes.data).toEqual({ author: 'Zeynep', score: 98 });
      const sentCloudPayload = JSON.parse(
        String((cloudFallbackSpy.mock.calls[0][1] as RequestInit).body)
      );
      expect(sentCloudPayload.systemInstruction).toContain(JSON.stringify(customSchema));
      localStorage.removeItem('gadgetos:auth_token:v1');
      localStorage.removeItem('gadgetos:offline_user:v1');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('pools specialist Nano sessions via session.clone(), detects systemPrompt/modality changes, evicts LRU beyond 4 sessions, and teaches Multi-Nano Playbook', async () => {
    clearNanoSessionPool();
    const baseDestroys: string[] = [];
    const cloneDestroys: number[] = [];
    let createCount = 0;
    let cloneCount = 0;

    (globalThis as Record<string, unknown>).LanguageModel = {
      availability: vi.fn().mockResolvedValue('available'),
      create: vi.fn().mockImplementation(async (opts: { initialPrompts?: Array<{ content?: string | Array<{ value?: string }> }> }) => {
        createCount += 1;
        const rawSys = opts.initialPrompts?.[0]?.content;
        const sysLabel = typeof rawSys === 'string' ? rawSys : (rawSys?.[0]?.value ?? `sys_${createCount}`);
        return {
          clone: vi.fn().mockImplementation(async () => {
            const cid = ++cloneCount;
            return {
              prompt: vi.fn().mockResolvedValue(JSON.stringify({ handledBy: sysLabel, cloneId: cid })),
              destroy: vi.fn(() => cloneDestroys.push(cid)),
            };
          }),
          prompt: vi.fn(),
          destroy: vi.fn(() => baseDestroys.push(sysLabel)),
        };
      }),
    };

    const unconfiguredEnv = parseFrontendEnv({ VITE_APP_NAME: 'PoolOS' });

    // 1. Specialist 1 (OCR Reader) called 3 times -> create() runs ONCE, clone() runs 3 times, all 3 clones destroyed immediately!
    for (let frame = 1; frame <= 3; frame += 1) {
      const r = await runAdHocNanoPrompt<{ handledBy: string; cloneId: number }>(
        { systemPrompt: 'Specialist OCR Reader', text: `Frame ${frame}` },
        { cfg: unconfiguredEnv }
      );
      expect(r.data.handledBy).toBe('Specialist OCR Reader');
    }
    expect(createCount).toBe(1);
    expect(cloneCount).toBe(3);
    expect(cloneDestroys).toHaveLength(3);
    expect(baseDestroys).toHaveLength(0);

    // 2. Specialist 2 (Sentiment Judge) has a different systemPrompt -> immediately detected and given its own warm session!
    const sentRes = await runAdHocNanoPrompt<{ handledBy: string }>(
      { systemPrompt: 'Specialist Sentiment Judge', text: 'Harika yayin!' },
      { cfg: unconfiguredEnv }
    );
    expect(sentRes.data.handledBy).toBe('Specialist Sentiment Judge');
    expect(createCount).toBe(2);
    expect(getNanoSessionPoolStats().size).toBe(2);

    // 3. Adding 3 more distinct specialist prompts (total 5 > MAX_WARM_SESSIONS=4) evicts & destroys the oldest ('Specialist OCR Reader')!
    for (const extra of ['Specialist 3', 'Specialist 4', 'Specialist 5']) {
      await runAdHocNanoPrompt({ systemPrompt: extra, text: 'Item' }, { cfg: unconfiguredEnv });
    }
    expect(getNanoSessionPoolStats().size).toBe(4);
    expect(baseDestroys).toEqual(['Specialist OCR Reader']);

    // 4. Verify Architect Playbook teaches both single-task simplicity AND Producer->Consumer / Map-Reduce Multi-Nano patterns + UI kit
    const archPrompt = buildArchitectSystemPrompt(unconfiguredEnv, '');
    expect(archPrompt).toContain('Match AI Architecture to Problem Complexity');
    expect(archPrompt).toContain('Pattern A (Producer -> JS Filter -> Specialist Consumer)');
    expect(archPrompt).toContain('Pattern B (Chunked Map-Reduce Loop)');
    expect(archPrompt).toContain('window.os.ai.onStats');
    expect(archPrompt).toContain('window.os.ui.icon');
    expect(archPrompt).toContain('.os-app-shell');
    expect(archPrompt).toContain('.os-pipeline');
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

  it('prioritizes window.LanguageModel BEFORE Firebase Cloud even when Firebase keys are configured, and probes multimodal vision availability accurately', async () => {
    // Production regression guard: TEST_ENV has full VITE_FIREBASE_API_KEY + PROJECT_ID + APP_ID.
    // When Chrome window.LanguageModel is available, it MUST run locally ($0, 0 network calls) instead of leaking to Firebase Cloud!
    const origFetch = globalThis.fetch;
    const networkSpy = vi.fn().mockRejectedValue(new Error('Network must NOT be called when local Nano is ready'));
    globalThis.fetch = networkSpy as unknown as typeof fetch;

    const availabilityMock = vi.fn().mockImplementation(async (opts?: { expectedInputs?: Array<{ type: string }> }) => {
      const wantsImage = opts?.expectedInputs?.some((i) => i.type === 'image');
      return wantsImage ? 'unavailable' : 'available';
    });
    const localPromptSpy = vi.fn().mockResolvedValue(
      JSON.stringify({ risk: 'SAFE', explanation: '100% local via Priority 1 LanguageModel.' })
    );
    (globalThis as Record<string, unknown>).LanguageModel = {
      availability: availabilityMock,
      create: vi.fn().mockResolvedValue({
        prompt: localPromptSpy,
        destroy: vi.fn(),
      }),
    };

    try {
      const textAvail = await aiModuleExports.probeLocalNanoAvailability({ needsVision: false });
      const visionAvail = await aiModuleExports.probeLocalNanoAvailability({ needsVision: true });
      expect(textAvail).toBe('available');
      expect(visionAvail).toBe('unavailable');

      const res = await runNanoTask<{ risk: string; explanation: string }>(
        sampleNanoTask,
        { text: 'Check Priority 1 local execution with Firebase keys present.' },
        { cfg: TEST_ENV }
      );
      expect(res.source).toBe('on_device');
      expect(res.modelUsed).toBe('gemini-nano');
      expect(res.data.explanation).toContain('Priority 1 LanguageModel');
      expect(localPromptSpy).toHaveBeenCalledTimes(1);
      expect(networkSpy).not.toHaveBeenCalled();

      // When Chrome has LanguageModel for text, but Multimodal Vision flag is OFF ('unavailable'),
      // an image Nano call MUST NOT secretly call Cloud Gemini — it must throw LocalNanoSetupRequiredError!
      await expect(
        runNanoTask(
          sampleNanoTask,
          {
            text: 'Analyze meal calories',
            imageBase64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
          },
          { cfg: TEST_ENV }
        )
      ).rejects.toThrow(/Multimodal Gemini Nano Vision flag/i);
      expect(networkSpy).not.toHaveBeenCalled();

      // When Chrome's constrained decoder throws NotSupportedError on responseConstraint,
      // it MUST stay on Local Gemini Nano using prompt-level JSON instructions (0 cloud leak)!
      let callAttempt = 0;
      (globalThis as Record<string, unknown>).LanguageModel = {
        availability: vi.fn().mockResolvedValue('available'),
        create: vi.fn().mockResolvedValue({
          prompt: vi.fn().mockImplementation(async (_msg: unknown, opts?: { responseConstraint?: object }) => {
            callAttempt += 1;
            if (opts?.responseConstraint) {
              const err = new Error('Schema keyword unsupported');
              err.name = 'NotSupportedError';
              throw err;
            }
            return JSON.stringify({ risk: 'WATCH', explanation: 'Stayed 100% on local Nano!' });
          }),
          destroy: vi.fn(),
        }),
      };

      const retryRes = await runNanoTask<{ risk: string; explanation: string }>(
        sampleNanoTask,
        { text: 'Clause with complex schema' },
        { cfg: TEST_ENV }
      );
      expect(callAttempt).toBe(2);
      expect(retryRes.source).toBe('on_device');
      expect(retryRes.modelUsed).toBe('gemini-nano');
      expect(retryRes.data.explanation).toBe('Stayed 100% on local Nano!');
      expect(networkSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('guards against sidebar-less .os-app-shell 210px squishing and catches truncated <script> / JS SyntaxError in compileGadgetWithMaster', async () => {
    const { GADGET_UI_COMPONENTS_CSS } = await import('../../runtime/gadgetUiComponentsCss');
    expect(GADGET_UI_COMPONENTS_CSS).toContain('.os-app-shell:not(:has(> .os-sidebar))');

    // Exact reproduction of quote-escape premature EOF truncation ("... ? 'Click ")
    const truncatedHtml =
      '<div class="os-app-shell"><div class="os-workbench">Board</div></div><script>(async () => { const msg = mode === \'aivsai\' ? \'Click ';
    const checkBroken = aiModuleExports.validateGadgetHtmlIntegrity(truncatedHtml);
    expect(checkBroken.valid).toBe(false);
    expect(checkBroken.reason).toContain('Unclosed <script> block');

    // Closed <script> tag with syntax error inside
    const syntaxBrokenHtml =
      '<div class="os-app-shell"><div class="os-workbench">Board</div></div><script>(async () => { const msg = \'Click </script>';
    const checkSyntax = aiModuleExports.validateGadgetHtmlIntegrity(syntaxBrokenHtml);
    expect(checkSyntax.valid).toBe(false);
    expect(checkSyntax.reason).toContain('SyntaxError');

    // Undeclared Nano task ID called in <script>
    const undeclaredTaskHtml =
      '<div>App</div><script>(async () => { await window.os.ai.nano(\'ghost_task\', { text: \'hi\' }); })();</script>';
    const checkUndeclared = aiModuleExports.validateGadgetHtmlIntegrity(undeclaredTaskHtml, [sampleNanoTask]);
    expect(checkUndeclared.valid).toBe(false);
    expect(checkUndeclared.reason).toContain('ghost_task');

    // Auto-repair pass: Attempt 1 returns truncated <script>, Attempt 2 returns valid closed <script>
    let compileAttempts = 0;
    const seenPrompts: string[] = [];
    setModelProviderForTesting({
      getModel() {
        return {
          generateContent: vi.fn().mockImplementation(async (req: unknown) => {
            compileAttempts += 1;
            seenPrompts.push(JSON.stringify(req));
            const htmlOut =
              compileAttempts === 1
                ? truncatedHtml
                : '<div class="os-app-shell no-sidebar"><div class="os-workbench">Board</div></div><script>(async () => { const ok = true; return ok; })();</script>';
            return {
              response: {
                text: () =>
                  JSON.stringify({
                    title: 'Arena Studio',
                    subtitle: 'Tactical local board',
                    slug: 'arena-studio',
                    iconName: 'Play',
                    nanoTasks: [],
                    architectSummary: {
                      deterministicJs: 'State',
                      taughtToNano: 'Moves',
                      reservedForMaster: 'None',
                    },
                    htmlCode: htmlOut,
                  }),
              },
            };
          }),
        } as unknown as GenerativeModel;
      },
    });

    const repaired = await compileGadgetWithMaster('Build arena studio', { cfg: TEST_ENV });
    expect(compileAttempts).toBe(2);
    expect(seenPrompts[1]).toContain('DETERMINISTIC GADGET LINTER REJECTED');
    expect(repaired.gadget.htmlCode).toContain('</script>');
  });

  it('executes 2-Stage Blueprint -> Raw Unescaped HTML compilation, preserves v1 declaredTools & nanoTasks on v2, and enforces lintGadgetHtml + Anti-Fake-AI rules', async () => {
    const sysPrompt = buildArchitectSystemPrompt(TEST_ENV, '');
    expect(sysPrompt).toContain('STRICT ANTI-FAKE-AI RULE');
    expect(sysPrompt).toContain('createAgent');
    expect(sysPrompt).toContain('mapChunks');
    expect(sysPrompt).toContain('validate');

    // Verify lintGadgetHtml catches unknown window.os methods and fake $0.01 cloud cost literals
    const badSdkLint = aiModuleExports.lintGadgetHtml(
      '<div>App</div><script>window.os.storage.save("k", 1); const lbl = ok ? "$0.00" : "$0.01";</script>'
    );
    expect(badSdkLint.valid).toBe(false);
    expect(badSdkLint.blockingIssues.map((i) => i.rule)).toContain('unknown-os-member');
    expect(badSdkLint.blockingIssues.map((i) => i.rule)).toContain('fake-cost-literal');

    // Existing v1 Gadget with declaredTools + x_striker Nano specialist
    const existingV1: aiModuleExports.GadgetSpec = {
      id: 'gad_duel_v1',
      slug: 'duel-arena',
      title: 'Duel Arena',
      subtitle: 'v1 arena',
      iconName: 'Play',
      version: 1,
      windowSize: { width: 680, height: 580 },
      nanoTasks: [
        {
          id: 'x_striker',
          label: 'X Striker',
          modality: 'text',
          instruction: 'Aggressive X player.',
          fields: [{ name: 'moveIndex', type: 'integer', description: '0..8', required: true }],
        },
      ],
      masterTasks: [],
      declaredTools: [
        {
          name: 'duel.reset',
          description: 'Reset board',
          actionName: 'reset',
          inputSchema: {},
        },
      ],
      architectSummary: {
        deterministicJs: 'Board validation',
        taughtToNano: 'X Striker',
        reservedForMaster: 'None',
      },
      htmlCode: '<div class="os-app-shell no-sidebar">v1</div>',
    };

    const stageConfigs: Array<Record<string, unknown>> = [];
    let callNum = 0;
    setModelProviderForTesting({
      getModel(params) {
        const hp = params as HybridParams;
        stageConfigs.push((hp.inCloudParams?.generationConfig ?? {}) as Record<string, unknown>);
        return {
          generateContent: vi.fn().mockImplementation(async () => {
            callNum += 1;
            if (callNum === 1) {
              // Stage 1: Blueprint JSON ONLY (no htmlCode! Omits v1 x_striker & duel.reset to test preservation!)
              return {
                response: {
                  text: () =>
                    JSON.stringify({
                      title: 'Duel Arena Pro',
                      subtitle: 'X Striker vs O Defender',
                      slug: 'duel-arena',
                      iconName: 'Play',
                      windowWidth: 720,
                      windowHeight: 620,
                      nanoTasks: [
                        {
                          id: 'o_defender',
                          label: 'O Defender',
                          modality: 'text',
                          instruction: 'Defensive O player.',
                          fields: [{ name: 'moveIndex', type: 'integer', description: '0..8', required: true }],
                        },
                      ],
                      declaredTools: [],
                      architectSummary: {
                        deterministicJs: 'Turn engine',
                        taughtToNano: 'Dual specialists',
                        reservedForMaster: 'None',
                      },
                    }),
                },
              };
            }
            if (callNum === 2) {
              // Stage 2 Attempt 1: Contains forbidden fake '$0.01' literal -> rejected by lintGadgetHtml!
              return {
                response: {
                  text: () =>
                    '```html\n<div class="os-app-shell no-sidebar">Duel</div><script>const bad = isDev ? "$0.00" : "$0.01";</script>\n```',
                },
              };
            }
            // Stage 2 Repair Attempt: Raw HTML with unescaped double quotes inside JS ("Start AI Match") + honest data-os-telemetry!
            return {
              response: {
                text: () =>
                  '```html\n<div class="os-app-shell no-sidebar"><div class="os-duel-bar"><div class="os-agent-card" data-active="true"><div class="os-agent-role">X</div><div class="os-agent-thought">Ready</div></div></div><div class="os-board-grid"><button class="os-board-cell"></button></div><div class="os-statusbar"><span data-os-telemetry>AI Ready</span></div></div><script>(async () => { const hint = \'Click "Start AI Match" to begin\'; const agentX = window.os.ai.createAgent(\'x_striker\', { memoryTurns: 6 }); const agentO = window.os.ai.createAgent(\'o_defender\', { memoryTurns: 6 }); window.os.tools.onAction(\'reset\', async () => ({ hint, x: agentX.taskId, o: agentO.taskId })); })();</script>\n```',
              },
            };
          }),
        } as unknown as GenerativeModel;
      },
    });

    const v2 = await compileGadgetWithMaster('Add O Defender AI vs AI mode', {
      currentGadget: existingV1,
      cfg: TEST_ENV,
    });

    expect(callNum).toBe(3);
    // Stage 1 used JSON responseMimeType; Stage 2 used raw text (no responseMimeType!)
    expect(stageConfigs[0].responseMimeType).toBe('application/json');
    expect(stageConfigs[1].responseMimeType).toBeUndefined();
    // Preserved BOTH x_striker (from v1) AND o_defender (from v2) + preserved duel.reset declaredTool!
    expect(v2.gadget.version).toBe(2);
    expect(v2.gadget.nanoTasks.map((t) => t.id)).toEqual(['o_defender', 'x_striker']);
    expect(v2.gadget.declaredTools.map((t) => t.name)).toEqual(['duel.reset']);
    // Preserved unescaped double quotes inside JS intact!
    expect(v2.gadget.htmlCode).toContain('Click "Start AI Match" to begin');
    expect(v2.gadget.htmlCode).toContain('data-os-telemetry');

    // Also verify lintGadgetHtml blocks unexecuted ${window.os.ui.icon(...)} in static HTML while allowing data-os-icon & <script> usage
    const badStaticIcon = lintGadgetHtml(
      '<div class="os-app-shell"><button>${window.os.ui.icon("sliders", 16)} Audit Workbench</button></div><script>const ok = 1;</script>'
    );
    expect(badStaticIcon.valid).toBe(false);
    expect(badStaticIcon.blockingIssues.some((i) => i.rule === 'unescaped-js-template-in-html')).toBe(true);

    const goodIconHtml = lintGadgetHtml(
      '<div class="os-app-shell"><button><span data-os-icon="sliders" data-os-size="16"></span> Audit Workbench</button></div><script>const dyn = `${window.os.ui.icon("play", 14)} Run`; window.os.ui.bindIcons();</script>'
    );
    expect(goodIconHtml.valid).toBe(true);
  });
});
