import { Schema, type ObjectSchema } from 'firebase/ai';

export function buildMasterCompilerSchema(): ObjectSchema {
  const itemSubFieldSchema = Schema.object({
    properties: {
      name: Schema.string({ description: 'camelCase sub-property name on each array item' }),
      type: Schema.enumString({
        description: 'Scalar data type of the item property',
        enum: ['string', 'number', 'integer', 'boolean'],
      }),
      description: Schema.string({ description: 'Extraction rule for this item property' }),
      required: Schema.boolean({ description: 'Whether this item property is mandatory' }),
      enumValues: Schema.array({
        description: 'Allowed string literals if enum-constrained',
        items: Schema.string(),
      }),
    },
    optionalProperties: ['required', 'enumValues'],
  });

  const fieldSchema = Schema.object({
    properties: {
      name: Schema.string({ description: 'camelCase JSON property name' }),
      type: Schema.enumString({
        description: 'Field data type',
        enum: ['string', 'number', 'integer', 'boolean', 'string_array', 'object_array'],
      }),
      description: Schema.string({ description: 'Concise extraction rule for this field' }),
      required: Schema.boolean({ description: 'Whether this property is mandatory' }),
      enumValues: Schema.array({
        description: 'Allowed string literals if enum-constrained',
        items: Schema.string(),
      }),
      itemFields: Schema.array({
        description:
          'Mandatory when type is object_array: define exact sub-properties read by htmlCode on each array element',
        items: itemSubFieldSchema,
      }),
    },
    optionalProperties: ['required', 'enumValues', 'itemFields'],
  });

  const nanoTaskSchema = Schema.object({
    properties: {
      id: Schema.string({ description: 'snake_case task identifier called via window.os.ai.nano' }),
      label: Schema.string({ description: 'Clean English human-readable task title' }),
      modality: Schema.enumString({
        description: 'Input modality handled by Gemini Nano',
        enum: ['text', 'image_and_text'],
      }),
      instruction: Schema.string({
        description: 'Compact, unambiguous single-turn system instruction calibrated for a 3B model',
      }),
      fields: Schema.array({
        description: 'Flat JSON fields (maximum 6) locked onto Gemini Nano output',
        items: fieldSchema,
      }),
      escalationHint: Schema.string({
        description: 'Condition under which Nano should set _delegateToMaster: true',
      }),
    },
    optionalProperties: ['escalationHint'],
  });

  const masterTaskSchema = Schema.object({
    properties: {
      id: Schema.string({ description: 'snake_case task identifier called via window.os.ai.master' }),
      label: Schema.string({ description: 'Clean English title for Cloud Master task' }),
      instruction: Schema.string({
        description: 'Deep reasoning or synthesis instruction executed in Cloud Master',
      }),
      fields: Schema.array({
        description: 'Structured output schema fields for Cloud Master',
        items: fieldSchema,
      }),
    },
  });

  const declaredToolSchema = Schema.object({
    properties: {
      name: Schema.string({ description: 'Dot-namespaced tool name, e.g. receipts.extract' }),
      description: Schema.string({ description: 'What capability this tool exposes to the OS' }),
      actionName: Schema.string({ description: 'Action identifier handled inside the Gadget or JS body' }),
      parameters: Schema.array({
        description: 'Typed input parameters accepted when OS Code Mode calls this tool',
        items: itemSubFieldSchema,
      }),
      jsImplementation: Schema.string({
        description: 'Optional standalone async JS function body if defining a Global Utility Tool',
      }),
    },
    optionalProperties: ['parameters', 'jsImplementation'],
  });

  return Schema.object({
    properties: {
      title: Schema.string({ description: 'Crisp English Gadget name (no emojis)' }),
      subtitle: Schema.string({ description: 'One-line utility description' }),
      slug: Schema.string({ description: 'kebab-case identifier' }),
      iconName: Schema.string({
        description: 'Lucide icon name such as Receipt, FileText, ShieldCheck, Kanban, Calculator',
      }),
      windowWidth: Schema.integer({ description: 'Recommended desktop window width in px (520-920)' }),
      windowHeight: Schema.integer({ description: 'Recommended desktop window height in px (420-720)' }),
      nanoTasks: Schema.array({
        description:
          '1 to 4 focused local Gemini Nano ($0.00) specialist tasks (single task for simple utilities, or multi-stage specialist tasks such as perception/OCR -> triage/sentiment/audit for layered workflows)',
        items: nanoTaskSchema,
      }),
      masterTasks: Schema.array({
        description: '0 to 2 deep reasoning tasks intentionally routed to Cloud Master',
        items: masterTaskSchema,
      }),
      declaredTools: Schema.array({
        description: 'Reusable typed tools exposed by this Gadget to the OS Tool Registry',
        items: declaredToolSchema,
      }),
      synthesizedGlobalTools: Schema.array({
        description: 'Optional standalone Global Utility Tools added to the OS Tool Registry',
        items: declaredToolSchema,
      }),
      inboxSchema: Schema.array({
        description:
          'Optional structured input fields accepted when other Gadgets send messages to this Gadget Inbox',
        items: fieldSchema,
      }),
      outboxSchema: Schema.array({
        description:
          'Optional structured output fields emitted by this Gadget via window.os.outbox.send',
        items: fieldSchema,
      }),
      architectSummary: Schema.object({
        properties: {
          deterministicJs: Schema.string({
            description: 'Summary of deterministic math/UI state handled in client JavaScript',
          }),
          taughtToNano: Schema.string({
            description: 'Summary of atomic perception/extraction taught to Local Gemini Nano ($0)',
          }),
          reservedForMaster: Schema.string({
            description: 'Summary of complex reasoning reserved for Cloud Master escalation',
          }),
        },
      }),
      htmlCode: Schema.string({
        description:
          'Complete standalone HTML body + inline <script> using gadget-ui.css classes and window.os SDK',
      }),
    },
    optionalProperties: [
      'masterTasks',
      'declaredTools',
      'synthesizedGlobalTools',
      'inboxSchema',
      'outboxSchema',
    ],
  });
}

export function buildCodeModeResponseSchema(): ObjectSchema {
  return Schema.object({
    properties: {
      planSummary: Schema.string({
        description: 'Concise one-sentence summary of how the matched OS tools are chained',
      }),
      matchedToolNames: Schema.array({
        description: 'Exact names of registered tools invoked by the script',
        items: Schema.string(),
      }),
      asyncJsBody: Schema.string({
        description:
          'Short async JavaScript body using await tools.call(name, args) and bus.emit(topic, payload), returning a summary object',
      }),
    },
  });
}
