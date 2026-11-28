import { type GenerativeModel } from 'firebase/ai';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetFirebaseRuntimeCache, setModelProviderForTesting } from '../ai/firebaseClient';
import { parseFrontendEnv } from '../config/env';
import { clearRuntimeFirebaseOverrides } from '../config/runtimeKeys';
import { CommandDock } from '../desktop/CommandDock';
import { DesktopShell } from '../desktop/DesktopShell';
import { createEnDictionary } from '../i18n/en';
import { GadgetSandboxHost, OsMeshBus, RPC_BRIDGE_CHANNEL, ToolRegistry } from '../runtime';

describe('Phase 8 — Offline Mode Proof, Sandbox Auto-Heal, 3-Stage Compile & Store Previews', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    clearRuntimeFirebaseOverrides();
    resetFirebaseRuntimeCache();
    window.history.replaceState({}, '', '/');
    fetchMock = vi.fn().mockRejectedValue(new Error('Offline hermetic test mode'));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    resetFirebaseRuntimeCache();
    clearRuntimeFirebaseOverrides();
    localStorage.clear();
  });

  it('surfaces OFFLINE MODE · Local Nano Active ($0.00) badge across Studio, Store, and Standalone PWA on offline event', async () => {
    const testEnv = parseFrontendEnv({ VITE_APP_NAME: 'GadgetOS' });
    const meshBus = new OsMeshBus('test_p8_offline');
    const registry = new ToolRegistry();

    const { unmount } = render(
      <DesktopShell baseEnv={testEnv} meshBus={meshBus} toolRegistry={registry} initialPathname="/studio" />
    );

    expect(screen.queryByTestId('offline-mode-proof-badge')).not.toBeInTheDocument();

    // 1. Trigger offline inside Studio MenuBar
    await act(async () => {
      window.dispatchEvent(new Event('offline'));
    });

    const studioBadge = await screen.findByTestId('offline-mode-proof-badge');
    expect(studioBadge).toHaveTextContent('OFFLINE MODE · Local Nano Active ($0.00)');

    // 2. Navigate to /store -> StorePlatformHeader also renders the offline proof badge
    fireEvent.click(screen.getByTestId('menubar-store-btn'));
    await screen.findByTestId('store-explore-page');
    expect(screen.getByTestId('offline-mode-proof-badge')).toHaveTextContent(
      'OFFLINE MODE · Local Nano Active ($0.00)'
    );

    // Restore online -> badge disappears cleanly
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByTestId('offline-mode-proof-badge')).not.toBeInTheDocument();
    unmount();

    // 3. Standalone PWA header (/app/:slug) renders offline proof badge when offline
    render(
      <DesktopShell
        baseEnv={testEnv}
        meshBus={meshBus}
        toolRegistry={registry}
        initialPathname="/app/receipt-splitter"
      />
    );
    await screen.findByTestId('standalone-pwa-view');
    await act(async () => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(await screen.findByTestId('offline-mode-proof-badge')).toHaveTextContent(
      'OFFLINE MODE · Local Nano Active ($0.00)'
    );
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });

    meshBus.close();
  });

  it('renders Auto-Heal with Master on sandbox runtime error, invokes refinement with error context, and clears banner', async () => {
    const healSpy = vi.fn().mockResolvedValue(undefined);
    const meshBus = new OsMeshBus('test_p8_heal_unit');
    const registry = new ToolRegistry();

    render(
      <GadgetSandboxHost
        gadget={{
          id: 'gad_faulty',
          slug: 'faulty-calc',
          title: 'Faulty Calculator',
          subtitle: 'Unit test sandbox',
          iconName: 'Calculator',
          version: 1,
          windowSize: { width: 640, height: 480 },
          nanoTasks: [],
          masterTasks: [],
          declaredTools: [],
          architectSummary: {
            deterministicJs: 'Math',
            taughtToNano: 'None',
            reservedForMaster: 'None',
          },
          htmlCode: '<div class="os-card">Faulty v1</div>',
        }}
        instanceNonce="heal_nonce_1"
        meshBus={meshBus}
        toolRegistry={registry}
        onAutoHealRuntimeError={healSpy}
      />
    );

    const iframe = screen.getByTitle('Faulty Calculator') as HTMLIFrameElement;

    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: iframe.contentWindow,
          data: {
            __osBridge: RPC_BRIDGE_CHANNEL,
            direction: 'gadget_to_host',
            instanceNonce: 'heal_nonce_1',
            gadgetId: 'gad_faulty',
            requestId: 'err_heal_1',
            method: 'runtime.error',
            params: { message: 'ReferenceError: totalSplit is not defined' },
          },
        })
      );
    });

    const healBtn = await screen.findByTestId('auto-heal-runtime-btn');
    expect(healBtn).toHaveTextContent('Auto-Heal with Master');

    await act(async () => {
      fireEvent.click(healBtn);
    });

    expect(healSpy).toHaveBeenCalledWith('ReferenceError: totalSplit is not defined');
    await waitFor(() => {
      expect(screen.queryByTestId('auto-heal-runtime-btn')).not.toBeInTheDocument();
    });

    meshBus.close();
  });

  it('heals runtime fault end-to-end inside GadgetWindow (v1 -> v2) and cycles 3-stage compilation progress in CommandDock', async () => {
    const generateSpy = vi.fn().mockResolvedValue({
      response: {
        text: () =>
          JSON.stringify({
            title: 'Receipt & Split Calculator',
            subtitle: 'Auto-healed v2 build',
            slug: 'receipt-splitter',
            iconName: 'Receipt',
            windowWidth: 720,
            windowHeight: 560,
            nanoTasks: [],
            masterTasks: [],
            declaredTools: [],
            architectSummary: {
              deterministicJs: 'Healed split handler.',
              taughtToNano: 'None.',
              reservedForMaster: 'None.',
            },
            htmlCode: '<div class="os-card">Healed v2 Receipt App</div>',
          }),
      },
    });

    setModelProviderForTesting({
      getModel() {
        return { generateContent: generateSpy } as unknown as GenerativeModel;
      },
    });

    const configuredEnv = parseFrontendEnv({
      VITE_APP_NAME: 'GadgetOS',
      VITE_FIREBASE_API_KEY: 'test-key',
      VITE_FIREBASE_PROJECT_ID: 'gadget-os',
      VITE_FIREBASE_APP_ID: '1:123:web:abc',
    });
    const meshBus = new OsMeshBus('test_p8_window_heal');
    const registry = new ToolRegistry();

    const { unmount } = render(
      <DesktopShell
        baseEnv={configuredEnv}
        meshBus={meshBus}
        toolRegistry={registry}
        initialPathname="/studio"
      />
    );

    const receiptWin = await screen.findByTestId('gadget-window-receipt-splitter');
    const iframe = within(receiptWin).getByTitle('Receipt & Split Calculator') as HTMLIFrameElement;
    const srcDoc = iframe.getAttribute('srcdoc') ?? '';
    const nonceMatch = srcDoc.match(/nonce_[A-Za-z0-9_-]+/);
    const idMatch = srcDoc.match(/"gadgetId"\s*:\s*"([^"]+)"/) ?? srcDoc.match(/gad_[A-Za-z0-9_-]+/);
    expect(nonceMatch).not.toBeNull();

    // Extract gadgetId from window bridge inside srcDoc
    const gadgetIdMatch = srcDoc.match(/const\s+GADGET_ID\s*=\s*"([^"]+)"/);
    const resolvedGadgetId = gadgetIdMatch ? gadgetIdMatch[1] : (idMatch?.[0] ?? 'default_receipt_splitter');

    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: iframe.contentWindow,
          data: {
            __osBridge: RPC_BRIDGE_CHANNEL,
            direction: 'gadget_to_host',
            instanceNonce: nonceMatch![0],
            gadgetId: resolvedGadgetId,
            requestId: 'win_err_1',
            method: 'runtime.error',
            params: { message: 'TypeError: splitBtn is null' },
          },
        })
      );
    });

    const healBtn = await within(receiptWin).findByTestId('auto-heal-runtime-btn');
    await act(async () => {
      fireEvent.click(healBtn);
    });

    await waitFor(() => {
      expect(within(receiptWin).getAllByText('v2').length).toBeGreaterThanOrEqual(1);
      expect(within(receiptWin).queryByTestId('auto-heal-runtime-btn')).not.toBeInTheDocument();
    });

    unmount();

    // Verify 3-stage timer progression in CommandDock (0ms -> 2200ms -> 4800ms)
    vi.useFakeTimers();
    let resolveCompile!: () => void;
    const pendingCompile = new Promise<void>((res) => {
      resolveCompile = res;
    });

    render(
      <CommandDock
        gadgets={[]}
        focusedGadgetId={null}
        theme="dark"
        dict={createEnDictionary(configuredEnv)}
        onSelectGadget={() => undefined}
        onCompileNewGadget={() => pendingCompile}
        onRunCodeMode={() =>
          Promise.resolve({
            planSummary: '',
            matchedTools: [],
            executedCode: '',
            output: {},
            latencyMs: 1,
          })
        }
      />
    );

    fireEvent.change(screen.getByLabelText('Create New Gadget Prompt'), {
      target: { value: 'Build a markdown invoice table parser' },
    });
    fireEvent.submit(screen.getByLabelText('Create New Gadget Prompt').closest('form')!);

    expect(screen.getByTestId('compile-stage-label')).toHaveTextContent(
      'Stage 1/3 · Designing Hybrid UI & Deterministic JS'
    );

    await act(async () => {
      vi.advanceTimersByTime(2250);
    });
    expect(screen.getByTestId('compile-stage-label')).toHaveTextContent(
      'Stage 2/3 · Locking 3B Gemini Nano JSON Grammar'
    );

    await act(async () => {
      vi.advanceTimersByTime(2650);
    });
    expect(screen.getByTestId('compile-stage-label')).toHaveTextContent(
      'Stage 3/3 · Mounting Isolated Sandbox & Registering Tools'
    );

    await act(async () => {
      resolveCompile();
    });
    expect(screen.getByTestId('compile-stage-label')).toHaveTextContent(/Mounted on Desktop/i);

    meshBus.close();
  });

  it('keeps Try App Live ($0.00) active by default on /store/:slug while exposing Screenshots (2) preview gallery', async () => {
    const testEnv = parseFrontendEnv({ VITE_APP_NAME: 'GadgetOS' });
    const meshBus = new OsMeshBus('test_p8_store_shots');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell
          baseEnv={testEnv}
          meshBus={meshBus}
          toolRegistry={registry}
          initialPathname="/store/receipt-splitter"
        />
      );
    });

    const productPage = await screen.findByTestId('store-product-page');
    const liveTab = await within(productPage).findByTestId('product-stage-tab-live');
    const shotsTab = within(productPage).getByTestId('product-stage-tab-screenshots');

    expect(liveTab).toHaveAttribute('aria-selected', 'true');
    expect(shotsTab).toHaveTextContent('Screenshots (2)');
    expect(within(productPage).getByTestId('store-live-app-stage')).toBeInTheDocument();

    fireEvent.click(shotsTab);
    const gallery = await within(productPage).findByTestId('store-screenshots-gallery');
    expect(within(gallery).getAllByRole('img')).toHaveLength(2);

    meshBus.close();
  });
});
