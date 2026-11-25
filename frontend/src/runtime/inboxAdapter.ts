import type { FrontendEnv } from '../config/env';
import type {
  GadgetSchemaField,
  GadgetSpec,
  InferenceExecutionResult,
  NanoTaskInput,
  NanoTaskSpec,
} from '../ai/gadgetSpec';
import { runNanoTask } from '../ai/hybridEngine';
import type { LocalNanoScheduler } from '../ai/localNanoQueue';

export type InboxAdaptationMode = 'direct_match' | 'nano_adapted';

export interface AdaptInboxResult {
  adaptedData: Record<string, unknown>;
  mode: InboxAdaptationMode;
  latencyMs: number;
}

export interface AdaptInboxOptions {
  cfg?: FrontendEnv;
  scheduler?: LocalNanoScheduler;
  nanoRunner?: (
    task: NanoTaskSpec,
    input: NanoTaskInput
  ) => Promise<InferenceExecutionResult>;
}

const IGNORED_JS_PROPS = new Set([
  'length',
  'toString',
  'valueOf',
  'hasOwnProperty',
  'slice',
  'trim',
  'map',
  'forEach',
  'filter',
  'reduce',
  'some',
  'every',
]);

function escapeReg(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractBalancedBlock(source: string, startBraceIndex: number): string {
  let depth = 0;
  for (let i = startBraceIndex; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(startBraceIndex, i + 1);
    }
  }
  return source.slice(startBraceIndex);
}

