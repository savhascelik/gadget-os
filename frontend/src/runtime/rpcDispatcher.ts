import type {
  GadgetSpec,
  InferenceExecutionResult,
  MasterTaskInput,
  NanoTaskInput,
  RuntimeInferenceSource,
} from '../ai/gadgetSpec';
import { dispatchOpenNanoFlagsGuide } from '../ai/firebaseClient';
import { runAdHocNanoPrompt, runMasterTask, runNanoTask } from '../ai/hybridEngine';
import type { GadgetRpcRequest } from './iframeDocument';
import type { OsMeshBus } from './meshBus';
import type { ToolRegistry } from './toolRegistry';

export type SandboxActivityState =
  | { state: 'idle' }
  | { state: 'running_nano'; taskId: string }
  | { state: 'running_master'; taskId: string }
  | {
      state: 'completed';
      taskId: string;
      source: RuntimeInferenceSource;
      latencyMs: number;
    }
  | { state: 'error'; message: string };

export interface ProducedGadgetOutput {
  payload: Record<string, unknown>;
  taskLabel: string;
  source: 'on_device' | 'in_cloud';
  timestamp: number;
}

export interface GadgetRpcDispatchDeps {
  gadget: GadgetSpec;
  meshBus: OsMeshBus;
  toolRegistry: ToolRegistry;
  onActivityChange?: (activity: SandboxActivityState) => void;
  onOutputProduced?: (output: ProducedGadgetOutput) => void;
  onRuntimeError?: (message: string) => void;
  nanoExecutor?: (
    gadget: GadgetSpec,
    taskId: string,
    input: NanoTaskInput
  ) => Promise<InferenceExecutionResult>;
  masterExecutor?: (
    gadget: GadgetSpec,
    taskId: string,
    input: MasterTaskInput
  ) => Promise<InferenceExecutionResult>;
}

const MAX_QUEUED_NANO_PER_GADGET = 3;

const activeGadgetNanoFlights = new Map<string, Map<string, Promise<InferenceExecutionResult>>>();

export function clearActiveNanoFlightForTesting(): void {
  activeGadgetNanoFlights.clear();
}

function fastNanoSignature(taskId: string, input: NanoTaskInput): string {
  const img = input.imageBase64 ?? '';
  const imgFp = img ? `${img.length}:${img.slice(0, 48)}:${img.slice(-48)}` : '';
  const schemaFp = input.responseSchema ? JSON.stringify(input.responseSchema) : '';
  return `${taskId}|${input.systemPrompt ?? ''}|${input.text ?? ''}|${imgFp}|${schemaFp}`;
}

async function executeTrackedNanoCall(
  gadget: GadgetSpec,
  taskId: string,
  taskLabel: string,
  input: NanoTaskInput,
  deps: GadgetRpcDispatchDeps,
  runner: () => Promise<InferenceExecutionResult>
): Promise<InferenceExecutionResult> {
  const flightKey = gadget.id;
  const callSignature = fastNanoSignature(taskId, input);
  let gadgetFlights = activeGadgetNanoFlights.get(flightKey);
  if (!gadgetFlights) {
    gadgetFlights = new Map();
    activeGadgetNanoFlights.set(flightKey, gadgetFlights);
  }

  const identicalFlight = gadgetFlights.get(callSignature);
  if (identicalFlight) {
    return identicalFlight;
  }

  if (gadgetFlights.size >= MAX_QUEUED_NANO_PER_GADGET) {
    throw new Error(
      `Local Gemini Nano already has ${MAX_QUEUED_NANO_PER_GADGET} tasks queued in this Gadget. Please await completion before sending more.`
    );
  }

  deps.onActivityChange?.({ state: 'running_nano', taskId });
  const execPromise = runner().finally(() => {
    const map = activeGadgetNanoFlights.get(flightKey);
    if (map) {
      map.delete(callSignature);
      if (map.size === 0) activeGadgetNanoFlights.delete(flightKey);
    }
  });

  gadgetFlights.set(callSignature, execPromise);
  const res = await execPromise;

  if (res.data && typeof res.data === 'object' && !Array.isArray(res.data)) {
    deps.onOutputProduced?.({
      payload: res.data as Record<string, unknown>,
      taskLabel,
      source: res.source === 'on_device' ? 'on_device' : 'in_cloud',
      timestamp: Date.now(),
    });
  }

  deps.onActivityChange?.({
    state: 'completed',
    taskId,
    source: res.source,
    latencyMs: res.latencyMs,
  });
  return res;
}

