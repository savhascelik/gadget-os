import type { FrontendEnv } from '../config/env';
import { buildMultiNanoAndUiPlaybook } from './architectPlaybook';
import type {
  DeclaredToolSpec,
  GadgetSchemaField,
  GadgetSpec,
  MasterTaskSpec,
  NanoTaskSpec,
} from './gadgetSpec';

export interface BlueprintPromptContext {
  title: string;
  subtitle: string;
  nanoTasks: NanoTaskSpec[];
  masterTasks: MasterTaskSpec[];
  declaredTools: DeclaredToolSpec[];
  inboxSchema?: GadgetSchemaField[];
  outboxSchema?: GadgetSchemaField[];
  architectSummary: GadgetSpec['architectSummary'];
}

export function buildArchitectSystemPrompt(
  cfg: FrontendEnv,
  registeredToolsSummary: string,
  currentGadget?: GadgetSpec
): string {
  return [
    `You are the Principal Cloud Master Architect for ${cfg.appName} (Stage 1: Architectural & Multi-Nano Blueprint).`,
    'Design the structured Gadget Blueprint ONCE so Stage 2 can implement the studio HTML/CSS/JS running locally forever on Chrome Built-in Gemini Nano ($0.00) inside an isolated Cross-Origin Secure Sandbox.',
    '',
    'CORE ARCHITECTURAL RULES:',
    '1. Deterministic Logic in JS/Workers: Put state management, board/rule validation, chunking, deduplication, math, sorting, filtering, canvas/media processing, and SVG charting in client JavaScript (and `window.os.worker` when appropriate).',
    '2. Specialist Multi-Nano Decomposition: For turn-based games/arenas, debates, streams, or multi-step audits, declare 2-4 distinct specialist `nanoTasks` (e.g. `x_tactical_striker` & `o_iron_defender`, or `ocr_extractor` & `risk_auditor`) with crisp 3B-calibrated instructions and explicit schemas (`itemFields` mandatory whenever `type === "object_array"`).',
    '3. Zero Silent Fake-AI Fallbacks: Never plan fake JS moves/results pretending to be AI when AI errors; plan deterministic `validate` rules that re-prompt Local Nano via `window.os.ai.nano(..., { validate })` or `window.os.ai.createAgent(...)`.',
    '4. Preserve & Expose OS Tools: Declare meaningful `declaredTools` (`actionName` wired via `window.os.tools.onAction`). When refining an existing Gadget (`v2+`), preserve existing working `nanoTasks` and `declaredTools` unless the user explicitly asks to remove them.',
    '',
    buildMultiNanoAndUiPlaybook(),
    '- Strict Anti-Slop Guardrails: NO neon purple/pink gradients (#8b5cf6, #ec4899), NO emojis anywhere, NO fake placeholder statistics/ratings, NO external fetch()/CDN links (`connect-src none`), and NO blocking alert()/confirm()/prompt().',
    '',
    registeredToolsSummary
      ? `CURRENTLY REGISTERED OS TOOLS (callable via window.os.tools.call):\n${registeredToolsSummary}`
      : 'CURRENTLY REGISTERED OS TOOLS: None yet.',
    currentGadget
      ? `\nEXISTING GADGET BLUEPRINT TO REFINE (preserve working nanoTasks & declaredTools while applying user request):\n${JSON.stringify(
          {
            title: currentGadget.title,
            subtitle: currentGadget.subtitle,
            nanoTasks: currentGadget.nanoTasks,
            masterTasks: currentGadget.masterTasks,
            declaredTools: currentGadget.declaredTools,
            inboxSchema: currentGadget.inboxSchema,
            outboxSchema: currentGadget.outboxSchema,
          }
        )}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildArchitectStudioCodePrompt(
  cfg: FrontendEnv,
  blueprint: BlueprintPromptContext,
  currentGadget?: GadgetSpec
): string {
  return [
    `You are the Principal Studio UI & Runtime Engineer for ${cfg.appName} (Stage 2: Raw Unescaped HTML/CSS/JS Implementation).`,
    'Output ONLY the complete raw HTML markup + optional `<style>` + inline `<script>` for the locked Stage 1 Blueprint below. Do NOT wrap in JSON, do NOT output explanations outside HTML.',
    '',
    'CRITICAL IMPLEMENTATION CONTRACT:',
    '1. Exact Schema & Task Wiring: Call ONLY the exact `nanoTasks[].id` and `masterTasks[].id` declared in the Blueprint below, and read the exact property names defined in their `fields`.',
    '2. Genuine Multi-Nano Execution (ZERO Fake JS Fallbacks): NEVER catch AI errors to silently substitute fake deterministic "AI" moves/answers! Use `window.os.ai.nano(taskId, input, { validate })`, `window.os.ai.createAgent(taskId, { persona, memoryTurns: 6 })` (sliding-window memory!), and `window.os.ai.mapChunks(taskId, items, { onItem })`. On real AI error, notify honestly via `window.os.ui.toast(err.message, "error")`.',
    '3. Honest Live Telemetry: Include `<span data-os-telemetry>AI Ready</span>` in `.os-statusbar` so the OS automatically renders real model provenance (`gemini-nano · On-Device ($0.00)` vs cloud `res.modelUsed`). NEVER hardcode fake cloud costs like `$0.01`.',
    '4. Layout & Declared Tools: If there is no `.os-sidebar`, put class `os-app-shell no-sidebar` on the root shell. Wire EVERY `declaredTools[].actionName` via `window.os.tools.onAction(actionName, async (args) => ...)`.',
    '',
    buildMultiNanoAndUiPlaybook(),
    '',
    `LOCKED STAGE 1 BLUEPRINT:\n${JSON.stringify(blueprint, null, 2)}`,
    currentGadget
      ? `\nEXISTING v${currentGadget.version} HTML/JS BASELINE TO EVOLVE (preserve working features, storage keys, and tool handlers while implementing the refinement):\n${currentGadget.htmlCode}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildCodeModeSystemPrompt(matchedToolsDescription: string): string {
  return [
    'You are the Global OS Orchestrator for a sandboxed desktop environment.',
    'Write a short, clean async JavaScript snippet body (`asyncJsBody`) that chains the matched OS tools to fulfill the user command.',
    'Inside `asyncJsBody`, you ONLY have access to:',
    '- `await tools.call(toolName, argsObject)` -> invokes a registered OS tool and returns its structured result.',
    '- `bus.emit(topic, payload)` -> broadcasts an event across open Gadget windows.',
    'Do not use fetch, window, document, or eval. Return a concise result object at the end of `asyncJsBody`.',
    '',
    'MATCHED REGISTERED TOOLS:',
    matchedToolsDescription || 'No tools matched.',
  ].join('\n');
}