export function inferLegacyBusPayloadFieldsFromHtml(htmlCode: string): GadgetSchemaField[] {
  if (!htmlCode || !htmlCode.includes('bus.on')) return [];

  const listenerStartRe =
    /os\.bus\.on\s*\(\s*['"`][^'"`]+['"`]\s*,\s*(?:async\s+)?(?:function\s*\(\s*([a-zA-Z_$][a-zA-Z0-9_$]*)|\(\s*([a-zA-Z_$][a-zA-Z0-9_$]*)(?:\s*,[^)]*)?\)\s*=>|([a-zA-Z_$][a-zA-Z0-9_$]*)\s*=>)/g;

  const discovered = new Map<string, GadgetSchemaField>();
  let match: RegExpExecArray | null;

  while ((match = listenerStartRe.exec(htmlCode)) !== null) {
    const paramName = match[1] ?? match[2] ?? match[3];
    if (!paramName) continue;

    const afterHeader = htmlCode.indexOf('{', match.index + match[0].length - 1);
    const body =
      afterHeader !== -1 && afterHeader - (match.index + match[0].length) < 40
        ? extractBalancedBlock(htmlCode, afterHeader)
        : htmlCode.slice(match.index + match[0].length, match.index + match[0].length + 400);

    const safeParam = escapeReg(paramName);
    const propRe = new RegExp(`\\b${safeParam}\\.([a-zA-Z_$][a-zA-Z0-9_$]*)`, 'g');
    let pm: RegExpExecArray | null;

    while ((pm = propRe.exec(body)) !== null) {
      const prop = pm[1];
      if (!prop || IGNORED_JS_PROPS.has(prop) || discovered.has(prop)) continue;
      if (discovered.size >= 6) break;

      const safeProp = escapeReg(prop);
      const isArray = new RegExp(
        `Array\\.isArray\\s*\\(\\s*${safeParam}\\.${safeProp}\\s*\\)|\\b${safeParam}\\.${safeProp}\\.(?:forEach|map|filter|reduce|some)\\b`
      ).test(body);
      const isNumeric =
        !isArray &&
        new RegExp(
          `(?:Number|parseFloat|parseInt)\\s*\\(\\s*${safeParam}\\.${safeProp}\\b|typeof\\s+${safeParam}\\.${safeProp}\\s*===\\s*['"]number['"]`
        ).test(body);
      const isBoolean =
        !isArray &&
        !isNumeric &&
        new RegExp(`typeof\\s+${safeParam}\\.${safeProp}\\s*===\\s*['"]boolean['"]`).test(body);

      if (isArray) {
        discovered.set(prop, {
          name: prop,
          type: 'object_array',
          description: `Inferred array field "${prop}" from bus handler`,
          required: true,
          itemFields: [
            { name: 'label', type: 'string', description: 'Item description', required: true },
          ],
        });
      } else {
        discovered.set(prop, {
          name: prop,
          type: isNumeric ? 'number' : isBoolean ? 'boolean' : 'string',
          description: `Inferred field "${prop}" from bus handler`,
          required: true,
        });
      }
    }
  }

  return Array.from(discovered.values());
}

export function resolveEffectiveInboxSchema(
  gadget: Pick<GadgetSpec, 'inboxSchema' | 'htmlCode'>
): GadgetSchemaField[] {
  if (gadget.inboxSchema && gadget.inboxSchema.length > 0) {
    return gadget.inboxSchema;
  }
  const inferred = inferLegacyBusPayloadFieldsFromHtml(gadget.htmlCode);
  if (inferred.length > 0) {
    return inferred;
  }
  return [
    {
      name: 'text',
      type: 'string',
      description: 'Primary message text or summary',
      required: true,
    },
  ];
}

function matchesScalarType(
  val: unknown,
  type: 'string' | 'number' | 'integer' | 'boolean',
  enumValues?: string[]
): boolean {
  if (type === 'string') {
    if (typeof val !== 'string') return false;
    return !enumValues?.length || enumValues.includes(val);
  }
  if (type === 'number') return typeof val === 'number' && Number.isFinite(val);
  if (type === 'integer') return typeof val === 'number' && Number.isInteger(val);
  if (type === 'boolean') return typeof val === 'boolean';
  return false;
}

export function isDirectSchemaMatch(
  rawPayload: unknown,
  targetSchema: GadgetSchemaField[]
): rawPayload is Record<string, unknown> {
  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
    return false;
  }
  if (targetSchema.length === 0) return false;

  const record = rawPayload as Record<string, unknown>;
  let matchedAtLeastOneKey = false;

  for (const field of targetSchema) {
    const val = record[field.name];
    if (val === undefined || val === null) {
      if (field.required !== false) return false;
      continue;
    }
    matchedAtLeastOneKey = true;

    if (field.type === 'string_array') {
      if (!Array.isArray(val) || !val.every((el) => typeof el === 'string')) return false;
    } else if (field.type === 'object_array') {
      if (!Array.isArray(val)) return false;
      const itemFields = field.itemFields ?? [];
      for (const elem of val) {
        if (!elem || typeof elem !== 'object' || Array.isArray(elem)) return false;
        const elemObj = elem as Record<string, unknown>;
        for (const sub of itemFields) {
          const subVal = elemObj[sub.name];
          if (subVal === undefined || subVal === null) {
            if (sub.required !== false) return false;
            continue;
          }
          if (!matchesScalarType(subVal, sub.type, sub.enumValues)) return false;
        }
      }
    } else if (!matchesScalarType(val, field.type, field.enumValues)) {
      return false;
    }
  }

  return matchedAtLeastOneKey;
}

export async function adaptIncomingPayloadToSchema(
  rawPayload: unknown,
  targetSchema: GadgetSchemaField[],
  options: AdaptInboxOptions = {}
): Promise<AdaptInboxResult> {
  if (isDirectSchemaMatch(rawPayload, targetSchema)) {
    return { adaptedData: rawPayload, mode: 'direct_match', latencyMs: 0 };
  }

  const serialized =
    typeof rawPayload === 'string' ? rawPayload : JSON.stringify(rawPayload ?? {}, null, 2);

  const adapterTask: NanoTaskSpec = {
    id: '__os_inbox_adapter__',
    label: 'Semantic Inbox Schema Adapter',
    modality: 'text',
    instruction:
      'Translate and map the incoming inter-app message payload into the exact target schema fields. Preserve all numbers, calculations, names, and list items accurately.',
    fields: targetSchema,
  };

  const res = options.nanoRunner
    ? await options.nanoRunner(adapterTask, { text: serialized })
    : await runNanoTask(
        adapterTask,
        { text: serialized },
        {
          priority: 'inbox_adapter',
          cfg: options.cfg,
          scheduler: options.scheduler,
        }
      );

  return {
    adaptedData: (res.data ?? {}) as Record<string, unknown>,
    mode: 'nano_adapted',
    latencyMs: res.latencyMs,
  };
}
