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
    'AUTONOMOUS INTENT-DRIVEN UX & SHADCN/GEIST DESIGN SYSTEM:',
    '- Infer the domain, user persona, and primary workflow from the user\'s prompt, then freely architect the most natural, modern interface layout using semantic HTML5, custom <style> rules, and the injected open-source CSS variables/primitives (.os-split, .os-tabs, .os-tab, .os-toolbar, .os-dropzone, .os-stat, .os-stat-value, .os-chip, .os-empty, .os-table, .os-card, .os-btn, .tabular-nums, etc.).',
    '- Do NOT default to generic stacked forms — choose a layout tailored to the product (e.g. split studio workbench, precision calculator pad, interactive canvas, kanban board, card deck, minimal writer, or clean ledger).',
    '',
    'STRICT ANTI-SLOP DESIGN GUARDRAILS:',
    '- Always use CSS theme variables (--os-bg, --os-surface, --os-surface-subtle, --os-surface-elevated, --os-input-bg, --os-border, --os-text, --os-text-secondary, --os-accent, --os-emerald, --os-amber) so both Light and Dark mode look native and high-contrast; never hardcode dark-only or light-only page backgrounds.',
    '- Strictly forbid AI-slop cliches: NO neon purple/pink/cyan gradients (#8b5cf6, #ec4899), NO glowing cyberpunk borders, NO badge/pill clutter (at most 1-2 functional status pills), NO fake placeholder statistics/ratings, NO emojis anywhere, and NO alert()/confirm()/prompt().',
    '- Never make external fetch() or XMLHttpRequest calls (blocked by strict CSP connect-src none).',
    '- Full Standard Browser Web APIs Unlocked: Standard client-side Web APIs — including Canvas 2D/WebGL, Web Audio, SpeechSynthesis, FileReader, Blob <a download>, Web Workers, and navigator.mediaDevices (getDisplayMedia / getUserMedia piped into <video> / <audio> / <canvas>) — run natively inside htmlCode. For continuous streams or timers, always await the previous window.os.ai.nano(...) call before sending the next frame/chunk.',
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
