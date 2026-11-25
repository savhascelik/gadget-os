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

  it('rejects unsupported image MIME types for inlineData', () => {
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

    // Case 2: htmlCode passes generic res.data without naming specific fields -> nothing pruned!
    const preserved = pruneDeadNanoTaskFields(
      rawTasks,
      '<script>window.os.bus.emit("lesson.ready", res.data);</script>',
      6
    );
    expect(preserved[0].fields).toHaveLength(3);

    // Case 3: JSON schema constraint bounds maxItems=5 and <=4 itemFields for 3B SLM speed
    const constraint = buildJsonSchemaConstraint(rawTasks[0].fields, { maxFields: 6 }) as {
      properties: Record<string, { maxItems?: number; items?: { properties?: Record<string, unknown> } }>;
    };
    expect(constraint.properties.unusedLegacyActivities.maxItems).toBe(5);
    expect(
      Object.keys(constraint.properties.unusedLegacyActivities.items?.properties ?? {})
    ).toHaveLength(4);
  });
});
