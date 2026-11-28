export type SchemaFieldType =
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'string_array'
  | 'object_array';

export interface GadgetSchemaField {
  name: string;
  type: SchemaFieldType;
  description: string;
  required?: boolean;
  enumValues?: string[];
  itemFields?: Array<{
    name: string;
    type: 'string' | 'number' | 'integer' | 'boolean';
    description: string;
    required?: boolean;
    enumValues?: string[];
  }>;
}

export type NanoModality = 'text' | 'image_and_text';

export interface NanoTaskSpec {
  id: string;
  label: string;
  modality: NanoModality;
  instruction: string;
  fields: GadgetSchemaField[];
  escalationHint?: string;
}

export interface MasterTaskSpec {
  id: string;
  label: string;
  instruction: string;
  fields: GadgetSchemaField[];
}

export interface DeclaredToolInputProperty {
  type: 'string' | 'number' | 'integer' | 'boolean';
  description: string;
  required?: boolean;
}

export interface DeclaredToolSpec {
  name: string;
  description: string;
  actionName: string;
  inputSchema: Record<string, DeclaredToolInputProperty>;
  jsImplementation?: string;
}

export interface ArchitectSummary {
  deterministicJs: string;
  taughtToNano: string;
  reservedForMaster: string;
}

export interface GadgetSpec {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  iconName: string;
  version: number;
  windowSize: {
    width: number;
    height: number;
  };
  nanoTasks: NanoTaskSpec[];
  masterTasks: MasterTaskSpec[];
  declaredTools: DeclaredToolSpec[];
  inboxSchema?: GadgetSchemaField[];
  outboxSchema?: GadgetSchemaField[];
  architectSummary: ArchitectSummary;
  htmlCode: string;
}

export interface NanoTaskInput {
  text?: string;
  imageBase64?: string;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp' | string;
  systemPrompt?: string;
  responseSchema?: Record<string, unknown>;
}

export interface MasterTaskInput {
  text: string;
  reason?: string;
}

export type RuntimeInferenceSource =
  | 'on_device'
  | 'in_cloud_fallback'
  | 'cloud_master'
  | 'cloud_master_delegated';

export interface InferenceExecutionResult<T = Record<string, unknown>> {
  data: T;
  source: RuntimeInferenceSource;
  modelUsed?: string;
  latencyMs: number;
  delegatedReason?: string;
}
