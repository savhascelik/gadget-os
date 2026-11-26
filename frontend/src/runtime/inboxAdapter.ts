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

export function resolveEffectiveInboxSchema(
  gadget: Pick<GadgetSpec, 'inboxSchema'>
): GadgetSchemaField[] {
  return gadget.inboxSchema && gadget.inboxSchema.length > 0 ? gadget.inboxSchema : [];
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
  if (targetSchema.length === 0) return true;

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
  // When a Gadget declares no inboxSchema, deliver the incoming payload untouched (zero meddling)
  if (targetSchema.length === 0) {
    if (rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)) {
      return { adaptedData: rawPayload as Record<string, unknown>, mode: 'direct_match', latencyMs: 0 };
    }
    const textVal = typeof rawPayload === 'string' ? rawPayload : JSON.stringify(rawPayload ?? '');
    return { adaptedData: { text: textVal, value: rawPayload }, mode: 'direct_match', latencyMs: 0 };
  }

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
