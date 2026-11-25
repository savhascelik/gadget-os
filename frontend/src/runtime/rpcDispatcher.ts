import type {
  GadgetSpec,
  InferenceExecutionResult,
  MasterTaskInput,
  NanoTaskInput,
  RuntimeInferenceSource,
} from '../ai/gadgetSpec';
import { runMasterTask, runNanoTask } from '../ai/hybridEngine';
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
        throw new Error(`NanoTask "${taskId}" is not declared in Gadget "${gadget.title}".`);
      }

      const flightKey = gadget.id;
      const callSignature = `${taskId}:${JSON.stringify(input)}`;
      let gadgetFlights = activeGadgetNanoFlights.get(flightKey);
      if (!gadgetFlights) {
        gadgetFlights = new Map();
        activeGadgetNanoFlights.set(flightKey, gadgetFlights);
      }

      const identicalFlight = gadgetFlights.get(callSignature);
      if (identicalFlight) {
        // Singleflight: coalesce identical duplicate clicks onto the active promise
        return identicalFlight;
      }

      if (gadgetFlights.size >= MAX_QUEUED_NANO_PER_GADGET) {
        throw new Error(
          `Local Gemini Nano already has ${MAX_QUEUED_NANO_PER_GADGET} tasks queued in this Gadget. Please await completion before sending more.`
        );
      }

      onActivityChange?.({ state: 'running_nano', taskId });
      const execPromise = (
        deps.nanoExecutor
          ? deps.nanoExecutor(gadget, taskId, input)
          : runNanoTask(nanoTask, input, {
              masterEscalationTask: gadget.masterTasks[0],
            })
      ).finally(() => {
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
          taskLabel: nanoTask.label,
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
      if (!topic) {
        throw new Error('bus.emit requires a non-empty topic.');
      }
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
      const key = String(req.params.key ?? '');
      return meshBus.getGadgetStorage(gadget.id, key);
    }

    case 'storage.set': {
      const key = String(req.params.key ?? '');
      meshBus.setGadgetStorage(gadget.id, key, req.params.value);
      return { saved: true };
    }

    case 'clipboard.copy': {
      const text = String(req.params.text ?? '');
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      return { copied: true };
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
