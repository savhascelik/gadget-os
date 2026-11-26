import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GadgetSpec } from '../../ai/gadgetSpec';
import {
  buildInjectedBridgeScript,
  buildIsolatedGadgetSandboxUrl,
  buildSandboxedGadgetSrcDoc,
  dispatchGadgetRpcCall,
  GADGET_UI_CSS,
  GadgetSandboxHost,
  OsMeshBus,
  parseSharedGadgetRoute,
  parseWindowPopoutRoute,
  resolveIsolatedSandboxOrigin,
  RPC_BRIDGE_CHANNEL,
  STRICT_GADGET_CSP,
  ToolRegistry,
} from '../index';

const SAMPLE_GADGET: GadgetSpec = {
  id: 'gad_test_1',
  slug: 'note-extractor',
  title: 'Note Action Extractor',
  subtitle: 'Turns rough meeting notes into structured tasks locally',
  iconName: 'Kanban',
  version: 1,
  windowSize: { width: 680, height: 500 },
  nanoTasks: [
    {
      id: 'extract_tasks',
      label: 'Extract Tasks',
      modality: 'text',
      instruction: 'Extract tasks with owner and priority.',
      fields: [
        { name: 'task', type: 'string', description: 'Action item', required: true },
        { name: 'owner', type: 'string', description: 'Assignee', required: true },
      ],
    },
  ],
  masterTasks: [
    {
      id: 'quarterly_synthesis',
      label: 'Quarterly Synthesis',
      instruction: 'Synthesize strategic risks across notes.',
      fields: [{ name: 'executiveBrief', type: 'string', description: 'Brief', required: true }],
    },
  ],
  declaredTools: [
    {
      name: 'notes.addItem',
      description: 'Append a new action item to the notes board',
      actionName: 'addItem',
      inputSchema: {
        task: { type: 'string', description: 'Task summary', required: true },
      },
    },
  ],
  architectSummary: {
    deterministicJs: 'Local checklist filtering and sorting.',
    taughtToNano: 'Task and owner extraction.',
    reservedForMaster: 'Strategic quarterly synthesis.',
  },
  htmlCode: '<div class="os-card"><h2 class="os-title">Notes Board</h2></div>',
};

afterEach(() => {
  localStorage.clear();
});

