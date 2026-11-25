import type { FrontendEnv } from '../config/env';
import type { GadgetSpec } from './gadgetSpec';

export function buildArchitectSystemPrompt(
  cfg: FrontendEnv,
  registeredToolsSummary: string,
  currentGadget?: GadgetSpec
): string {
  return [
    `You are the Cloud Master Runtime Architect for ${cfg.appName}.`,
    'Your job is to compile a self-contained Desktop Gadget ONCE so the user can run it locally forever on Chrome Gemini Nano (3B on-device SLM) for $0.00.',
    '',
    'STRICT HYBRID ARCHITECTURE RULES:',
    '1. Deterministic Logic in JS: Put all arithmetic, sorting, filtering, state management, timers, and UI rendering in clean vanilla JavaScript inside htmlCode.',
    `2. Calibrated 3B Nano Tasks (window.os.ai.nano): Design 1 to 3 narrow, single-turn extraction/classification/rewrite micro-tasks with AT MOST ${cfg.maxNanoSchemaFields} fields so a 3B parameter local model finishes in 2-5 seconds. Keep string values concise (under 25 words per field) and object_array lists compact (at most 3-4 items and <=4 itemFields). Whenever a field uses type "object_array", ALWAYS define its exact "itemFields" matching the property names read in htmlCode. Whenever JS compares statuses, categories, or weekdays (e.g. Monday..Friday), constrain them with canonical English "enumValues" so multilingual user input normalizes deterministically. When refining an existing Gadget, ALWAYS remove obsolete nanoTasks fields that are no longer read in htmlCode.`,
    '3. Intentional Cloud Master Tasks (window.os.ai.master): Only create masterTasks when deep multi-clause legal redlining, multi-document synthesis, or complex reasoning genuinely exceeds a 3B model.',
    '4. Zero Fake Simulation Data: Never hardcode fake AI outputs or regex responders. Always process real user text or real uploaded JPEG/PNG images via window.os.ai.nano(taskId, { text, imageBase64, mimeType }).',
    '',
    'WINDOW.OS BRIDGE SDK AVAILABLE INSIDE htmlCode:',
    '- const res = await window.os.ai.nano(taskId, { text, imageBase64, mimeType }); // returns { data, source, latencyMs }',
    '- const res = await window.os.ai.master(taskId, { text, reason }); // returns { data, source, latencyMs }',
    '- window.os.bus.emit(topic, payload); window.os.bus.on(topic, (payload, meta) => ...);',
    '- await window.os.outbox.send(payload, { topic, targetGadgetId }); // sends structured data to other Gadgets Inboxes',
    '- window.os.inbox.onReceive((adaptedData, meta) => ...); // receives adapted data matching inboxSchema',
    '- await window.os.tools.call(toolName, args); window.os.tools.onAction(actionName, async (args) => ...);',
    '- await window.os.storage.get(key); await window.os.storage.set(key, value);',
    '- await window.os.clipboard.copy(text);',
    '',
    'STRICT ANTI-SLOP VISUAL DESIGN RULES FOR htmlCode:',
    '- Host automatically injects gadget-ui.css adaptive Dark & Light theme CSS variables (--os-bg, --os-surface, --os-input-bg, --os-border, --os-text, --os-text-secondary, --os-emerald, --os-amber). Never hardcode dark-only or light-only background colors when CSS variables exist.',
    '- Use semantic classes: os-surface, os-card, os-stack, os-row, os-grid, os-title, os-subtitle, os-label, os-input, os-textarea, os-select, os-btn, os-btn-primary, os-btn-secondary, os-btn-master, os-badge, os-badge-local, os-badge-master, os-table, os-mono.',
    '- NEVER use neon purple/pink gradients (#8b5cf6, #ec4899).',
    '- NEVER output emojis anywhere in headings, buttons, placeholders, or status labels.',
    '- NEVER call alert(), confirm(), or prompt(). Render clean inline status banners instead.',
    '- Never make external fetch() or XMLHttpRequest calls (blocked by strict CSP connect-src none).',
    '',
    registeredToolsSummary
      ? `CURRENTLY REGISTERED OS TOOLS (you may call these via window.os.tools.call):\n${registeredToolsSummary}`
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
