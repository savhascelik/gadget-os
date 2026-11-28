import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { InferenceSource, type GenerativeModel } from 'firebase/ai';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetFirebaseRuntimeCache, setModelProviderForTesting } from '../ai';
import { parseFrontendEnv } from '../config/env';
import { clearRuntimeFirebaseOverrides } from '../config/runtimeKeys';
import { DesktopShell } from '../desktop/DesktopShell';
import {
  canonicalPayloadHash,
  doesGadgetListenToTopic,
  formatHumanPayloadPreview,
  formatRelativeMessageAge,
  INBOX_EXPIRE_AFTER_MS,
  INBOX_STALE_AFTER_MS,
  isInboxItemStale,
  shouldAcceptIncomingBusMessage,
  upsertIncomingInboxMessage,
  type InboxMessageItem,
} from '../desktop/inboxLifecycle';
import {
  clearActiveNanoFlightForTesting,
  OsMeshBus,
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

function makeItem(overrides: Partial<InboxMessageItem> & { id: string; timestamp: number }): InboxMessageItem {
  const topic = overrides.topic ?? 'slider.split';
  return {
    topic,
    rawPayload: { subtotal: 50 },
    meta: {
      topic,
      timestamp: overrides.timestamp,
      sourceGadgetId: 'gad_receipt_splitter',
      sourceSlug: 'receipt-splitter',
      sourceTitle: 'Receipt & Split Calculator',
    },
    status: 'pending',
    senderTitle: 'Receipt & Split Calculator',
    senderSlug: 'receipt-splitter',
    ...overrides,
  };
}

describe('Phase 10 — Messenger Share Bar, Stream Coalescing, Spam-Free Routing & Stale Lifecycle (T-29..T-32)', () => {
  beforeEach(() => {
    localStorage.clear();
    clearRuntimeFirebaseOverrides();
    resetFirebaseRuntimeCache();
    clearActiveNanoFlightForTesting();
    window.history.replaceState({}, '', '/');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline hermetic test mode')));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    resetFirebaseRuntimeCache();
    clearRuntimeFirebaseOverrides();
    clearActiveNanoFlightForTesting();
    localStorage.clear();
  });

  it('T-29: canonical hash invariance, duplicate suppression, burst stream coalescing, stale/expiry, and spam-free routing', () => {
    // 1. Canonical hash key-order invariance
    const h1 = canonicalPayloadHash({ b: 2, a: 1, nested: { z: 'ok', y: [1, 2] } });
    const h2 = canonicalPayloadHash({ a: 1, nested: { y: [1, 2], z: 'ok' }, b: 2 });
    expect(h1).toBe(h2);

    // 2. Exact duplicate suppression (pending -> repeatCount: 2, delivered -> does NOT re-trigger Nano)
    const first = upsertIncomingInboxMessage(
      [],
      makeItem({ id: 'm1', timestamp: 1_000, rawPayload: { a: 1, b: 2 } })
    );
    expect(first.items).toHaveLength(1);
    expect(first.items[0].repeatCount).toBe(1);

    const dupPending = upsertIncomingInboxMessage(
      first.items,
      makeItem({ id: 'm2', timestamp: 1_500, rawPayload: { b: 2, a: 1 } })
    );
    expect(dupPending.items).toHaveLength(1);
    expect(dupPending.items[0].id).toBe('m1');
    expect(dupPending.items[0].repeatCount).toBe(2);
    expect(dupPending.items[0].timestamp).toBe(1_500);

    const deliveredItems: InboxMessageItem[] = [
      { ...dupPending.items[0], status: 'delivered', adaptationMode: 'nano_adapted', latencyMs: 25 },
    ];
    const dupDelivered = upsertIncomingInboxMessage(
      deliveredItems,
      makeItem({ id: 'm3', timestamp: 2_000, status: 'adapting', rawPayload: { a: 1, b: 2 } })
    );
    expect(dupDelivered.items).toHaveLength(1);
    expect(dupDelivered.items[0].status).toBe('delivered');
    expect(dupDelivered.items[0].repeatCount).toBe(3);
    expect(dupDelivered.shouldAutoTrigger).toBe(false);

    // Revives dismissed item when identical payload is sent again
    const dismissedItems: InboxMessageItem[] = [{ ...first.items[0], status: 'dismissed' }];
    const revived = upsertIncomingInboxMessage(
      dismissedItems,
      makeItem({ id: 'm4', timestamp: 2_500, status: 'pending', rawPayload: { b: 2, a: 1 } })
    );
    expect(revived.items[0].status).toBe('pending');
    expect(revived.items[0].repeatCount).toBe(2);

    // 3. Rapid continuous bus.emit burst coalescing vs distinct inbox.message sends
    let streamQueue: InboxMessageItem[] = [];
    for (const [idx, tip] of [15, 18, 22].entries()) {
      const res = upsertIncomingInboxMessage(
        streamQueue,
        makeItem({
          id: `burst_${idx}`,
          topic: 'split.live_slider',
          timestamp: 10_000 + idx * 450,
          rawPayload: { tipPercent: tip },
        })
      );
      streamQueue = res.items;
    }
    expect(streamQueue).toHaveLength(1);
    expect(streamQueue[0].coalescedCount).toBe(3);
    expect(streamQueue[0].rawPayload).toEqual({ tipPercent: 22 });

    // Distinct intentional Outbox messages (inbox.message) stay separate even within 200ms
    const outbox1 = upsertIncomingInboxMessage(
      [],
      makeItem({
        id: 'out_1',
        topic: 'inbox.message',
        timestamp: 20_000,
        rawPayload: { task: 'Pay venue deposit' },
        meta: { topic: 'inbox.message', timestamp: 20_000, sourceGadgetId: 'gad_receipt_splitter' },
      })
    );
    const outbox2 = upsertIncomingInboxMessage(
      outbox1.items,
      makeItem({
        id: 'out_2',
        topic: 'inbox.message',
        timestamp: 20_200,
        rawPayload: { task: 'Book catering van' },
        meta: { topic: 'inbox.message', timestamp: 20_200, sourceGadgetId: 'gad_receipt_splitter' },
      })
    );
    expect(outbox2.items).toHaveLength(2);

    // 4. Stale detection (>= 5m), relative age, human preview, and auto-expiry (> 30m)
    const baseItem = makeItem({ id: 'age_1', timestamp: 1_000 });
    expect(isInboxItemStale(baseItem, 1_000 + INBOX_STALE_AFTER_MS - 1)).toBe(false);
    expect(isInboxItemStale(baseItem, 1_000 + INBOX_STALE_AFTER_MS)).toBe(true);
    expect(isInboxItemStale({ ...baseItem, status: 'delivered' }, 1_000 + INBOX_STALE_AFTER_MS * 2)).toBe(false);

    expect(formatRelativeMessageAge(10_000, 30_000)).toBe('Just now');
    expect(formatRelativeMessageAge(10_000, 10_000 + 6 * 60_000)).toBe('6m ago');
    expect(formatRelativeMessageAge(10_000, 10_000 + 125 * 60_000)).toBe('2h ago');
    expect(
      formatHumanPayloadPreview({
        merchant: 'Bistro Lumen',
        subtotal: 96,
        items: [{ name: 'Pasta' }, { name: 'Salad' }],
      })
    ).toBe('merchant: Bistro Lumen · subtotal: 96 · items: 2 entries');

    const afterExpiry = upsertIncomingInboxMessage(
      [baseItem],
      makeItem({ id: 'fresh_after_31m', timestamp: 1_000 + INBOX_EXPIRE_AFTER_MS + 5_000 }),
      { nowMs: 1_000 + INBOX_EXPIRE_AFTER_MS + 5_000 }
    );
    expect(afterExpiry.items.map((i) => i.id)).toEqual(['fresh_after_31m']);

    // 5. Spam-free routing
    const standaloneReadOnlyGadget = {
      id: 'gad_clock',
      slug: 'world-clock',
      inboxSchema: [],
      htmlCode: '<div class="os-card">12:00 UTC</div>',
    };
    expect(
      shouldAcceptIncomingBusMessage({
        selfGadget: standaloneReadOnlyGadget,
        meta: { topic: 'split.live_slider', timestamp: 100, sourceGadgetId: 'gad_receipt_splitter' },
      })
    ).toBe(false);
    expect(
      shouldAcceptIncomingBusMessage({
        selfGadget: standaloneReadOnlyGadget,
        meta: {
          topic: 'outbox.result',
          timestamp: 100,
          sourceGadgetId: 'gad_receipt_splitter',
          targetGadgetId: 'gad_clock',
        },
      })
    ).toBe(true);
    expect(doesGadgetListenToTopic("window.os.bus.on('quote.ready', fn)", 'quote.ready')).toBe(true);
    expect(doesGadgetListenToTopic("window.os.bus.on('quote.ready', fn)", 'other.topic')).toBe(false);
  });

  it('T-30 & T-31: captures ai.nano output into Ready to Send card, delivers 1-click Send Result without spamming 3rd window, and Auto-Forwards subsequent outputs', async () => {
    let callIdx = 0;
    const nanoModelSpy = vi.fn().mockImplementation(async () => {
      callIdx += 1;
      const payload =
        callIdx === 1
          ? {
              merchant: 'Bistro Lumen',
              currency: '$',
              subtotal: 96,
              tax: 8.5,
              lineItems: [
                { name: 'Risotto', price: 48 },
                { name: 'Tiramisu', price: 48 },
              ],
            }
          : {
              merchant: 'Cafe Sol',
              currency: '$',
              subtotal: 42,
              tax: 3.5,
              lineItems: [{ name: 'Cold Brew', price: 42 }],
            };
      return {
        response: {
          inferenceSource: InferenceSource.ON_DEVICE,
          text: () => JSON.stringify(payload),
        },
      };
    });

    setModelProviderForTesting({
      getModel() {
        return { generateContent: nanoModelSpy } as unknown as GenerativeModel;
      },
    });

    const configuredEnv = parseFrontendEnv({
      VITE_APP_NAME: 'MessengerOS',
      VITE_FIREBASE_API_KEY: 'test-key',
      VITE_FIREBASE_PROJECT_ID: 'gadget-os',
      VITE_FIREBASE_APP_ID: '1:123:web:abc',
    });

    const meshBus = new OsMeshBus('test_p10_share_autoforward');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell
          baseEnv={configuredEnv}
          meshBus={meshBus}
          toolRegistry={registry}
          initialPathname="/studio"
        />
      );
    });

    // Open Action Board (2nd window) and NDA Scanner (3rd window) alongside Receipt Splitter (1st window)
    fireEvent.click(screen.getByTestId('desktop-icon-action-board'));
    fireEvent.click(screen.getByTestId('desktop-icon-nda-scanner'));

    const receiptWin = await screen.findByTestId('gadget-window-receipt-splitter');
    const boardWin = await screen.findByTestId('gadget-window-action-board');
    const ndaWin = await screen.findByTestId('gadget-window-nda-scanner');

    const receiptIframe = within(receiptWin).getByTitle('Receipt & Split Calculator') as HTMLIFrameElement;
    const nonceMatch = /nonce_gad_receipt_splitter_[a-zA-Z0-9_-]+/.exec(
      receiptIframe.getAttribute('srcdoc') ?? ''
    );
    expect(nonceMatch).not.toBeNull();
    const receiptNonce = nonceMatch![0];

    // 1. Trigger ai.nano inside Receipt Splitter -> populates latestOutput in host window
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: receiptIframe.contentWindow,
          data: {
            __osBridge: RPC_BRIDGE_CHANNEL,
            direction: 'gadget_to_host',
            instanceNonce: receiptNonce,
            gadgetId: 'gad_receipt_splitter',
            requestId: 'rpc_p10_nano_1',
            method: 'ai.nano',
            params: { taskId: 'extract_receipt', input: { text: 'Bistro Lumen $96' } },
          },
        })
      );
    });

    fireEvent.click(within(receiptWin).getByTestId('window-inbox-btn-receipt-splitter'));
    const receiptDrawer = await within(receiptWin).findByTestId('inbox-drawer-receipt-splitter');

    const readyCard = await within(receiptDrawer).findByTestId('outbox-latest-card-receipt-splitter');
    expect(readyCard).toHaveTextContent('Ready to Send');
    expect(readyCard).toHaveTextContent('merchant: Bistro Lumen · currency: $ · subtotal: 96');

    // 2. Select Action Board as recipient and click 1-Click "Send Result"
    const targetSelect = within(receiptDrawer).getByTestId('outbox-target-receipt-splitter');
    expect(within(targetSelect).getByText('To: Notes to Action Board (Open)')).toBeInTheDocument();
    fireEvent.change(targetSelect, { target: { value: 'gad_action_board' } });

    fireEvent.click(within(receiptDrawer).getByTestId('outbox-send-latest-receipt-splitter'));

    expect(within(receiptDrawer).getByTestId('outbox-sent-receipt-receipt-splitter')).toHaveTextContent(
      'Sent to Notes to Action Board'
    );
    expect(await within(boardWin).findByTestId('window-inbox-unread-action-board')).toHaveTextContent('1');
    // 3rd open window (NDA Scanner) is NEVER spammed!
    expect(within(ndaWin).queryByTestId('window-inbox-unread-nda-scanner')).not.toBeInTheDocument();

    // 3. Toggle Auto-Forward ON -> subsequent ai.nano output pipes automatically to Action Board!
    const autoForwardBtn = within(receiptDrawer).getByTestId('outbox-autoforward-toggle-receipt-splitter');
    fireEvent.click(autoForwardBtn);
    expect(autoForwardBtn).toHaveAttribute('aria-pressed', 'true');
    expect(autoForwardBtn).toHaveTextContent('Auto-Forward ON');
    expect(localStorage.getItem('gadgetos:outbox_autoforward:gad_receipt_splitter')).toBe('gad_action_board');

    // Toggling Auto-Forward ON must NOT re-send the already-produced Bistro Lumen payload
    expect(within(boardWin).getByTestId('window-inbox-unread-action-board')).toHaveTextContent('1');

    // Run 2nd ai.nano task -> Cafe Sol automatically forwards to Action Board!
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: receiptIframe.contentWindow,
          data: {
            __osBridge: RPC_BRIDGE_CHANNEL,
            direction: 'gadget_to_host',
            instanceNonce: receiptNonce,
            gadgetId: 'gad_receipt_splitter',
            requestId: 'rpc_p10_nano_2',
            method: 'ai.nano',
            params: { taskId: 'extract_receipt', input: { text: 'Cafe Sol $42' } },
          },
        })
      );
    });

    await waitFor(() => {
      expect(within(boardWin).getByTestId('window-inbox-unread-action-board')).toHaveTextContent('2');
    });
    expect(within(ndaWin).queryByTestId('window-inbox-unread-nda-scanner')).not.toBeInTheDocument();

    meshBus.close();
  });

  it('T-32: flags pending items Stale after 5 minutes, skips stale items on Accept All while delivering fresh items, and removes stale items on Clear Stale', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-25T12:00:00Z'));

    const configuredEnv = parseFrontendEnv({ VITE_APP_NAME: 'StaleLifecycleOS' });
    const meshBus = new OsMeshBus('test_p10_stale_ux');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell
          baseEnv={configuredEnv}
          meshBus={meshBus}
          toolRegistry={registry}
          initialPathname="/studio"
        />
      );
    });

    fireEvent.click(screen.getByTestId('desktop-icon-action-board'));
    const boardWin = screen.getByTestId('gadget-window-action-board');
    const boardIframe = within(boardWin).getByTitle('Notes to Action Board') as HTMLIFrameElement;
    const postSpy = vi.spyOn(boardIframe.contentWindow!, 'postMessage');

    // 1. Emit message #1 at t = 0
    await act(async () => {
      meshBus.emit(
        'inbox.message',
        { task: 'Stale morning reminder', owner: 'Ops', priority: 'LOW' },
        {
          sourceGadgetId: 'gad_receipt_splitter',
          sourceSlug: 'receipt-splitter',
          sourceTitle: 'Receipt & Split Calculator',
          targetGadgetId: 'gad_action_board',
        }
      );
    });

    // 2. Advance clock 6 minutes -> 30s interval ticks and marks message #1 Stale
    await act(async () => {
      vi.advanceTimersByTime(6 * 60 * 1000);
    });

    fireEvent.click(within(boardWin).getByTestId('window-inbox-btn-action-board'));
    const boardDrawer = within(boardWin).getByTestId('inbox-drawer-action-board');
    expect(within(boardDrawer).getByText('Stale · 6m ago')).toBeInTheDocument();
    expect(within(boardDrawer).getByTestId('inbox-clear-stale-action-board')).toHaveTextContent(
      'Clear Stale (1)'
    );
    expect(within(boardDrawer).queryByTestId('inbox-accept-all-action-board')).not.toBeInTheDocument();

    // 3. Emit fresh message #2 at t = 6m
    await act(async () => {
      meshBus.emit(
        'inbox.message',
        { task: 'Fresh afternoon settlement', owner: 'Ada', priority: 'HIGH' },
        {
          sourceGadgetId: 'gad_receipt_splitter',
          sourceSlug: 'receipt-splitter',
          sourceTitle: 'Receipt & Split Calculator',
          targetGadgetId: 'gad_action_board',
        }
      );
    });

    expect(within(boardDrawer).getByText('Unread · Just now')).toBeInTheDocument();
    const acceptAllBtn = within(boardDrawer).getByTestId('inbox-accept-all-action-board');
    expect(acceptAllBtn).toHaveTextContent('Accept All (1)');

    // 4. Click Accept All -> ONLY fresh message #2 is delivered; stale message #1 stays untouched!
    await act(async () => {
      fireEvent.click(acceptAllBtn);
    });

    const deliveries = postSpy.mock.calls
      .map((c) => c[0] as { eventType?: string; adaptedPayload?: unknown })
      .filter((m) => m?.eventType === 'inbox_deliver');
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0].adaptedPayload).toEqual({
      task: 'Fresh afternoon settlement',
      owner: 'Ada',
      priority: 'HIGH',
    });
    expect(within(boardDrawer).getByText('Delivered')).toBeInTheDocument();
    expect(within(boardDrawer).getByText('Stale · 6m ago')).toBeInTheDocument();

    // 5. Click Clear Stale -> stale item is dismissed cleanly
    fireEvent.click(within(boardDrawer).getByTestId('inbox-clear-stale-action-board'));
    expect(within(boardDrawer).queryByText('Stale · 6m ago')).not.toBeInTheDocument();
    expect(within(boardDrawer).queryByTestId('inbox-clear-stale-action-board')).not.toBeInTheDocument();

    postSpy.mockRestore();
    meshBus.close();
  });

  it('enforces Phase 10 Zero God-Components line ceilings, zero emojis, and 100% English UI compliance', () => {
    const frontendSrc = path.resolve(__dirname, '..');
    const strictTargets: Array<[string, number]> = [
      ['desktop/inboxLifecycle.ts', 230],
      ['desktop/hooks/useGadgetInbox.ts', 285],
      ['desktop/window/WindowOutboxBar.tsx', 190],
      ['desktop/window/WindowInboxDrawer.tsx', 245],
      ['desktop/GadgetWindow.tsx', 305],
      ['pwa/StandalonePwaView.tsx', 305],
      ['runtime/rpcDispatcher.ts', 305],
      ['runtime/useSandboxRpcBridge.ts', 305],
      ['runtime/GadgetSandboxHost.tsx', 305],
    ];

    for (const [rel, limit] of strictTargets) {
      const full = path.join(frontendSrc, rel);
      const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/).length;
      expect(lines, `${rel} has ${lines} lines (limit <= ${limit})`).toBeLessThanOrEqual(limit);
    }

    const emojiRegex = /\p{Extended_Pictographic}/u;
    const allSrc = walkSourceFiles(frontendSrc).filter((f) => {
      const rel = path.relative(frontendSrc, f).replace(/\\/g, '/');
      return !rel.startsWith('gadgets/') || rel === 'gadgets/index.ts';
    });

    for (const f of allSrc) {
      const rel = path.relative(frontendSrc, f);
      const content = fs.readFileSync(f, 'utf8');
      const lines = content.split(/\r?\n/).length;
      expect(lines, `${rel} exceeds 315 lines (${lines})`).toBeLessThanOrEqual(315);
      expect(emojiRegex.test(content), `Found banned emoji in ${rel}`).toBe(false);
    }
  });
});
