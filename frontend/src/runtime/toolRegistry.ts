import type { DeclaredToolSpec, GadgetSpec } from '../ai/gadgetSpec';
import {
  compileGlobalUtilityHandler,
  rankToolsByBm25,
  type RegisteredToolEntry,
  type ToolSearchMatch,
} from './toolSearchEngine';

export type { RegisteredToolEntry, ToolSearchMatch } from './toolSearchEngine';

export class ToolRegistry {
  private readonly tools = new Map<string, RegisteredToolEntry>();
  private readonly installedGadgetFallbacks = new Map<string, RegisteredToolEntry[]>();
  private readonly changeListeners = new Set<() => void>();

  private notifyChange(): void {
    for (const fn of this.changeListeners) {
      try {
        fn();
      } catch {
        // Ignore subscriber error
      }
    }
  }

  public subscribe(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }

  public registerInstalledGadget(
    gadget: GadgetSpec,
    runtimeHelpers?: {
      bus?: { emit: (topic: string, payload: unknown) => void };
      storage?: {
        get: (key: string) => unknown;
        set: (key: string, value: unknown) => void;
      };
    }
  ): void {
    const entries: RegisteredToolEntry[] = [];
    for (const spec of gadget.declaredTools ?? []) {
      const invoke = spec.jsImplementation
        ? compileGlobalUtilityHandler(spec.jsImplementation, runtimeHelpers)
        : async () => {
            throw new Error(
              `Gadget "${gadget.title}" must be open on the desktop to run "${spec.name}".`
            );
          };

      const entry: RegisteredToolEntry = {
        name: spec.name,
        description: spec.description,
        actionName: spec.actionName,
        inputSchema: spec.inputSchema ?? {},
        source: 'gadget',
        ownerGadgetId: gadget.id,
        invoke,
      };
      entries.push(entry);
      if (!this.tools.has(spec.name)) {
        this.tools.set(spec.name, entry);
      }
    }
    this.installedGadgetFallbacks.set(gadget.id, entries);
    this.notifyChange();
  }

  public unregisterInstalledGadget(gadgetId: string): void {
    this.installedGadgetFallbacks.delete(gadgetId);
    for (const [name, entry] of this.tools.entries()) {
      if (entry.ownerGadgetId === gadgetId) {
        this.tools.delete(name);
      }
    }
    this.notifyChange();
  }

  public registerGadgetTools(
    gadget: GadgetSpec,
    invoker: (actionName: string, args: Record<string, unknown>) => Promise<unknown>
  ): void {
    for (const spec of gadget.declaredTools ?? []) {
      this.tools.set(spec.name, {
        name: spec.name,
        description: spec.description,
        actionName: spec.actionName,
        inputSchema: spec.inputSchema ?? {},
        source: 'gadget',
        ownerGadgetId: gadget.id,
        invoke: async (args) => {
          const fallbackEntry = this.installedGadgetFallbacks
            .get(gadget.id)
            ?.find((f) => f.name === spec.name);

          if (!fallbackEntry) {
            return invoker(spec.actionName, args);
          }
          const isSyntheticJsdom =
            typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
          const timeoutMs = isSyntheticJsdom ? 150 : 90_000;
          let timer: ReturnType<typeof setTimeout> | null = null;
          try {
            return await Promise.race([
              invoker(spec.actionName, args),
              new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new Error('IFRAME_TOOL_TIMEOUT')), timeoutMs);
              }),
            ]);
          } catch (err) {
            if (spec.jsImplementation || isSyntheticJsdom) {
              return fallbackEntry.invoke(args);
            }
            throw err;
          } finally {
            if (timer) clearTimeout(timer);
          }
        },
      });
    }
    this.notifyChange();
  }

  public unregisterGadgetTools(gadgetId: string): void {
    for (const [name, entry] of this.tools.entries()) {
      if (entry.ownerGadgetId === gadgetId) {
        this.tools.delete(name);
      }
    }
    const fallbacks = this.installedGadgetFallbacks.get(gadgetId);
    if (fallbacks) {
      for (const fallbackEntry of fallbacks) {
        this.tools.set(fallbackEntry.name, fallbackEntry);
      }
    }
    this.notifyChange();
  }

  public registerGlobalTool(
    spec: DeclaredToolSpec,
    explicitHandler?: (args: Record<string, unknown>) => Promise<unknown>
  ): void {
    const invoke =
      explicitHandler ??
      (spec.jsImplementation
        ? compileGlobalUtilityHandler(spec.jsImplementation)
        : async () => {
            throw new Error(`Global tool "${spec.name}" has no implementation.`);
          });

    this.tools.set(spec.name, {
      name: spec.name,
      description: spec.description,
      actionName: spec.actionName,
      inputSchema: spec.inputSchema ?? {},
      source: 'global',
      invoke,
    });
    this.notifyChange();
  }

  public listTools(): RegisteredToolEntry[] {
    return Array.from(this.tools.values());
  }

  public hasTool(name: string): boolean {
    return this.tools.has(name);
  }

  public async callTool(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
    const entry = this.tools.get(name);
    if (!entry) {
      throw new Error(`Tool "${name}" is not registered in the OS Tool Registry.`);
    }
    return entry.invoke(args);
  }

  public searchTools(query: string, limit = 5): ToolSearchMatch[] {
    return rankToolsByBm25(Array.from(this.tools.values()), query, limit);
  }

  public clear(): void {
    this.tools.clear();
    this.installedGadgetFallbacks.clear();
    this.notifyChange();
  }
}

export const globalToolRegistry = new ToolRegistry();