describe('Strict CSP, Anti-Slop CSS & Iframe Document Builder', () => {
  it('injects strict connect-src none CSP, gadget-ui.css, and strips rogue CSP tags', () => {
    const maliciousGadget: GadgetSpec = {
      ...SAMPLE_GADGET,
      htmlCode:
        '<meta http-equiv="Content-Security-Policy" content="default-src *"><div class="os-card">Clean</div>',
    };

    const srcDoc = buildSandboxedGadgetSrcDoc(maliciousGadget, 'nonce_abc');
    expect(srcDoc).toContain(STRICT_GADGET_CSP);
    expect(srcDoc).toContain("connect-src 'none'");
    expect(srcDoc).not.toContain('default-src *');
    expect(srcDoc).toContain('id="os-gadget-ui-css"');
    expect(srcDoc).toContain("Object.defineProperty(window, 'os'");

    // Anti-slop verification: dark #12141A surface, emerald #10B981, zero neon purple-pink slop
    expect(GADGET_UI_CSS).toContain('#12141A');
    expect(GADGET_UI_CSS).toContain('#10B981');
    expect(GADGET_UI_CSS.toLowerCase()).not.toContain('#8b5cf6');
    expect(GADGET_UI_CSS.toLowerCase()).not.toContain('#ec4899');
  });

  it('mounts <iframe sandbox="allow-scripts"> without allow-same-origin and handles RPC & runtime errors', async () => {
    const activityLog: string[] = [];
    const runtimeErrors: string[] = [];
    const meshBus = new OsMeshBus('test_mesh_sandbox');
    const registry = new ToolRegistry();

    const nanoExecutor = vi.fn().mockResolvedValue({
      data: { task: 'Ship v1', owner: 'Alex' },
      source: 'on_device' as const,
      latencyMs: 42,
    });

    render(
      <GadgetSandboxHost
        gadget={SAMPLE_GADGET}
        instanceNonce="fixed_test_nonce"
        meshBus={meshBus}
        toolRegistry={registry}
        onActivityChange={(a) => activityLog.push(a.state)}
        onRuntimeError={(msg) => runtimeErrors.push(msg)}
        nanoExecutor={nanoExecutor}
      />
    );

    const iframe = screen.getByTitle('Note Action Extractor') as HTMLIFrameElement;
    expect(iframe.getAttribute('sandbox')).toContain('allow-scripts');
    expect(iframe.getAttribute('sandbox')).toContain('allow-downloads');
    expect(iframe.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(iframe.getAttribute('allow')).toContain('display-capture *');
    expect(iframe.getAttribute('allow')).toContain('camera *');
    expect(iframe.getAttribute('allow')).toContain('microphone *');
    expect(STRICT_GADGET_CSP).toContain('media-src data: blob: mediastream:');
    expect(STRICT_GADGET_CSP).toContain("worker-src 'self' blob:");

    // Verify Gadget's declared tool was automatically registered in Central Tool Registry
    expect(registry.hasTool('notes.addItem')).toBe(true);

    // Dispatch RPC calls via dispatchGadgetRpcCall & postMessage error banner
    const nanoResult = await dispatchGadgetRpcCall(
      {
        __osBridge: RPC_BRIDGE_CHANNEL,
        direction: 'gadget_to_host',
        instanceNonce: 'fixed_test_nonce',
        gadgetId: SAMPLE_GADGET.id,
        requestId: 'req_1',
        method: 'ai.nano',
        params: { taskId: 'extract_tasks', input: { text: 'Alex to ship v1 Friday' } },
      },
      {
        gadget: SAMPLE_GADGET,
        meshBus,
        toolRegistry: registry,
        nanoExecutor,
        onActivityChange: (a) => activityLog.push(a.state),
      }
    );

    expect(nanoResult).toEqual({
      data: { task: 'Ship v1', owner: 'Alex' },
      source: 'on_device',
      latencyMs: 42,
    });
    expect(activityLog).toContain('running_nano');
    expect(activityLog).toContain('completed');

    // Isolated per-Gadget storage round-trip
    await dispatchGadgetRpcCall(
      {
        __osBridge: RPC_BRIDGE_CHANNEL,
        direction: 'gadget_to_host',
        instanceNonce: 'fixed_test_nonce',
        gadgetId: SAMPLE_GADGET.id,
        requestId: 'req_2',
        method: 'storage.set',
        params: { key: 'boardItems', value: [{ task: 'Ship v1' }] },
      },
      { gadget: SAMPLE_GADGET, meshBus, toolRegistry: registry }
    );

    const loaded = await dispatchGadgetRpcCall(
      {
        __osBridge: RPC_BRIDGE_CHANNEL,
        direction: 'gadget_to_host',
        instanceNonce: 'fixed_test_nonce',
        gadgetId: SAMPLE_GADGET.id,
        requestId: 'req_3',
        method: 'storage.get',
        params: { key: 'boardItems' },
      },
      { gadget: SAMPLE_GADGET, meshBus, toolRegistry: registry }
    );
    expect(loaded).toEqual([{ task: 'Ship v1' }]);

    // Simulate runtime.error postMessage from inside sandboxed iframe
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: iframe.contentWindow,
          data: {
            __osBridge: RPC_BRIDGE_CHANNEL,
            direction: 'gadget_to_host',
            instanceNonce: 'fixed_test_nonce',
            gadgetId: SAMPLE_GADGET.id,
            requestId: 'err_1',
            method: 'runtime.error',
            params: { message: 'TypeError: Cannot read properties of null' },
          },
        })
      );
    });

    await waitFor(() => {
      expect(runtimeErrors).toContain('TypeError: Cannot read properties of null');
      expect(screen.getByRole('status')).toHaveTextContent(
        'TypeError: Cannot read properties of null'
      );
    });

    meshBus.close();
  });
});