export async function dispatchGadgetRpcCall(
  req: GadgetRpcRequest,
  deps: GadgetRpcDispatchDeps
): Promise<unknown> {
  const { gadget, meshBus, toolRegistry, onActivityChange, onRuntimeError } = deps;

  switch (req.method) {
    case 'ai.nano': {
      const taskId = String(req.params.taskId ?? '');
      const input = (req.params.input ?? {}) as NanoTaskInput;
      const nanoTask = gadget.nanoTasks.find((t) => t.id === taskId);
      if (!nanoTask) {
        if (input.systemPrompt || input.responseSchema) {
          return executeTrackedNanoCall(
            gadget,
            taskId || 'ad_hoc_prompt',
            taskId || 'Direct Gadget Prompt',
            input,
            deps,
            () => (deps.nanoExecutor ? deps.nanoExecutor(gadget, taskId, input) : runAdHocNanoPrompt(input))
          );
        }
        throw new Error(`NanoTask "${taskId}" is not declared in Gadget "${gadget.title}".`);
      }

      return executeTrackedNanoCall(gadget, taskId, nanoTask.label, input, deps, () =>
        deps.nanoExecutor
          ? deps.nanoExecutor(gadget, taskId, input)
          : runNanoTask(nanoTask, input, { masterEscalationTask: gadget.masterTasks[0] })
      );
    }

    case 'ai.prompt': {
      const input = (req.params.input ?? {}) as NanoTaskInput;
      return executeTrackedNanoCall(gadget, 'ad_hoc_prompt', 'Direct Gadget Prompt', input, deps, () =>
        deps.nanoExecutor ? deps.nanoExecutor(gadget, 'ad_hoc_prompt', input) : runAdHocNanoPrompt(input)
      );
    }

    case 'ai.master': {
      const taskId = String(req.params.taskId ?? '');
      const input = (req.params.input ?? { text: '' }) as MasterTaskInput;
      const targetTask =
        gadget.masterTasks.find((t) => t.id === taskId) ??
        gadget.nanoTasks.find((t) => t.id === taskId);

      if (!targetTask) {
        throw new Error(`MasterTask "${taskId}" is not declared in Gadget "${gadget.title}".`);
      }

      onActivityChange?.({ state: 'running_master', taskId });
      const res = deps.masterExecutor
        ? await deps.masterExecutor(gadget, taskId, input)
        : await runMasterTask(targetTask, input);

      if (res.data && typeof res.data === 'object' && !Array.isArray(res.data)) {
        deps.onOutputProduced?.({
          payload: res.data as Record<string, unknown>,
          taskLabel: targetTask.label,
          source: res.source === 'on_device' ? 'on_device' : 'in_cloud',
          timestamp: Date.now(),
        });
      }

      onActivityChange?.({
        state: 'completed',
        taskId,
        source: res.source,
        latencyMs: res.latencyMs,
      });
      return res;
    }

    case 'bus.emit': {
      const topic = String(req.params.topic ?? '').trim();
      if (!topic) throw new Error('bus.emit requires a non-empty topic.');
      meshBus.emit(topic, req.params.payload, {
        sourceGadgetId: gadget.id,
        sourceSlug: gadget.slug,
        sourceTitle: gadget.title,
        sourceVersion: gadget.version,
      });
      return { delivered: true };
    }

    case 'outbox.send': {
      const topic = String(req.params.topic || 'inbox.message').trim() || 'inbox.message';
      const targetGadgetId =
        typeof req.params.targetGadgetId === 'string' && req.params.targetGadgetId.trim()
          ? req.params.targetGadgetId.trim()
          : undefined;
      meshBus.emit(topic, req.params.payload, {
        sourceGadgetId: gadget.id,
        sourceSlug: gadget.slug,
        sourceTitle: gadget.title,
        sourceVersion: gadget.version,
        ...(targetGadgetId ? { targetGadgetId } : {}),
      });
      return { sent: true, topic, targetGadgetId: targetGadgetId ?? null };
    }

    case 'tools.call': {
      const toolName = String(req.params.toolName ?? '').trim();
      const args = (req.params.args ?? {}) as Record<string, unknown>;
      return toolRegistry.callTool(toolName, args);
    }

    case 'storage.get': {
      return meshBus.getGadgetStorage(gadget.id, String(req.params.key ?? ''));
    }

    case 'storage.set': {
      meshBus.setGadgetStorage(gadget.id, String(req.params.key ?? ''), req.params.value);
      return { saved: true };
    }

    case 'clipboard.copy': {
      const text = String(req.params.text ?? '');
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      return { copied: true };
    }

    case 'os.openNanoGuide': {
      dispatchOpenNanoFlagsGuide();
      return { opened: true };
    }

    case 'runtime.error': {
      const message = String(req.params.message ?? 'Gadget runtime error');
      onRuntimeError?.(message);
      onActivityChange?.({ state: 'error', message });
      return { acknowledged: true };
    }

    default:
      throw new Error(`Unsupported RPC method: ${String(req.method)}`);
  }
}
