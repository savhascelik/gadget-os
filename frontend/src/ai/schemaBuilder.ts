import { Schema, type ObjectSchema, type TypedSchema } from 'firebase/ai';
import type { GadgetSchemaField } from './gadgetSpec';

export * from './masterCompilerSchema';

export interface SchemaBuildOptions {
  allowDelegation?: boolean;
  maxFields?: number;
}

export function hasUnconstrainedObjectField(fields: GadgetSchemaField[]): boolean {
  if (fields.length === 0) return true;
  return fields.some(
    (field) => field.type === 'object_array' && (!field.itemFields || field.itemFields.length === 0)
  );
}

function toScalarFirebaseSchema(
  type: 'string' | 'number' | 'integer' | 'boolean',
  description: string,
  enumValues?: string[]
): TypedSchema {
  if (type === 'string' && enumValues && enumValues.length > 0) {
    return Schema.enumString({ description, enum: enumValues });
  }
  switch (type) {
    case 'number':
      return Schema.number({ description });
    case 'integer':
      return Schema.integer({ description });
    case 'boolean':
      return Schema.boolean({ description });
    case 'string':
    default:
      return Schema.string({ description });
  }
}

export function buildFirebaseResponseSchema(
  fields: GadgetSchemaField[],
  options: SchemaBuildOptions = {}
): ObjectSchema {
  const effectiveFields =
    typeof options.maxFields === 'number' ? fields.slice(0, options.maxFields) : fields;

  const properties: Record<string, TypedSchema> = {};
  const optionalProperties: string[] = [];

  for (const field of effectiveFields) {
    if (field.type === 'string_array') {
      properties[field.name] = Schema.array({
        description: field.description,
        items: Schema.string({ description: `${field.name} item` }),
      });
    } else if (field.type === 'object_array') {
      const subProps: Record<string, TypedSchema> = {};
      const subOptional: string[] = [];
      for (const sub of field.itemFields ?? []) {
        subProps[sub.name] = toScalarFirebaseSchema(sub.type, sub.description, sub.enumValues);
        if (sub.required === false) {
          subOptional.push(sub.name);
        }
      }
      properties[field.name] = Schema.array({
        description: field.description,
        items: Schema.object({
          properties: subProps,
          optionalProperties: subOptional,
        }),
      });
    } else {
      properties[field.name] = toScalarFirebaseSchema(
        field.type,
        field.description,
        field.enumValues
      );
    }

    if (field.required === false) {
      optionalProperties.push(field.name);
    }
  }

  if (options.allowDelegation) {
    properties._delegateToMaster = Schema.boolean({
      description:
        'Set true ONLY when input requires deep multi-clause reasoning or exceeds 3B local model scope.',
    });
    properties._delegationReason = Schema.string({
      description: 'Brief reason why Cloud Master escalation is needed.',
    });
    optionalProperties.push('_delegateToMaster', '_delegationReason');
  }

  return Schema.object({
    properties,
    optionalProperties,
  });
}

export function buildJsonSchemaConstraint(
  fields: GadgetSchemaField[],
  options: SchemaBuildOptions = {}
): Record<string, unknown> {
  const effectiveFields =
    typeof options.maxFields === 'number' ? fields.slice(0, options.maxFields) : fields;

  const properties: Record<string, Record<string, unknown>> = {};
  const required: string[] = [];

  for (const field of effectiveFields) {
    if (field.type === 'string_array') {
      properties[field.name] = {
        type: 'array',
        description: field.description,
        items: { type: 'string' },
      };
    } else if (field.type === 'object_array') {
      if (field.itemFields && field.itemFields.length > 0) {
        const itemProperties: Record<string, Record<string, unknown>> = {};
        const itemRequired: string[] = [];
        for (const sub of field.itemFields) {
          const subSchema: Record<string, unknown> = {
            type: sub.type,
            description: sub.description,
          };
          if (sub.type === 'string' && sub.enumValues && sub.enumValues.length > 0) {
            subSchema.enum = sub.enumValues;
          }
          itemProperties[sub.name] = subSchema;
          if (sub.required !== false) {
            itemRequired.push(sub.name);
          }
        }
        properties[field.name] = {
          type: 'array',
          description: field.description,
          items: {
            type: 'object',
            properties: itemProperties,
            required: itemRequired,
            additionalProperties: false,
          },
        };
      } else {
        // Zero fake field injection: allow free-form object items matching Gadget instruction
        properties[field.name] = {
          type: 'array',
          description: field.description,
          items: { type: 'object' },
        };
      }
    } else {
      const prop: Record<string, unknown> = {
        type: field.type,
        description: field.description,
      };
      if (field.type === 'string' && field.enumValues && field.enumValues.length > 0) {
        prop.enum = field.enumValues;
      }
      properties[field.name] = prop;
    }

    if (field.required !== false) {
      required.push(field.name);
    }
  }

  if (options.allowDelegation) {
    properties._delegateToMaster = {
      type: 'boolean',
      description: 'Set true ONLY when input exceeds local 3B task scope.',
    };
    properties._delegationReason = {
      type: 'string',
      description: 'Concise escalation reason.',
    };
  }

  return {
    type: 'object',
    properties,
    required,
    additionalProperties: effectiveFields.length > 0 ? false : true,
  };
}
