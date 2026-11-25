import { InferenceMode, ThinkingLevel } from 'firebase/ai';
import { assertActiveGeminiModel, type FrontendEnv } from '../config/env';
import { getEffectiveEnv } from '../config/runtimeKeys';
import { executeHybridCloudGeneration } from './cloudBridge';
import type {
  DeclaredToolSpec,
  GadgetSchemaField,
  GadgetSpec,
  MasterTaskSpec,
  NanoTaskSpec,
} from './gadgetSpec';
import { stripJsonCodeFences } from './localNanoRuntime';
import { buildArchitectSystemPrompt } from './prompts';
import { buildMasterCompilerSchema } from './schemaBuilder';

export interface CompileGadgetOptions {
  currentGadget?: GadgetSpec;
  registeredTools?: Array<{ name: string; description: string }>;
  cfg?: FrontendEnv;
}

export interface CompileGadgetResult {
  gadget: GadgetSpec;
  synthesizedGlobalTools: DeclaredToolSpec[];
  latencyMs: number;
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Prunes unreferenced array/object_array schema fields when htmlCode explicitly reads
 * sibling fields by name, preventing obsolete v1 schema bloat from slowing 3B Nano runs.
 */
export function pruneDeadNanoTaskFields(
  nanoTasks: NanoTaskSpec[],
  htmlCode: string,
  maxFields: number
): NanoTaskSpec[] {
  return nanoTasks.map((nt) => {
    const bounded = (nt.fields ?? []).slice(0, maxFields);
    if (bounded.length <= 1 || !htmlCode.trim()) {
      return { ...nt, fields: bounded };
    }
    const referencedFlags = bounded.map((f) =>
      new RegExp(`\\b${escapeRegExp(f.name)}\\b`).test(htmlCode)
    );
    const hasExplicitFieldAccess = referencedFlags.some(Boolean);
    if (!hasExplicitFieldAccess) {
      return { ...nt, fields: bounded };
    }
    const pruned = bounded.filter((field, idx) => {
      if (referencedFlags[idx]) return true;
      if (field.type === 'object_array' || field.type === 'string_array') {
        return false;
      }
      return true;
    });
    return {
      ...nt,
      fields: pruned.length > 0 ? pruned : bounded.slice(0, 1),
    };
  });
}

export async function compileGadgetWithMaster(
  userPrompt: string,
  options: CompileGadgetOptions = {}
): Promise<CompileGadgetResult> {
  const cfg = options.cfg ?? getEffectiveEnv();
  assertActiveGeminiModel(cfg.architectModel, 'VITE_ARCHITECT_MODEL');

  const trimmedPrompt = userPrompt.trim();
  if (!trimmedPrompt) {
    throw new Error('Prompt must not be empty.');
  }

  const toolsSummary = (options.registeredTools ?? [])
    .map((t) => `- ${t.name}: ${t.description}`)
    .join('\n');

  const systemInstruction = buildArchitectSystemPrompt(cfg, toolsSummary, options.currentGadget);
  const responseSchema = buildMasterCompilerSchema();

  const startedAt = performance.now();
  const cloudRes = await executeHybridCloudGeneration({
    taskType: 'compile_gadget',
    prompt: trimmedPrompt,
    systemInstruction,
    responseJsonSchema: JSON.parse(JSON.stringify(responseSchema)) as Record<string, unknown>,
    gadgetId: options.currentGadget?.id,
    cfg,
    buildFirebaseParams: (modelId) => ({
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: {
        model: modelId,
        systemInstruction,
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema,
          thinkingConfig: {
            thinkingLevel: modelId.includes('lite') ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
          },
        },
      },
    }),
  });

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
  const raw = JSON.parse(stripJsonCodeFences(cloudRes.text)) as {
    title: string;
    subtitle: string;
    slug: string;
    iconName: string;
    windowWidth?: number;
    windowHeight?: number;
    nanoTasks: NanoTaskSpec[];
    masterTasks?: MasterTaskSpec[];
    declaredTools?: Array<
      Omit<DeclaredToolSpec, 'inputSchema'> & { inputSchema?: DeclaredToolSpec['inputSchema'] }
    >;
    synthesizedGlobalTools?: Array<
      Omit<DeclaredToolSpec, 'inputSchema'> & { inputSchema?: DeclaredToolSpec['inputSchema'] }
    >;
    inboxSchema?: GadgetSchemaField[];
    outboxSchema?: GadgetSchemaField[];
    architectSummary: GadgetSpec['architectSummary'];
    htmlCode: string;
  };

  const normalizedNanoTasks: NanoTaskSpec[] = pruneDeadNanoTaskFields(
    raw.nanoTasks ?? [],
    raw.htmlCode ?? '',
    cfg.maxNanoSchemaFields
  );

  const normalizedDeclaredTools: DeclaredToolSpec[] = (raw.declaredTools ?? []).map((dt) => ({
    name: dt.name,
    description: dt.description,
    actionName: dt.actionName,
    inputSchema: dt.inputSchema ?? {},
    jsImplementation: dt.jsImplementation,
  }));

  const synthesizedGlobalTools: DeclaredToolSpec[] = (raw.synthesizedGlobalTools ?? []).map(
    (gt) => ({
      name: gt.name,
      description: gt.description,
      actionName: gt.actionName,
      inputSchema: gt.inputSchema ?? {},
      jsImplementation: gt.jsImplementation,
    })
  );

  const gadget: GadgetSpec = {
    id: options.currentGadget?.id ?? `gad_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    slug:
      raw.slug ||
      raw.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, ''),
    title: raw.title,
    subtitle: raw.subtitle,
    iconName: raw.iconName || 'Box',
    version: options.currentGadget ? options.currentGadget.version + 1 : 1,
    windowSize: {
      width: Math.min(960, Math.max(460, raw.windowWidth ?? 680)),
      height: Math.min(760, Math.max(380, raw.windowHeight ?? 520)),
    },
    nanoTasks: normalizedNanoTasks,
    masterTasks: raw.masterTasks ?? [],
    declaredTools: normalizedDeclaredTools,
    ...(raw.inboxSchema?.length
      ? { inboxSchema: raw.inboxSchema.slice(0, cfg.maxNanoSchemaFields) }
      : {}),
    ...(raw.outboxSchema?.length
      ? { outboxSchema: raw.outboxSchema.slice(0, cfg.maxNanoSchemaFields) }
      : {}),
    architectSummary: raw.architectSummary,
    htmlCode: raw.htmlCode,
  };

  return { gadget, synthesizedGlobalTools, latencyMs };
}
