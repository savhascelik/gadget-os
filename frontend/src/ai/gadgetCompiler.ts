import { InferenceMode } from 'firebase/ai';
import { assertActiveGeminiModel, type FrontendEnv } from '../config/env';
import { getEffectiveEnv } from '../config/runtimeKeys';
import { executeHybridCloudGeneration } from './cloudBridge';
import { lintGadgetHtml, stripHtmlCodeFences } from './gadgetHtmlLinter';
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
import {
  buildArchitectStudioCodePrompt,
  buildArchitectSystemPrompt,
  type BlueprintPromptContext,
} from './prompts';
import { buildMasterBlueprintSchema } from './schemaBuilder';

export { GadgetCompilationIntegrityError, lintGadgetHtml, validateGadgetHtmlIntegrity };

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

interface RawBlueprintPayload {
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
  htmlCode?: string;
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

function mergeTasksPreservingExisting<T extends { id: string }>(
  incoming: T[] | undefined,
  existing: T[] | undefined
): T[] {
  const next = [...(incoming ?? [])];
  if (!existing || existing.length === 0) return next;
  const seen = new Set(next.map((item) => item.id));
  for (const prev of existing) {
    if (prev?.id && !seen.has(prev.id)) {
      next.push(prev);
      seen.add(prev.id);
    }
  }
  return next;
}

function mergeDeclaredToolsPreservingExisting(
  incoming: DeclaredToolSpec[],
  existing: DeclaredToolSpec[] | undefined
): DeclaredToolSpec[] {
  const next = [...incoming];
  if (!existing || existing.length === 0) return next;
  const seenNames = new Set(next.map((t) => t.name));
  const seenActions = new Set(next.map((t) => t.actionName));
  for (const prev of existing) {
    if (!seenNames.has(prev.name) && !seenActions.has(prev.actionName)) {
      next.push(prev);
      seenNames.add(prev.name);
      seenActions.add(prev.actionName);
    }
  }
  return next;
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

  const blueprintSystemInstruction = buildArchitectSystemPrompt(
    cfg,
    toolsSummary,
    options.currentGadget
  );
  const blueprintSchema = buildMasterBlueprintSchema();
  const blueprintJsonSchema = JSON.parse(JSON.stringify(blueprintSchema)) as Record<string, unknown>;

  const startedAt = performance.now();

  // STAGE 1: Pure Architectural & Multi-Nano Blueprint (small structured JSON — ZERO HTML escaping!)
  const stage1Res = await executeHybridCloudGeneration({
    taskType: 'compile_gadget',
    prompt: trimmedPrompt,
    systemInstruction: blueprintSystemInstruction,
    responseJsonSchema: blueprintJsonSchema,
    gadgetId: options.currentGadget?.id,
    cfg,
    buildFirebaseParams: (modelId) => ({
      mode: InferenceMode.ONLY_IN_CLOUD,
      inCloudParams: {
        model: modelId,
        systemInstruction: blueprintSystemInstruction,
        generationConfig: {
          maxOutputTokens: 16384,
          responseMimeType: 'application/json',
          responseSchema: blueprintSchema,
        },
      },
    }),
  });

  const rawBlueprint = JSON.parse(stripJsonCodeFences(stage1Res.text)) as RawBlueprintPayload;
  const prev = options.currentGadget;

  const mergedNanoTasks = mergeTasksPreservingExisting(rawBlueprint.nanoTasks, prev?.nanoTasks);
  const mergedMasterTasks = mergeTasksPreservingExisting(
    rawBlueprint.masterTasks,
    prev?.masterTasks
  );
  const mergedDeclaredTools = mergeDeclaredToolsPreservingExisting(
    (rawBlueprint.declaredTools ?? []).map(normalizeCompiledTool),
    prev?.declaredTools
  );
  const synthesizedGlobalTools = (rawBlueprint.synthesizedGlobalTools ?? []).map(
    normalizeCompiledTool
  );
  const mergedInboxSchema = rawBlueprint.inboxSchema?.length
    ? rawBlueprint.inboxSchema
    : prev?.inboxSchema;
  const mergedOutboxSchema = rawBlueprint.outboxSchema?.length
    ? rawBlueprint.outboxSchema
    : prev?.outboxSchema;

  const blueprintCtx: BlueprintPromptContext = {
    title: rawBlueprint.title,
    subtitle: rawBlueprint.subtitle,
    nanoTasks: mergedNanoTasks,
    masterTasks: mergedMasterTasks,
    declaredTools: mergedDeclaredTools,
    inboxSchema: mergedInboxSchema,
    outboxSchema: mergedOutboxSchema,
    architectSummary: rawBlueprint.architectSummary,
  };

  // STAGE 2: Raw Unescaped Studio HTML/CSS/JS Generation + Deterministic Linter
  const codeSystemInstruction = buildArchitectStudioCodePrompt(cfg, blueprintCtx, prev);
  const runStage2RawCode = async (codePrompt: string): Promise<string> => {
    const codeRes = await executeHybridCloudGeneration({
      taskType: 'compile_gadget_code',
      prompt: codePrompt,
      systemInstruction: codeSystemInstruction,
      gadgetId: prev?.id,
      cfg,
      buildFirebaseParams: (modelId) => ({
        mode: InferenceMode.ONLY_IN_CLOUD,
        inCloudParams: {
          model: modelId,
          systemInstruction: codeSystemInstruction,
          generationConfig: {
            maxOutputTokens: 65536,
          },
        },
      }),
    });
    const rawOut = stripHtmlCodeFences(codeRes.text);
    // If a legacy unit-test mock returned a JSON wrapper with htmlCode, unwrap it cleanly
    if (rawOut.startsWith('{')) {
      try {
        const parsedMock = JSON.parse(stripJsonCodeFences(rawOut)) as { htmlCode?: string };
        if (typeof parsedMock.htmlCode === 'string') {
          return stripHtmlCodeFences(parsedMock.htmlCode);
        }
      } catch {
        // Raw HTML starting with '{' (unlikely) — keep as raw
      }
    }
    return rawOut;
  };

  let htmlCode =
    typeof rawBlueprint.htmlCode === 'string' && rawBlueprint.htmlCode.trim()
      ? stripHtmlCodeFences(rawBlueprint.htmlCode)
      : await runStage2RawCode(trimmedPrompt);

  let lint = lintGadgetHtml(htmlCode, {
    nanoTasks: mergedNanoTasks,
    masterTasks: mergedMasterTasks,
    declaredTools: mergedDeclaredTools,
  });

  if (!lint.valid) {
    const allDiagnostics = lint.issues.map((i) => `- [${i.rule}] ${i.message}`).join('\n');
    const repairPrompt = [
      trimmedPrompt,
      '',
      'DETERMINISTIC GADGET LINTER REJECTED PREVIOUS HTML/JS OUTPUT:',
      allDiagnostics,
      '',
      'Output ONLY the complete, repaired raw HTML + <script> (NO JSON wrapper) with 100% valid JavaScript syntax, all <script></script> tags closed, exact declared nanoTasks/window.os SDK calls, and honest data-os-telemetry.',
    ].join('\n');

    htmlCode = await runStage2RawCode(repairPrompt);
    lint = lintGadgetHtml(htmlCode, {
      nanoTasks: mergedNanoTasks,
      masterTasks: mergedMasterTasks,
      declaredTools: mergedDeclaredTools,
    });

    if (!lint.valid) {
      throw new GadgetCompilationIntegrityError(
        `Compiled Gadget failed code integrity check: ${lint.blockingIssues.map((i) => i.message).join(' | ')}`
      );
    }
  }

  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
  const gadget: GadgetSpec = {
    id: prev?.id ?? `gad_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    slug:
      rawBlueprint.slug ||
      rawBlueprint.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, ''),
    title: rawBlueprint.title,
    subtitle: rawBlueprint.subtitle,
    iconName: rawBlueprint.iconName || 'Box',
    version: prev ? prev.version + 1 : 1,
    windowSize: {
      width: Math.min(1440, Math.max(360, rawBlueprint.windowWidth ?? prev?.windowSize.width ?? 760)),
      height: Math.min(
        1000,
        Math.max(300, rawBlueprint.windowHeight ?? prev?.windowSize.height ?? 560)
      ),
    },
    nanoTasks: mergedNanoTasks,
    masterTasks: mergedMasterTasks,
    declaredTools: mergedDeclaredTools,
    ...(mergedInboxSchema?.length ? { inboxSchema: mergedInboxSchema } : {}),
    ...(mergedOutboxSchema?.length ? { outboxSchema: mergedOutboxSchema } : {}),
    architectSummary: rawBlueprint.architectSummary,
    htmlCode,
  };

  return { gadget, synthesizedGlobalTools, latencyMs };
}
