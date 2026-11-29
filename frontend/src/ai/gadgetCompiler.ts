import { InferenceMode } from 'firebase/ai';
import { assertActiveGeminiModel, type FrontendEnv } from '../config/env';
import { getEffectiveEnv } from '../config/runtimeKeys';
import { executeHybridCloudGeneration } from './cloudBridge';
import {
  GadgetCompilationIntegrityError,
  validateGadgetHtmlIntegrity,
} from './gadgetIntegrityValidator';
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

export { GadgetCompilationIntegrityError, validateGadgetHtmlIntegrity };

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

type RawCompiledTool = Omit<DeclaredToolSpec, 'inputSchema'> & {
  inputSchema?: DeclaredToolSpec['inputSchema'];
  parameters?: Array<{
    name: string;
    type: 'string' | 'number' | 'integer' | 'boolean';
    description: string;
    required?: boolean;
  }>;
};

interface RawCompiledGadgetPayload {
  title: string;
  subtitle: string;
  slug: string;
  iconName: string;
  windowWidth?: number;
  windowHeight?: number;
  nanoTasks: NanoTaskSpec[];
  masterTasks?: MasterTaskSpec[];
  declaredTools?: RawCompiledTool[];
  synthesizedGlobalTools?: RawCompiledTool[];
  inboxSchema?: GadgetSchemaField[];
  outboxSchema?: GadgetSchemaField[];
  architectSummary: GadgetSpec['architectSummary'];
  htmlCode: string;
}

function normalizeCompiledTool(dt: RawCompiledTool): DeclaredToolSpec {
  const inputSchema: DeclaredToolSpec['inputSchema'] = { ...(dt.inputSchema ?? {}) };
  for (const param of dt.parameters ?? []) {
    if (param?.name && !inputSchema[param.name]) {
      inputSchema[param.name] = {
        type: param.type || 'string',
        description: param.description || param.name,
        required: param.required !== false,
      };
    }
  }
  return {
    name: dt.name,
    description: dt.description,
    actionName: dt.actionName,
    inputSchema,
    jsImplementation: dt.jsImplementation,
  };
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
  const responseJsonSchema = JSON.parse(JSON.stringify(responseSchema)) as Record<string, unknown>;

  const runCompilerAttempt = async (effectivePrompt: string): Promise<RawCompiledGadgetPayload> => {
    const cloudRes = await executeHybridCloudGeneration({
      taskType: 'compile_gadget',
      prompt: effectivePrompt,
      systemInstruction,
      responseJsonSchema,
      gadgetId: options.currentGadget?.id,
      cfg,
      buildFirebaseParams: (modelId) => ({
        mode: InferenceMode.ONLY_IN_CLOUD,
        inCloudParams: {
          model: modelId,
          systemInstruction,
          generationConfig: {
            maxOutputTokens: 65536,
            responseMimeType: 'application/json',
            responseSchema,
          },
        },
      }),
    });

    return JSON.parse(stripJsonCodeFences(cloudRes.text)) as RawCompiledGadgetPayload;
  };

  const startedAt = performance.now();
  let raw = await runCompilerAttempt(trimmedPrompt);
  let integrity = validateGadgetHtmlIntegrity(raw.htmlCode, raw.nanoTasks, raw.masterTasks);

  if (!integrity.valid) {
    const repairPrompt = [
      trimmedPrompt,
      '',
      `COMPILER INTEGRITY CHECK FAILED ON PREVIOUS ATTEMPT: ${integrity.reason}`,
      'Regenerate the complete GadgetSpec JSON with 100% syntactically valid JavaScript, properly closed <script></script> and <style></style> tags, and single quotes or backticks inside JavaScript so double quotes never prematurely close the htmlCode JSON string.',
    ].join('\n');

    raw = await runCompilerAttempt(repairPrompt);
    integrity = validateGadgetHtmlIntegrity(raw.htmlCode, raw.nanoTasks, raw.masterTasks);
    if (!integrity.valid) {
      throw new GadgetCompilationIntegrityError(
        `Compiled Gadget failed code integrity check: ${integrity.reason}`
      );
    }
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
  const normalizedDeclaredTools: DeclaredToolSpec[] = (raw.declaredTools ?? []).map(
    normalizeCompiledTool
  );
  const synthesizedGlobalTools: DeclaredToolSpec[] = (raw.synthesizedGlobalTools ?? []).map(
    normalizeCompiledTool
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
      width: Math.min(1440, Math.max(360, raw.windowWidth ?? 760)),
      height: Math.min(1000, Math.max(300, raw.windowHeight ?? 560)),
    },
    nanoTasks: raw.nanoTasks ?? [],
    masterTasks: raw.masterTasks ?? [],
    declaredTools: normalizedDeclaredTools,
    ...(raw.inboxSchema?.length ? { inboxSchema: raw.inboxSchema } : {}),
    ...(raw.outboxSchema?.length ? { outboxSchema: raw.outboxSchema } : {}),
    architectSummary: raw.architectSummary,
    htmlCode: raw.htmlCode,
  };

  return { gadget, synthesizedGlobalTools, latencyMs };
}