describe('Cross-Tab BroadcastChannel Mesh & Central Tool Registry Search', () => {
  it('synchronizes pub/sub events and storage updates across separate BroadcastChannel tabs', async () => {
    const tabA = new OsMeshBus('cross_tab_test_channel');
    const tabB = new OsMeshBus('cross_tab_test_channel');

    const receivedInTabB: unknown[] = [];
    const storageSyncedInTabB: Array<{ gadgetId: string; key: string; value: unknown }> = [];

    tabB.on('expense.added', (payload) => {
      receivedInTabB.push(payload);
    });
    tabB.onStorageSync((gadgetId, key, value) => {
      storageSyncedInTabB.push({ gadgetId, key, value });
    });

    tabA.emit('expense.added', { merchant: 'Blue Bottle', amount: 14.25 });
    tabA.setGadgetStorage('gad_receipts', 'tipPercent', 18);

    await waitFor(() => {
      expect(receivedInTabB).toEqual([{ merchant: 'Blue Bottle', amount: 14.25 }]);
      expect(storageSyncedInTabB).toEqual([
        { gadgetId: 'gad_receipts', key: 'tipPercent', value: 18 },
      ]);
    });

    tabA.close();
    tabB.close();
  });

  it('ranks relevant tools first via BM25 searchTools and supports standalone Global JS tools', async () => {
    const registry = new ToolRegistry();
    registry.registerGlobalTool({
      name: 'currency.splitTip',
      description: 'Calculate per-person bill split with tax and tip percentage',
      actionName: 'splitTip',
      inputSchema: {
        subtotal: { type: 'number', description: 'Subtotal before tip', required: true },
        people: { type: 'integer', description: 'Number of diners', required: true },
      },
      jsImplementation: `
        const perPerson = Number((args.subtotal / Math.max(1, args.people)).toFixed(2));
        return { perPerson };
      `,
    });
    registry.registerGlobalTool({
      name: 'nda.flagIndemnity',
      description: 'Scan legal contract text for uncapped indemnity clauses',
      actionName: 'flagIndemnity',
      inputSchema: {
        clause: { type: 'string', description: 'Legal paragraph', required: true },
      },
      jsImplementation: `return { flagged: args.clause.toLowerCase().includes('indemnify') };`,
    });

    const matches = registry.searchTools('split restaurant bill subtotal per person', 5);
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].name).toBe('currency.splitTip');

    const calcResult = await registry.callTool('currency.splitTip', { subtotal: 90, people: 3 });
    expect(calcResult).toEqual({ perPerson: 30 });

    expect(parseWindowPopoutRoute('/window/gad_receipts_01')).toBe('gad_receipts_01');
    expect(parseSharedGadgetRoute('/g/receipt-splitter-9f2a1b')).toBe('receipt-splitter-9f2a1b');
  });

  it('attaches sender provenance meta on os.bus.emit and enforces pinnedBusSourceGadgetId host filtering', async () => {
    const tabA = new OsMeshBus('provenance_mesh_channel');
    const tabB = new OsMeshBus('provenance_mesh_channel');
    const registry = new ToolRegistry();

    const receivedRemote: Array<{ payload: unknown; meta: unknown }> = [];
    tabB.on('ocr.extracted', (payload, meta) => {
      receivedRemote.push({ payload, meta });
    });

    await dispatchGadgetRpcCall(
      {
        __osBridge: RPC_BRIDGE_CHANNEL,
        direction: 'gadget_to_host',
        instanceNonce: 'nonce_prov',
        gadgetId: SAMPLE_GADGET.id,
        requestId: 'req_bus_prov',
        method: 'bus.emit',
        params: { topic: 'ocr.extracted', payload: { total: 88.5 } },
      },
      {
        gadget: SAMPLE_GADGET,
        meshBus: tabA,
        toolRegistry: registry,
      }
    );

    await waitFor(() => {
      expect(receivedRemote).toHaveLength(1);
      expect(receivedRemote[0].payload).toEqual({ total: 88.5 });
      expect(receivedRemote[0].meta).toMatchObject({
        topic: 'ocr.extracted',
        sourceGadgetId: SAMPLE_GADGET.id,
        sourceSlug: SAMPLE_GADGET.slug,
        sourceTitle: SAMPLE_GADGET.title,
        sourceVersion: SAMPLE_GADGET.version,
      });
    });

    // Mount GadgetSandboxHost pinned exclusively to 'gad_trusted_sender'
    render(
      <GadgetSandboxHost
        gadget={SAMPLE_GADGET}
        instanceNonce="nonce_pin_filter"
        meshBus={tabA}
        toolRegistry={registry}
        pinnedBusSourceGadgetId="gad_trusted_sender"
      />
    );

    const iframe = screen.getByTitle('Note Action Extractor') as HTMLIFrameElement;
    const postSpy = vi.spyOn(iframe.contentWindow!, 'postMessage');

    // Emit from an unpinned sender -> MUST be dropped at host boundary
    tabA.emit(
      'quote.ready',
      { amount: 999 },
      { sourceGadgetId: 'gad_untrusted_other', sourceSlug: 'other-gadget', sourceVersion: 1 }
    );

    // Emit from the pinned sender -> MUST be forwarded with busMeta
    tabA.emit(
      'quote.ready',
      { amount: 250 },
      { sourceGadgetId: 'gad_trusted_sender', sourceSlug: 'trusted-scanner', sourceVersion: 2 }
    );

    const busForwardCalls = postSpy.mock.calls
      .map((call) => call[0] as { eventType?: string; payload?: unknown; busMeta?: unknown })
      .filter((msg) => msg?.eventType === 'bus_event');

    expect(busForwardCalls).toHaveLength(1);
    expect(busForwardCalls[0].payload).toEqual({ amount: 250 });
    expect(busForwardCalls[0].busMeta).toMatchObject({
      topic: 'quote.ready',
      sourceGadgetId: 'gad_trusted_sender',
      sourceSlug: 'trusted-scanner',
      sourceVersion: 2,
    });

    postSpy.mockRestore();
    tabA.close();
    tabB.close();
  });

  it('coalesces duplicate identical ai.nano RPC calls (singleflight), allows up to 3 queued stream frames, and blocks runaway loops (>3)', async () => {
    const meshBus = new OsMeshBus('singleflight_test_channel');
    const registry = new ToolRegistry();
    const resolvers: Array<(val: { data: Record<string, unknown>; source: 'on_device'; latencyMs: number }) => void> = [];
    let executorCallCount = 0;

    const slowNanoExecutor = vi.fn().mockImplementation(() => {
      executorCallCount += 1;
      return new Promise((res) => {
        resolvers.push(res);
      });
    });

    const p1 = dispatchGadgetRpcCall(
      {
        __osBridge: RPC_BRIDGE_CHANNEL,
        direction: 'gadget_to_host',
        instanceNonce: 'nonce_sf',
        gadgetId: SAMPLE_GADGET.id,
        requestId: 'req_1',
        method: 'ai.nano',
        params: { taskId: 'extract_tasks', input: { text: 'Same note' } },
      },
      { gadget: SAMPLE_GADGET, meshBus, toolRegistry: registry, nanoExecutor: slowNanoExecutor }
    );

    // Duplicate click with identical payload -> coalesces onto p1 without calling GPU twice!
    const p2 = dispatchGadgetRpcCall(
      {
        __osBridge: RPC_BRIDGE_CHANNEL,
        direction: 'gadget_to_host',
        instanceNonce: 'nonce_sf',
        gadgetId: SAMPLE_GADGET.id,
        requestId: 'req_2',
        method: 'ai.nano',
        params: { taskId: 'extract_tasks', input: { text: 'Same note' } },
      },
      { gadget: SAMPLE_GADGET, meshBus, toolRegistry: registry, nanoExecutor: slowNanoExecutor }
    );

    // 2nd and 3rd distinct stream frames queue smoothly without throwing an error!
    const pFrame2 = dispatchGadgetRpcCall(
      {
        __osBridge: RPC_BRIDGE_CHANNEL,
        direction: 'gadget_to_host',
        instanceNonce: 'nonce_sf',
        gadgetId: SAMPLE_GADGET.id,
        requestId: 'req_3',
        method: 'ai.nano',
        params: { taskId: 'extract_tasks', input: { text: 'Stream frame 2' } },
      },
      { gadget: SAMPLE_GADGET, meshBus, toolRegistry: registry, nanoExecutor: slowNanoExecutor }
    );
    const pFrame3 = dispatchGadgetRpcCall(
      {
        __osBridge: RPC_BRIDGE_CHANNEL,
        direction: 'gadget_to_host',
        instanceNonce: 'nonce_sf',
        gadgetId: SAMPLE_GADGET.id,
        requestId: 'req_4',
        method: 'ai.nano',
        params: { taskId: 'extract_tasks', input: { text: 'Stream frame 3' } },
      },
      { gadget: SAMPLE_GADGET, meshBus, toolRegistry: registry, nanoExecutor: slowNanoExecutor }
    );

    // 4th distinct concurrent pileup (runaway loop) -> rejected cleanly!
    await expect(
      dispatchGadgetRpcCall(
        {
          __osBridge: RPC_BRIDGE_CHANNEL,
          direction: 'gadget_to_host',
          instanceNonce: 'nonce_sf',
          gadgetId: SAMPLE_GADGET.id,
          requestId: 'req_5',
          method: 'ai.nano',
          params: { taskId: 'extract_tasks', input: { text: 'Runaway frame 4' } },
        },
        { gadget: SAMPLE_GADGET, meshBus, toolRegistry: registry, nanoExecutor: slowNanoExecutor }
      )
    ).rejects.toThrow(/3 tasks queued/i);

    expect(executorCallCount).toBe(3);
    for (const r of resolvers) {
      r({ data: { ok: true }, source: 'on_device', latencyMs: 400 });
    }
    const [r1, r2] = await Promise.all([p1, p2, pFrame2, pFrame3]);
    expect(r1).toEqual(r2);

    meshBus.close();
  });

  it('resolves Dedicated Cross-Origin Sandbox URLs (localhost <-> 127.0.0.1 / sandbox.<domain>), rejects same-origin misconfigurations, and mounts HTML on sandbox.ready', async () => {
    // 1. Local dev automatic cross-origin pairing: localhost:5175 -> 127.0.0.1:8787
    expect(
      resolveIsolatedSandboxOrigin({
        hostOrigin: 'http://localhost:5175',
        hostHostname: 'localhost',
        hostProtocol: 'http:',
        userAgent: 'Mozilla/5.0 Chrome/142.0',
        isOnline: true,
      })
    ).toBe('http://127.0.0.1:8787');

    // 2. Reverse loopback pairing: 127.0.0.1:5175 -> localhost:8787
    expect(
      resolveIsolatedSandboxOrigin({
        hostOrigin: 'http://127.0.0.1:5175',
        hostHostname: '127.0.0.1',
        hostProtocol: 'http:',
        userAgent: 'Mozilla/5.0 Chrome/142.0',
        isOnline: true,
      })
    ).toBe('http://localhost:8787');

    // 3. CRITICAL SECURITY INVARIANT: Rejects same-origin VITE_SANDBOX_ORIGIN so allow-same-origin is NEVER granted on host origin!
    expect(
      resolveIsolatedSandboxOrigin({
        configuredSandboxOrigin: 'https://gadget-os.web.app',
        hostOrigin: 'https://gadget-os.web.app',
        hostHostname: 'gadget-os.web.app',
        hostProtocol: 'https:',
        userAgent: 'Mozilla/5.0 Chrome/142.0',
        isOnline: true,
      })
    ).toBeNull();

    // 4. Accepts distinct production sandbox subdomain
    const prodSandbox = resolveIsolatedSandboxOrigin({
      configuredSandboxOrigin: 'https://sandbox.gadget-os.web.app',
      hostOrigin: 'https://gadget-os.web.app',
      hostHostname: 'gadget-os.web.app',
      hostProtocol: 'https:',
      userAgent: 'Mozilla/5.0 Chrome/142.0',
      isOnline: true,
    });
    expect(prodSandbox).toBe('https://sandbox.gadget-os.web.app');
    expect(
      buildIsolatedGadgetSandboxUrl(prodSandbox!, 'gad_receipt_splitter', 2, 'nonce_iso_1', 'dark')
    ).toBe(
      'https://sandbox.gadget-os.web.app/sandbox/gadgets/gad_receipt_splitter?v=2&nonce=nonce_iso_1&theme=dark'
    );

    // 5. Mounts GadgetSandboxHost in isolated-origin mode and delivers full CSP-locked HTML on sandbox.ready handshake
    const meshBus = new OsMeshBus('isolated_origin_test');
    const registry = new ToolRegistry();

    render(
      <GadgetSandboxHost
        gadget={SAMPLE_GADGET}
        sandboxOrigin="http://127.0.0.1:8787"
        instanceNonce="nonce_iso_boot_1"
        meshBus={meshBus}
        toolRegistry={registry}
      />
    );

    const iframe = screen.getByTitle('Note Action Extractor') as HTMLIFrameElement;
    expect(iframe.getAttribute('data-sandbox-mode')).toBe('isolated-origin');
    expect(iframe.getAttribute('src')).toBe(
      'http://127.0.0.1:8787/sandbox/gadgets/gad_test_1?v=1&nonce=nonce_iso_boot_1&theme=dark'
    );
    expect(iframe.getAttribute('sandbox')).toBe(
      'allow-scripts allow-same-origin allow-forms allow-downloads allow-modals'
    );
    expect(iframe.getAttribute('srcdoc')).toBeNull();

    const postSpy = vi.spyOn(iframe.contentWindow!, 'postMessage');
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: iframe.contentWindow,
          data: {
            __osBridge: RPC_BRIDGE_CHANNEL,
            direction: 'gadget_to_host',
            instanceNonce: 'nonce_iso_boot_1',
            gadgetId: SAMPLE_GADGET.id,
            requestId: 'boot_1',
            method: 'sandbox.ready',
            params: {},
          },
        })
      );
    });

    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        __osBridge: RPC_BRIDGE_CHANNEL,
        direction: 'host_to_gadget',
        instanceNonce: 'nonce_iso_boot_1',
        eventType: 'sandbox_mount_html',
        html: expect.stringContaining(STRICT_GADGET_CSP),
      }),
      'http://127.0.0.1:8787'
    );

    postSpy.mockRestore();
    meshBus.close();
  });

  it('unlocks WebAssembly CSP, filters 3rd-party browser extension errors, and executes window.os.worker.create + window.os.ai.prompt end-to-end', async () => {
    expect(STRICT_GADGET_CSP).toContain("'wasm-unsafe-eval'");
    expect(STRICT_GADGET_CSP).toContain("worker-src 'self' blob:");
    expect(STRICT_GADGET_CSP).toContain("connect-src 'none'");

    const bridgeCode = buildInjectedBridgeScript('gad_worker_demo', 'nonce_worker_1');
    const hostMessages: Array<Record<string, unknown>> = [];
    const winListeners = new Map<string, Array<(ev: unknown) => unknown>>();

    // In-memory Worker polyfill for jsdom executing the exact generated Blob worker source!
    const blobSources = new Map<string, string>();
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    let blobSeq = 0;
    URL.createObjectURL = (blob: Blob | MediaSource) => {
      const url = `blob:http://127.0.0.1:8787/test_${++blobSeq}`;
      // Store text synchronously from FakeBlob below
      blobSources.set(url, (blob as unknown as { __src?: string }).__src ?? '');
      return url;
    };
    URL.revokeObjectURL = (url: string) => {
      blobSources.delete(url);
    };

    class FakeBlob {
      public readonly __src: string;
      constructor(parts: unknown[]) {
        this.__src = parts.map((p) => String(p)).join('');
      }
    }

    class FakeWorker {
      private uiListeners: Array<(ev: { data: unknown }) => void> = [];
      private workerListeners: Array<(ev: { data: unknown }) => void> = [];
      public terminated = false;

      constructor(blobUrl: string) {
        const src = blobSources.get(blobUrl) ?? '';
        const selfScope: Record<string, unknown> = {
          postMessage: (data: unknown) => {
            if (this.terminated) return;
            queueMicrotask(() => {
              this.uiListeners.forEach((fn) => fn({ data }));
            });
          },
          addEventListener: (type: string, fn: (ev: { data: unknown }) => void) => {
            if (type === 'message') this.workerListeners.push(fn);
          },
        };
        selfScope.self = selfScope;
        new Function('self', src)(selfScope);
      }

      addEventListener(type: string, fn: (ev: { data: unknown }) => void) {
        if (type === 'message') this.uiListeners.push(fn);
      }

      postMessage(data: unknown) {
        if (this.terminated) return;
        queueMicrotask(() => {
          this.workerListeners.forEach((fn) => fn({ data }));
        });
      }

      terminate() {
        this.terminated = true;
      }
    }

    const fakeWin: Record<string, unknown> = {
      parent: {
        postMessage: (msg: Record<string, unknown>) => {
          hostMessages.push(msg);
          if (msg.method === 'ai.prompt') {
            queueMicrotask(() => {
              (winListeners.get('message') ?? []).forEach((fn) =>
                fn({
                  data: {
                    __osBridge: RPC_BRIDGE_CHANNEL,
                    direction: 'host_to_gadget',
                    instanceNonce: 'nonce_worker_1',
                    requestId: msg.requestId,
                    eventType: 'rpc_response',
                    ok: true,
                    result: { data: { summary: 'Nano from Worker' }, source: 'on_device', latencyMs: 12 },
                  },
                })
              );
            });
          }
        },
      },
      addEventListener: (type: string, fn: (ev: unknown) => unknown) => {
        if (!winListeners.has(type)) winListeners.set(type, []);
        winListeners.get(type)!.push(fn);
      },
    };
    const fakeDoc = {
      documentElement: { setAttribute: vi.fn(), classList: { toggle: vi.fn() } },
      querySelector: () => null,
    };

    try {
      new Function('window', 'document', 'Blob', 'URL', 'Worker', bridgeCode)(
        fakeWin,
        fakeDoc,
        FakeBlob,
        URL,
        FakeWorker
      );

      // 1. Browser extension errors (e.g. MetaMask chrome-extension://.../inpage.js) are ignored, while real Gadget errors report
      (winListeners.get('unhandledrejection') ?? []).forEach((fn) =>
        fn({
          reason: {
            message: 'Failed to connect to MetaMask',
            stack: 'Error: Failed to connect to MetaMask\n    at Object.connect (chrome-extension://nkbihfbeogaeaoehlefnkodbefgpgknn/inpage.js:9:6166)',
          },
        })
      );
      expect(hostMessages.filter((m) => m.method === 'runtime.error')).toHaveLength(0);

      (winListeners.get('error') ?? []).forEach((fn) =>
        fn({ message: 'ReferenceError: badVar is not defined', filename: 'http://127.0.0.1:8787/sandbox/gadgets/gad_worker_demo' })
      );
      expect(hostMessages.filter((m) => m.method === 'runtime.error')).toHaveLength(1);

      // 2. window.os.worker.create executes background methods, streams events to UI, proxies ctx.os.ai.prompt, and updates window.os.ai.stats()!
      const os = fakeWin.os as {
        ai: {
          stats: () => { localCalls: number; totalCalls: number; estimatedUsdSaved: number };
          onStats: (cb: (s: { localCalls: number }) => void) => () => void;
        };
        ui: {
          icon: (name: string, size?: number) => string;
          toast: (msg: string, variant?: string) => void;
          bindTabs: (root: Element) => { activate: (id: string) => void };
        };
        worker: {
          create: (spec: Record<string, unknown>) => {
            call: (method: string, payload: unknown, transfer?: unknown[]) => Promise<unknown>;
            on: (ev: string, cb: (data: unknown) => void) => () => void;
            terminate: () => void;
          };
        };
      };

      const statSnapshots: number[] = [];
      os.ai.onStats((s) => statSnapshots.push(s.localCalls));

      const workerEvents: unknown[] = [];
      const bgWorker = os.worker.create({
        async analyzeStreamChunk(
          payload: { numbers: number[]; note: string },
          ctx: { emit: (e: string, d: unknown) => void; os: { ai: { prompt: (i: unknown) => Promise<{ data: { summary: string } }> } } }
        ) {
          const sum = payload.numbers.reduce((a, b) => a + b, 0);
          ctx.emit('chunk_progress', { sum });
          const aiRes = await ctx.os.ai.prompt({ text: payload.note });
          return { sum, summary: aiRes.data.summary };
        },
      });

      bgWorker.on('chunk_progress', (d) => workerEvents.push(d));
      const workerResult = await bgWorker.call('analyzeStreamChunk', {
        numbers: [10, 20, 30],
        note: 'Live stream chat chunk',
      });

      expect(workerEvents).toEqual([{ sum: 60 }]);
      expect(workerResult).toEqual({ sum: 60, summary: 'Nano from Worker' });
      expect(os.ai.stats().localCalls).toBe(1);
      expect(os.ai.stats().estimatedUsdSaved).toBeGreaterThan(0);
      expect(statSnapshots).toEqual([1]);
      bgWorker.terminate();

      // 3. Verify Shadcn/Geist CSS components + window.os.ui (icon, bindTabs)
      for (const cls of [
        '.os-app-shell',
        '.os-sidebar',
        '.os-pipeline',
        '.os-step',
        '.os-progress-fill',
        '.os-skeleton',
        '.os-switch',
        '.os-sheet',
        '.os-kanban',
        '.os-toast',
      ]) {
        expect(GADGET_UI_CSS).toContain(cls);
      }
      const svgIcon = os.ui.icon('sparkles', 16);
      expect(svgIcon).toContain('<svg width="16" height="16"');

      const tabDom = document.createElement('div');
      tabDom.innerHTML = `
        <button data-os-tab="feed" class="os-tab active" aria-selected="true">Feed</button>
        <button data-os-tab="metrics" class="os-tab" aria-selected="false">Metrics</button>
        <div data-os-panel="feed" class="os-tab-panel">Feed Body</div>
        <div data-os-panel="metrics" class="os-tab-panel" hidden>Metrics Body</div>
      `;
      const tabsCtrl = os.ui.bindTabs(tabDom);
      tabsCtrl.activate('metrics');
      expect(tabDom.querySelector('[data-os-panel="feed"]')?.hasAttribute('hidden')).toBe(true);
      expect(tabDom.querySelector('[data-os-panel="metrics"]')?.hasAttribute('hidden')).toBe(false);
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });
});
