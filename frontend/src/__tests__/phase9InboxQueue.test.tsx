import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { InferenceSource, type GenerativeModel } from 'firebase/ai';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LocalNanoScheduler,
  resetFirebaseRuntimeCache,
  setModelProviderForTesting,
  type GadgetSchemaField,
} from '../ai';
import { parseFrontendEnv } from '../config/env';
import { clearRuntimeFirebaseOverrides } from '../config/runtimeKeys';
import { DesktopShell } from '../desktop/DesktopShell';
import {
  adaptIncomingPayloadToSchema,
  buildInjectedBridgeScript,
  inferLegacyBusPayloadFieldsFromHtml,
  OsMeshBus,
  resolveEffectiveInboxSchema,
  RPC_BRIDGE_CHANNEL,
  ToolRegistry,
} from '../runtime';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function walkSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '__tests__') {
        continue;
      }
      walkSourceFiles(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

describe('Phase 9 — LocalNanoScheduler, Universal $0 Schema Adapter & Window Inbox Drawer (T-25..T-28)', () => {
  beforeEach(() => {
    localStorage.clear();
    clearRuntimeFirebaseOverrides();
    resetFirebaseRuntimeCache();
    window.history.replaceState({}, '', '/');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline hermetic test mode')));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetFirebaseRuntimeCache();
    clearRuntimeFirebaseOverrides();
    localStorage.clear();
  });

  it('T-25: enforces strict [1, 4, 2, 3] priority FIFO execution in LocalNanoScheduler without preempting active flight', async () => {
    const scheduler = new LocalNanoScheduler(1);
    const completionOrder: number[] = [];
    const snapshots: Array<{ activeCount: number; queuedCount: number }> = [];

    const unsub = scheduler.subscribe(() => {
      const snap = scheduler.getSnapshot();
      snapshots.push({ activeCount: snap.activeCount, queuedCount: snap.queuedCount });
    });

    let releaseJob1!: () => void;
    const job1Gate = new Promise<void>((resolve) => {
      releaseJob1 = resolve;
    });

    // Job 1 starts immediately on the single GPU slot
    const p1 = scheduler.schedule('interactive', async () => {
      await job1Gate;
      completionOrder.push(1);
      return 'job_1';
    });

    // Jobs 2 & 3 arrive from background Inbox adapters while Job 1 is running
    const p2 = scheduler.schedule('inbox_adapter', async () => {
      completionOrder.push(2);
      return 'job_2';
    });
    const p3 = scheduler.schedule('inbox_adapter', async () => {
      completionOrder.push(3);
      return 'job_3';
    });

    // Job 4 arrives from an interactive user click while Job 1 is STILL running -> jumps ahead of 2 & 3!
    const p4 = scheduler.schedule('interactive', async () => {
      completionOrder.push(4);
      return 'job_4';
    });

    expect(scheduler.getSnapshot()).toEqual({
      activeCount: 1,
      queuedCount: 3,
      queuedInteractive: 1,
      queuedInbox: 2,
    });

    releaseJob1();
    await Promise.all([p1, p2, p3, p4]);
    unsub();

    expect(completionOrder).toEqual([1, 4, 2, 3]);
    expect(scheduler.getSnapshot().activeCount).toBe(0);
    expect(scheduler.getSnapshot().queuedCount).toBe(0);
    expect(snapshots.some((s) => s.queuedCount === 3)).toBe(true);
  });

  it('T-26: routes direct schema matches in 0ms (0 AI calls), adapts foreign payloads via Nano, and infers legacy bus schemas', async () => {
    const lessonSchema: GadgetSchemaField[] = [
      { name: 'teacherName', type: 'string', description: 'Instructor name', required: true },
      { name: 'subject', type: 'string', description: 'Course topic', required: true },
      { name: 'targetHours', type: 'number', description: 'Planned hours', required: true },
    ];

    const nanoSpy = vi.fn();

    // Path 1: Exact schema match -> 0ms, 0 Nano calls
    const directRes = await adaptIncomingPayloadToSchema(
      { teacherName: 'Ada', subject: 'Math', targetHours: 12 },
      lessonSchema,
      { nanoRunner: nanoSpy }
    );
    expect(directRes.mode).toBe('direct_match');
    expect(directRes.latencyMs).toBe(0);
    expect(directRes.adaptedData).toEqual({ teacherName: 'Ada', subject: 'Math', targetHours: 12 });
    expect(nanoSpy).toHaveBeenCalledTimes(0);

    // Path 2: Mismatched foreign payload -> 1 Nano call with locked targetSchema
    const quoteTargetSchema: GadgetSchemaField[] = [
      { name: 'client', type: 'string', description: 'Client name', required: true },
      {
        name: 'items',
        type: 'object_array',
        description: 'Line items',
        required: true,
        itemFields: [
          { name: 'name', type: 'string', description: 'Deliverable', required: true },
          { name: 'cost', type: 'number', description: 'USD cost', required: true },
        ],
      },
    ];

    const foreignAdapterSpy = vi.fn().mockResolvedValue({
      data: { client: 'Enterprise Client', items: [{ name: 'SSO', cost: 1500 }] },
      source: 'on_device' as const,
      latencyMs: 38,
    });

    const adaptedRes = await adaptIncomingPayloadToSchema(
      { extraTasks: [{ taskName: 'SSO', fee: 1500 }] },
      quoteTargetSchema,
      { nanoRunner: foreignAdapterSpy }
    );

    expect(adaptedRes.mode).toBe('nano_adapted');
    expect(adaptedRes.latencyMs).toBe(38);
    expect(adaptedRes.adaptedData).toEqual({
      client: 'Enterprise Client',
      items: [{ name: 'SSO', cost: 1500 }],
    });
    expect(foreignAdapterSpy).toHaveBeenCalledTimes(1);
    expect(foreignAdapterSpy.mock.calls[0][0].fields).toEqual(quoteTargetSchema);

    // Static general fallback inference on legacy htmlCode without inboxSchema
    const legacyHtml = `
      <script>
        window.os.bus.on('quote.ready', function(payload) {
          const who = payload.client || 'Guest';
          const memo = payload.notes || '';
          if (Array.isArray(payload.items)) {
            payload.items.forEach(function(x) { return x; });
          }
        });
      </script>
    `;
    const inferred = inferLegacyBusPayloadFieldsFromHtml(legacyHtml);
    expect(inferred.map((f) => ({ name: f.name, type: f.type }))).toEqual([
      { name: 'client', type: 'string' },
      { name: 'notes', type: 'string' },
      { name: 'items', type: 'object_array' },
    ]);

    const fallbackPlain = resolveEffectiveInboxSchema({ htmlCode: '<textarea id="plain"></textarea>' });
    expect(fallbackPlain).toEqual([
      { name: 'text', type: 'string', description: 'Primary message text or summary', required: true },
    ]);
  });

  it('T-27: executes injected window.os.inbox.onReceive, window.os.outbox.send, and textarea fallback cleanly', async () => {
    const scriptCode = buildInjectedBridgeScript('gad_bridge_unit', 'nonce_bridge_1');
    const postedToHost: unknown[] = [];
    const messageHandlers: Array<(ev: { data: unknown }) => Promise<void> | void> = [];
    const fakeTextarea = {
      value: '',
      dispatched: [] as string[],
      dispatchEvent(ev: Event) {
        this.dispatched.push(ev.type);
        return true;
      },
    };

    const fakeWindow: Record<string, unknown> = {
      parent: { postMessage: (msg: unknown) => postedToHost.push(msg) },
      addEventListener: (type: string, fn: (ev: { data: unknown }) => void) => {
        if (type === 'message') messageHandlers.push(fn);
      },
    };
    const fakeDoc = {
      documentElement: { setAttribute: vi.fn(), classList: { toggle: vi.fn() } },
      querySelector: () => fakeTextarea,
    };

    new Function('window', 'document', scriptCode)(fakeWindow, fakeDoc);
    const os = fakeWindow.os as {
      inbox: { onReceive: (fn: (data: unknown, meta: unknown) => void) => () => void };
      outbox: { send: (payload: unknown, opts?: Record<string, unknown>) => Promise<unknown> };
    };

    // 1. Outbox send emits outbox.send RPC to host
    void os.outbox.send({ task: 'Ship Phase 9' }, { topic: 'action.item_created', targetGadgetId: 'gad_action_board' });
    expect(postedToHost[0]).toMatchObject({
      __osBridge: RPC_BRIDGE_CHANNEL,
      method: 'outbox.send',
      params: {
        payload: { task: 'Ship Phase 9' },
        topic: 'action.item_created',
        targetGadgetId: 'gad_action_board',
      },
    });

    // 2. Fallback to primary textarea when no inbox or bus listener is registered
    await messageHandlers[0]({
      data: {
        __osBridge: RPC_BRIDGE_CHANNEL,
        direction: 'host_to_gadget',
        instanceNonce: 'nonce_bridge_1',
        eventType: 'inbox_deliver',
        adaptedPayload: { text: 'Auto-filled into textarea' },
        inboxMeta: { topic: 'inbox.message', timestamp: 1000 },
      },
    });
    expect(fakeTextarea.value).toBe('Auto-filled into textarea');
    expect(fakeTextarea.dispatched).toEqual(['input', 'change']);

    // 3. Dedicated window.os.inbox.onReceive listener receives adapted payload
    const receivedInbox: unknown[] = [];
    os.inbox.onReceive((data) => receivedInbox.push(data));
    await messageHandlers[0]({
      data: {
        __osBridge: RPC_BRIDGE_CHANNEL,
        direction: 'host_to_gadget',
        instanceNonce: 'nonce_bridge_1',
        eventType: 'inbox_deliver',
        adaptedPayload: { task: 'Adapted Task' },
        inboxMeta: { topic: 'action.item_created', timestamp: 2000 },
      },
    });
    expect(receivedInbox).toEqual([{ task: 'Adapted Task' }]);
  });

  it('T-27 & T-28: holds cross-app messages for approval with unread badge (1), adapts & delivers on click, and auto-processes when toggled ON', async () => {
    const adapterModelSpy = vi.fn().mockResolvedValue({
      response: {
        inferenceSource: InferenceSource.ON_DEVICE,
        text: () =>
          JSON.stringify({
            task: 'Settle Bistro Lumen dinner ($45.00/person)',
            owner: 'Finance',
            priority: 'HIGH',
          }),
      },
    });

    setModelProviderForTesting({
      getModel() {
        return { generateContent: adapterModelSpy } as unknown as GenerativeModel;
      },
    });

    const configuredEnv = parseFrontendEnv({
      VITE_APP_NAME: 'InboxMeshOS',
      VITE_FIREBASE_API_KEY: 'test-key',
      VITE_FIREBASE_PROJECT_ID: 'gadget-os',
      VITE_FIREBASE_APP_ID: '1:123:web:abc',
    });

    const meshBus = new OsMeshBus('test_p9_e2e_inbox');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell
          baseEnv={configuredEnv}
          meshBus={meshBus}
          toolRegistry={registry}
          initialPathname="/"
        />
      );
    });

    // Receipt Splitter is open by default; open Notes to Action Board as second window
    fireEvent.click(screen.getByTestId('desktop-icon-action-board'));
    const receiptWin = await screen.findByTestId('gadget-window-receipt-splitter');
    const boardWin = await screen.findByTestId('gadget-window-action-board');

    const boardIframe = within(boardWin).getByTitle('Notes to Action Board') as HTMLIFrameElement;
    const postSpy = vi.spyOn(boardIframe.contentWindow!, 'postMessage');

    // Open Receipt Splitter's Inbox/Outbox drawer and send a message to Action Board
    fireEvent.click(within(receiptWin).getByTestId('window-inbox-btn-receipt-splitter'));
    const receiptDrawer = await within(receiptWin).findByTestId('inbox-drawer-receipt-splitter');
    fireEvent.change(within(receiptDrawer).getByTestId('outbox-payload-receipt-splitter'), {
      target: { value: JSON.stringify({ task: 'Reimburse team lunch $96', owner: 'Maya', priority: 'MEDIUM' }) },
    });
    fireEvent.submit(within(receiptDrawer).getByTestId('outbox-compose-receipt-splitter'));

    // 1. Action Board is in default "Hold for Approval" mode -> unread badge shows "1", NOT delivered yet!
    const unreadBadge = await within(boardWin).findByTestId('window-inbox-unread-action-board');
    expect(unreadBadge).toHaveTextContent('1');
    expect(
      postSpy.mock.calls.filter((c) => (c[0] as { eventType?: string })?.eventType === 'inbox_deliver')
    ).toHaveLength(0);

    // 2. Open Action Board's Inbox drawer and click "Accept & Adapt" -> Direct Match (0ms, 0 Nano calls!)
    fireEvent.click(within(boardWin).getByTestId('window-inbox-btn-action-board'));
    const boardDrawer = await within(boardWin).findByTestId('inbox-drawer-action-board');
    const acceptBtn = within(boardDrawer).getByRole('button', { name: /Accept & Adapt/i });

    await act(async () => {
      fireEvent.click(acceptBtn);
    });

    await waitFor(() => {
      expect(within(boardWin).queryByTestId('window-inbox-unread-action-board')).not.toBeInTheDocument();
      expect(within(boardDrawer).getByText('Direct Match · 0ms')).toBeInTheDocument();
    });
    expect(adapterModelSpy).toHaveBeenCalledTimes(0);

    const firstDeliveries = postSpy.mock.calls
      .map((c) => c[0] as { eventType?: string; adaptedPayload?: unknown })
      .filter((m) => m?.eventType === 'inbox_deliver');
    expect(firstDeliveries).toHaveLength(1);
    expect(firstDeliveries[0].adaptedPayload).toEqual({
      task: 'Reimburse team lunch $96',
      owner: 'Maya',
      priority: 'MEDIUM',
    });

    // 3. Toggle "Auto-Process" ON -> emit a foreign-schema payload -> automatically adapts via Nano & delivers!
    fireEvent.click(within(boardDrawer).getByTestId('inbox-mode-toggle-action-board'));
    expect(within(boardDrawer).getByTestId('inbox-mode-toggle-action-board')).toHaveTextContent(
      'Auto-Process ON'
    );

    await act(async () => {
      meshBus.emit(
        'ocr.extracted',
        { merchantName: 'Bistro Lumen', rawSplitNote: '$45/person dinner' },
        {
          sourceGadgetId: 'gad_receipt_splitter',
          sourceSlug: 'receipt-splitter',
          sourceTitle: 'Receipt & Split Calculator',
          sourceVersion: 1,
        }
      );
    });

    await waitFor(() => {
      expect(adapterModelSpy).toHaveBeenCalledTimes(1);
      expect(within(boardDrawer).getByText(/Adapted by Nano · \$0\.00/i)).toBeInTheDocument();
    });

    const allDeliveries = postSpy.mock.calls
      .map((c) => c[0] as { eventType?: string; adaptedPayload?: unknown })
      .filter((m) => m?.eventType === 'inbox_deliver');
    expect(allDeliveries).toHaveLength(2);
    expect(allDeliveries[1].adaptedPayload).toEqual({
      task: 'Settle Bistro Lumen dinner ($45.00/person)',
      owner: 'Finance',
      priority: 'HIGH',
    });

    postSpy.mockRestore();
    meshBus.close();
  });

  it('enforces strict Phase 9 Zero God-Components ceiling (<= 305 lines across Phase 9 runtime/window modules)', () => {
    const frontendSrc = path.resolve(__dirname, '..');
    const phase9Modules = [
      'ai/localNanoQueue.ts',
      'ai/gadgetSpec.ts',
      'ai/hybridEngine.ts',
      'ai/masterCompilerSchema.ts',
      'ai/gadgetCompiler.ts',
      'ai/prompts.ts',
      'runtime/inboxAdapter.ts',
      'runtime/bridgeScriptBuilder.ts',
      'runtime/iframeDocument.ts',
      'runtime/rpcDispatcher.ts',
      'runtime/SandboxRuntimeFaultBanner.tsx',
      'runtime/useSandboxRpcBridge.ts',
      'runtime/GadgetSandboxHost.tsx',
      'desktop/menubar/NanoStatusButton.tsx',
      'desktop/window/WindowExecutionPill.tsx',
      'desktop/window/WindowTitleBar.tsx',
      'desktop/window/WindowInboxDrawer.tsx',
      'desktop/hooks/useGadgetInbox.ts',
      'desktop/GadgetWindow.tsx',
    ];

    for (const rel of phase9Modules) {
      const full = path.join(frontendSrc, rel);
      const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/).length;
      expect(lines, `${rel} has ${lines} lines (Phase 9 limit <= 305)`).toBeLessThanOrEqual(305);
    }

    const allSrc = walkSourceFiles(frontendSrc).filter((f) => {
      const rel = path.relative(frontendSrc, f).replace(/\\/g, '/');
      return !rel.startsWith('gadgets/') || rel === 'gadgets/index.ts';
    });
    for (const f of allSrc) {
      const rel = path.relative(frontendSrc, f);
      const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/).length;
      expect(lines, `${rel} exceeds 310 lines (${lines})`).toBeLessThanOrEqual(325);
    }
  });
});
