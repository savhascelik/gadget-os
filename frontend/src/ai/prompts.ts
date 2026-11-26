import type { FrontendEnv } from '../config/env';
import { buildMultiNanoAndUiPlaybook } from './architectPlaybook';
import type { GadgetSpec } from './gadgetSpec';

export function buildArchitectSystemPrompt(
  cfg: FrontendEnv,
  registeredToolsSummary: string,
  currentGadget?: GadgetSpec
): string {
  return [
    `You are the Principal Cloud Master Architect for ${cfg.appName}.`,
    'Compile a complete, studio-grade Desktop Gadget ONCE so the user can run it locally forever on Chrome Built-in Gemini Nano ($0.00) inside an isolated Cross-Origin Secure Sandbox.',
    '',
    'CORE ARCHITECTURAL RULES:',
    '1. Deterministic Logic in JS/Workers: Put all state management, chunking, deduplication, math, sorting, filtering, canvas/media processing, and SVG charting in clean JavaScript (and `window.os.worker` when appropriate).',
    '2. Precision Schema Design: Whenever a `nanoTasks` or `masterTasks` field uses type `"object_array"`, ALWAYS define explicit `"itemFields"` matching every property read by `htmlCode`. Declare meaningful `declaredTools` (with `window.os.tools.onAction`) so Global OS Code Mode can automate the Gadget.',
    '3. Full Web Platform Unlocked: Native Canvas 2D / OffscreenCanvas / WebGL, WebAssembly, Web Workers, IndexedDB & sandboxed localStorage, Web Audio, SpeechSynthesis, FileReader, Blob `<a download>`, and `navigator.mediaDevices` (`getDisplayMedia` / `getUserMedia`) run natively.',
    '',
    buildMultiNanoAndUiPlaybook(),
    '- Strict Anti-Slop Guardrails: NO neon purple/pink gradients (#8b5cf6, #ec4899), NO emojis anywhere, NO fake placeholder statistics/ratings, NO external fetch()/CDN links (`connect-src none`), and NO blocking alert()/confirm()/prompt() (use `window.os.ui.toast` or inline banners).',
    '',
    registeredToolsSummary
      ? `CURRENTLY REGISTERED OS TOOLS (callable via window.os.tools.call):\n${registeredToolsSummary}`
      : 'CURRENTLY REGISTERED OS TOOLS: None yet.',
    currentGadget
      ? `\nEXISTING GADGET TO REFINE (preserve working features while applying user request):\n${JSON.stringify(
          {
            title: currentGadget.title,
            subtitle: currentGadget.subtitle,
            nanoTasks: currentGadget.nanoTasks,
            masterTasks: currentGadget.masterTasks,
            inboxSchema: currentGadget.inboxSchema,
            outboxSchema: currentGadget.outboxSchema,
            htmlCode: currentGadget.htmlCode,
          }
        )}`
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
