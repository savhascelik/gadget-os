import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type GenerativeModel } from 'firebase/ai';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resetFirebaseRuntimeCache,
  setModelProviderForTesting,
} from '../ai/firebaseClient';
import { backendClient } from '../api/backendClient';
import { parseFrontendEnv } from '../config/env';
import { clearRuntimeFirebaseOverrides } from '../config/runtimeKeys';
import { DesktopShell } from '../desktop/DesktopShell';
import { DEFAULT_GADGETS } from '../gadgets';
import { OsMeshBus, ToolRegistry } from '../runtime';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '__tests__') {
        continue;
      }
      collectSourceFiles(fullPath, acc);
    } else if (/\.(ts|tsx|css|html)$/.test(entry.name)) {
      acc.push(fullPath);
    }
  }
  return acc;
}

describe('Hybrid AI Desktop OS — T-05, T-06 & T-07 Integration Suite', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    clearRuntimeFirebaseOverrides();
    resetFirebaseRuntimeCache();
    // Simulate offline static preview by rejecting network fetch cleanly so backendClient exercises local fallback deterministically
    fetchMock = vi.fn().mockRejectedValue(new Error('Offline test mode'));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetFirebaseRuntimeCache();
    clearRuntimeFirebaseOverrides();
    localStorage.clear();
  });

  it('propagates custom .env branding dynamically and renders all 4 Default Gadgets', async () => {
    const customEnv = parseFrontendEnv({
      VITE_APP_NAME: 'AetherDeskOS',
      VITE_APP_TAGLINE: 'Compile once in Cloud. Run forever on Nano.',
      VITE_ARCHITECT_MODEL: 'gemini-3.8-flash',
      VITE_FALLBACK_MODEL: 'gemini-3.5-flash-lite',
    });

    const meshBus = new OsMeshBus('test_os_branding');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell
          baseEnv={customEnv}
          meshBus={meshBus}
          toolRegistry={registry}
          initialPathname="/studio"
          initialSearch=""
        />
      );
    });

    expect(screen.getByTestId('menubar-brand-name')).toHaveTextContent('AetherDeskOS');
    expect(document.title).toBe('AetherDeskOS');
    expect(screen.getByText('Compile once in Cloud. Run forever on Nano.')).toBeInTheDocument();

    // Verify all 4 pre-installed Default Gadgets appear in the Desktop Launchpad
    expect(screen.getByTestId('desktop-icon-receipt-splitter')).toBeInTheDocument();
    expect(screen.getByTestId('desktop-icon-tone-studio')).toBeInTheDocument();
    expect(screen.getByTestId('desktop-icon-nda-scanner')).toBeInTheDocument();
    expect(screen.getByTestId('desktop-icon-action-board')).toBeInTheDocument();

    // Verify Central OS Tool Registry automatically holds declared tools from all 4 installed Gadgets
    await waitFor(() => {
      expect(registry.hasTool('receipts.calculateSplit')).toBe(true);
      expect(registry.hasTool('tone.formatDraft')).toBe(true);
      expect(registry.hasTool('contracts.triageClause')).toBe(true);
      expect(registry.hasTool('board.addActionItem')).toBe(true);
      expect(registry.hasTool('board.listItems')).toBe(true);
    });

    meshBus.close();
  });

  it('supports opening, dragging, minimizing, maximizing, and closing Gadget windows', async () => {
    const testEnv = parseFrontendEnv({
      VITE_APP_NAME: 'WindowTestOS',
    });
    const meshBus = new OsMeshBus('test_os_windows');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell
          baseEnv={testEnv}
          meshBus={meshBus}
          toolRegistry={registry}
          initialPathname="/studio"
        />
      );
    });

    // Receipt Splitter opens initially; let's also open Executive Tone Studio via its desktop icon
    fireEvent.click(screen.getByTestId('desktop-icon-tone-studio'));

    const toneWin = await screen.findByTestId('gadget-window-tone-studio');
    expect(toneWin).toBeVisible();

    const initialLeft = Number.parseInt(toneWin.style.left, 10);
    const initialTop = Number.parseInt(toneWin.style.top, 10);

    // Drag the Tone Studio window titlebar by (+90, +60)
    const titleBar = screen.getByTestId('window-titlebar-tone-studio');
    fireEvent.pointerDown(titleBar, { clientX: 260, clientY: 90 });
    fireEvent.pointerMove(window, { clientX: 350, clientY: 150 });
    fireEvent.pointerUp(window);

    expect(Number.parseInt(toneWin.style.left, 10)).toBe(initialLeft + 90);
    expect(Number.parseInt(toneWin.style.top, 10)).toBe(initialTop + 60);

    // T-09: Pin os.bus source filter in window header to Receipt Splitter, then reset to All Sources
    fireEvent.click(within(toneWin).getByTestId('bus-source-filter-tone-studio'));
    fireEvent.click(within(toneWin).getByTestId('bus-source-option-tone-studio-receipt-splitter'));
    expect(within(toneWin).getByTestId('bus-source-filter-tone-studio')).toHaveTextContent(
      /Pin: Receipt & Split Calculator/i
    );
    fireEvent.click(within(toneWin).getByTestId('bus-source-filter-tone-studio'));
    fireEvent.click(within(toneWin).getByTestId('bus-source-option-all-tone-studio'));
    expect(within(toneWin).getByTestId('bus-source-filter-tone-studio')).toHaveTextContent(
      /All Sources/i
    );

    // Minimize -> display: none
    fireEvent.click(within(toneWin).getByLabelText('Minimize Window'));
    expect(toneWin.style.display).toBe('none');

    // Clicking desktop icon un-minimizes it
    fireEvent.click(screen.getByTestId('desktop-icon-tone-studio'));
    expect(toneWin.style.display).toBe('flex');

    // Close window -> unmounted from DOM, yet installed Gadget tools remain callable in registry
    fireEvent.click(within(toneWin).getByLabelText('Close Window'));
    expect(screen.queryByTestId('gadget-window-tone-studio')).not.toBeInTheDocument();
    expect(registry.hasTool('tone.formatDraft')).toBe(true);

    meshBus.close();
  });

  it('opens Inspect Brain 3-column drawer and recompiles Gadget v1 -> v2 via Cloud Master', async () => {
    const configuredEnv = parseFrontendEnv({
      VITE_APP_NAME: 'BrainInspectorOS',
      VITE_FIREBASE_API_KEY: 'test-key',
      VITE_FIREBASE_PROJECT_ID: 'test-proj',
      VITE_FIREBASE_APP_ID: '1:999:web:test',
      VITE_ARCHITECT_MODEL: 'gemini-3.8-flash',
      VITE_FALLBACK_MODEL: 'gemini-3.5-flash-lite',
    });

    setModelProviderForTesting({
      getModel() {
        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              text: () =>
                JSON.stringify({
                  title: 'Receipt & Split Calculator',
                  subtitle: 'Added multi-currency EUR/JPY conversion',
                  slug: 'receipt-splitter',
                  iconName: 'Receipt',
                  windowWidth: 720,
                  windowHeight: 560,
                  nanoTasks: [
                    {
                      id: 'extract_receipt',
                      label: 'Extract Receipt + Currency',
                      modality: 'image_and_text',
                      instruction: 'Extract merchant, subtotal, tax, and ISO currency.',
                      fields: [
                        { name: 'merchant', type: 'string', description: 'Merchant', required: true },
                        { name: 'subtotal', type: 'number', description: 'Subtotal', required: true },
                      ],
                    },
                  ],
                  masterTasks: [],
                  declaredTools: [],
                  architectSummary: {
                    deterministicJs: 'Per-person split + currency conversion.',
                    taughtToNano: 'Multimodal receipt extraction.',
                    reservedForMaster: 'None.',
                  },
                  htmlCode: '<div class="os-card">Updated v2 Receipt Calculator</div>',
                }),
            },
          }),
        } as unknown as GenerativeModel;
      },
    });

    const meshBus = new OsMeshBus('test_os_brain');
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

    const receiptWin = await screen.findByTestId('gadget-window-receipt-splitter');
    expect(within(receiptWin).getByText('v1')).toBeInTheDocument();

    const versionFetchSpy = vi.spyOn(backendClient, 'fetchGadgetVersions');

    // Clicking Inspect Brain navigates directly to full-page /studio/receipt-splitter?tab=brain IDE (NO modal!)
    fireEvent.click(within(receiptWin).getByRole('button', { name: /Inspect Brain/i }));

    const studioIde = await screen.findByTestId('brain-drawer-receipt-splitter');
    expect(window.location.pathname).toBe('/studio/receipt-splitter');
    expect(within(studioIde).getByText('Deterministic JS Built Once')).toBeInTheDocument();
    expect(within(studioIde).getByText('Taught to 3B Local Nano')).toBeInTheDocument();
    expect(within(studioIde).getByText(/Reserved for Cloud Master/i)).toBeInTheDocument();
    expect(within(studioIde).getByText('extract_receipt')).toBeInTheDocument();
    expect(versionFetchSpy).toHaveBeenCalledTimes(1);

    // Switch between Live Preview, Source & Linter, and Hybrid Brain tabs + verify collapsible Right Chat <-> Floating Bottom Dock!
    fireEvent.click(within(studioIde).getByTestId('studio-tab-code'));
    expect(within(studioIde).getByTestId('studio-code-panel')).toBeInTheDocument();
    fireEvent.click(within(studioIde).getByTestId('studio-tab-preview'));
    fireEvent.click(within(studioIde).getByTestId('studio-toggle-chat-dock-btn'));
    expect(within(studioIde).getByTestId('studio-floating-chat-dock')).toBeInTheDocument();
    fireEvent.click(within(studioIde).getByTestId('studio-expand-chat-sidebar-btn'));
    expect(within(studioIde).queryByTestId('studio-floating-chat-dock')).not.toBeInTheDocument();
    expect(versionFetchSpy).toHaveBeenCalledTimes(1);

    // Submit refinement request in Right Single-Column Chat -> increments v1 -> v2 live while preview stays mounted!
    const refineInput = within(studioIde).getByLabelText('Refine Gadget with Cloud Master');
    fireEvent.change(refineInput, {
      target: { value: 'Add multi-currency EUR and JPY support' },
    });
    fireEvent.click(within(studioIde).getByRole('button', { name: /Recompile Gadget/i }));

    await waitFor(() => {
      expect(within(studioIde).getByTestId('brain-version-pill-v2')).toBeInTheDocument();
      expect(versionFetchSpy).toHaveBeenCalledTimes(2);
    });
    versionFetchSpy.mockRestore();

    // T-08 & T-74: Verify VersionTimelineBar + ArchitectChatPanel render [v1]/[v2] and persisted chat bubble!
    const v1Pill = await within(studioIde).findByTestId('brain-version-pill-v1');
    const v2Pill = await within(studioIde).findByTestId('brain-version-pill-v2');
    expect(v2Pill).toHaveAttribute('aria-pressed', 'true');
    expect(within(studioIde).getByTestId('brain-chat-user-v2')).toHaveTextContent(
      'Add multi-currency EUR and JPY support'
    );
    expect(within(studioIde).getByTestId('brain-chat-version-card-v2')).toBeInTheDocument();

    fireEvent.click(v1Pill);
    await waitFor(() => {
      expect(within(studioIde).getByTestId('brain-version-pill-v1')).toHaveAttribute(
        'aria-pressed',
        'true'
      );
      const rolledBackIframe = within(studioIde).getByTitle(
        'Receipt & Split Calculator'
      ) as HTMLIFrameElement;
      expect(rolledBackIframe.getAttribute('srcdoc')).not.toContain('Updated v2 Receipt Calculator');
    });

    // Jump back forward to v2 cleanly without losing history
    fireEvent.click(within(studioIde).getByTestId('brain-version-pill-v2'));
    await waitFor(() => {
      expect(within(studioIde).getByTestId('brain-version-pill-v2')).toHaveAttribute(
        'aria-pressed',
        'true'
      );
      const restoredV2Iframe = within(studioIde).getByTitle(
        'Receipt & Split Calculator'
      ) as HTMLIFrameElement;
      expect(restoredV2Iframe.getAttribute('srcdoc')).toContain('Updated v2 Receipt Calculator');
    });

    // T-08: Click "Fork as Copy" -> creates an independent new Gadget window and returns to Multi-Window Desktop (/studio)!
    fireEvent.click(within(studioIde).getByTestId('brain-fork-copy-btn'));
    const forkedDialog = await screen.findByRole('dialog', {
      name: 'Receipt & Split Calculator (Fork)',
    });
    expect(window.location.pathname).toBe('/studio');
    expect(forkedDialog).toBeVisible();

    meshBus.close();
  });

  it('saves Cloud Architect Model preference in Settings Modal, redeems Judge Invite Code, and executes Global Code Mode across installed tools', async () => {
    const unconfiguredEnv = parseFrontendEnv({
      VITE_APP_NAME: 'RuntimeKeyOS',
    });

    setModelProviderForTesting({
      getModel() {
        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              text: () =>
                JSON.stringify({
                  planSummary: 'Calculated 4-way split on $120 bill and added task to Action Board.',
                  matchedToolNames: ['receipts.calculateSplit', 'board.addActionItem'],
                  asyncJsBody: `
                    const split = await tools.call('receipts.calculateSplit', { subtotal: 120, tax: 10, tipPercent: 20, diners: 4 });
                    const added = await tools.call('board.addActionItem', { task: 'Collect $' + split.perPerson + ' per diner', owner: 'Alex', priority: 'HIGH' });
                    return { perPerson: split.perPerson, boardTotal: added.totalItems };
                  `,
                }),
            },
          }),
        } as unknown as GenerativeModel;
      },
    });

    const meshBus = new OsMeshBus('test_os_codemode');
    const registry = new ToolRegistry();

    // Also listen on a simulated second browser tab over BroadcastChannel
    const secondTabBus = new OsMeshBus('test_os_codemode');
    const crossTabEvents: unknown[] = [];
    secondTabBus.on('action.item_created', (payload) => {
      crossTabEvents.push(payload);
    });

    await act(async () => {
      render(
        <DesktopShell
          baseEnv={unconfiguredEnv}
          meshBus={meshBus}
          toolRegistry={registry}
          initialPathname="/studio"
        />
      );
    });

    // Open Settings Modal -> verify read-only Backend Role-Assigned Cloud Models (ZERO client model selector or API keys)
    fireEvent.click(screen.getByTestId('menubar-settings-btn'));
    const modal = await screen.findByRole('dialog', {
      name: /Workspace & Cloud AI Connection Settings/i,
    });

    expect(within(modal).queryByLabelText('Cloud Architect Model')).toBeNull();
    expect(within(modal).getByTestId('assigned-architect-model')).toHaveTextContent('gemini-3.8-flash');

    // Redeem Judge Invite Code -> updates role-assigned model to carbon-architect
    fireEvent.change(within(modal).getByLabelText('Judge Invite Code'), {
      target: { value: 'JUDGE-VIP-2026' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: /Redeem VIP Code/i }));
    await waitFor(() => {
      expect(within(modal).getByText(/Judge VIP Workspace activated/i)).toBeInTheDocument();
      expect(within(modal).getByTestId('assigned-architect-model')).toHaveTextContent('carbon-architect');
    });

    fireEvent.click(within(modal).getByLabelText('Close settings'));

    // Switch bottom Command Dock to OS Command (Code Mode) and execute orchestration
    fireEvent.click(screen.getByRole('button', { name: /OS Command \(Code Mode\)/i }));
    const cmdInput = screen.getByLabelText('Global OS Command Input');
    fireEvent.change(cmdInput, {
      target: { value: 'Split $120 dinner across 4 diners with 20% tip and add to action board' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Execute Action/i }));

    const receiptRegion = await screen.findByRole('region', {
      name: /Code Mode Execution Receipt/i,
    });
    expect(within(receiptRegion).getByText(/Calculated 4-way split/i)).toBeInTheDocument();
    expect(within(receiptRegion).getByText(/"perPerson": 38.5/)).toBeInTheDocument();

    // Verify the second browser tab received the live BroadcastChannel action.item_created event!
    await waitFor(() => {
      expect(crossTabEvents.length).toBeGreaterThan(0);
    });

    secondTabBus.close();
    meshBus.close();
  });

  it('renders /g/:slug Shared Gadget Landing Frame and forks cleanly onto the Desktop', async () => {
    const testEnv = parseFrontendEnv({ VITE_APP_NAME: 'ShareFlowOS' });
    const meshBus = new OsMeshBus('test_os_shared');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell
          baseEnv={testEnv}
          meshBus={meshBus}
          toolRegistry={registry}
          initialPathname="/g/nda-scanner"
        />
      );
    });

    const sharedView = await screen.findByTestId('shared-gadget-view');
    expect(within(sharedView).getByText('Runs $0.00 On Your Device')).toBeInTheDocument();
    expect(within(sharedView).getByText('Contract & NDA Risk Scanner')).toBeInTheDocument();

    // Click Fork to My Desktop -> transitions into full Desktop Workspace with forked Gadget mounted
    fireEvent.click(within(sharedView).getByRole('button', { name: /Fork to My Desktop/i }));

    const desktop = await screen.findByTestId('desktop-workspace');
    expect(desktop).toBeInTheDocument();
    expect(await screen.findByTestId('gadget-window-nda-scanner')).toBeInTheDocument();

    meshBus.close();
  });

  it('renders /?window=:slug Popout Multi-Monitor View connected to OS Mesh', async () => {
    const testEnv = parseFrontendEnv({ VITE_APP_NAME: 'DualMonitorOS' });
    const meshBus = new OsMeshBus('test_os_popout');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell
          baseEnv={testEnv}
          meshBus={meshBus}
          toolRegistry={registry}
          initialPathname="/"
          initialSearch="?window=action-board"
        />
      );
    });

    const popout = await screen.findByTestId('popout-window-view');
    expect(within(popout).getByText('Notes to Action Board')).toBeInTheDocument();
    expect(within(popout).getByText(/OS Mesh Live/i)).toBeInTheDocument();

    meshBus.close();
  });

  it('renders /app/:slug Standalone Installable PWA View, injects dynamic manifest link, and triggers native install prompt', async () => {
    const testEnv = parseFrontendEnv({ VITE_APP_NAME: 'PwaStudioOS' });
    const meshBus = new OsMeshBus('test_os_pwa');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell
          baseEnv={testEnv}
          meshBus={meshBus}
          toolRegistry={registry}
          initialPathname="/app/receipt-splitter"
        />
      );
    });

    const pwaView = await screen.findByTestId('standalone-pwa-view');
    expect(within(pwaView).getByText('Receipt & Split Calculator')).toBeInTheDocument();
    expect(within(pwaView).getByTestId('pwa-hybrid-status-pill')).toBeInTheDocument();
    expect(within(pwaView).getByTestId('pwa-install-btn')).toBeInTheDocument();

    // Verify dynamic per-Gadget manifest link and theme-color meta were injected into <head>
    const manifestLink = document.head.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    expect(manifestLink).not.toBeNull();
    expect(manifestLink?.getAttribute('href')).toBe(
      '/api/v1/pwa/receipt-splitter/manifest.webmanifest'
    );

    // Simulate Chrome/Android beforeinstallprompt event and click Install App
    const promptSpy = vi.fn().mockResolvedValue(undefined);
    const installEvent = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: promptSpy,
      userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' }),
    });
    await act(async () => {
      window.dispatchEvent(installEvent);
    });

    await act(async () => {
      fireEvent.click(within(pwaView).getByTestId('pwa-install-btn'));
    });

    expect(promptSpy).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(within(pwaView).getByTestId('pwa-installed-badge')).toBeInTheDocument();
    });

    meshBus.close();
  });

  it('toggles cleanly between Dark and Light mode across the OS shell, localStorage, and sandboxed Gadget srcDoc', async () => {
    const testEnv = parseFrontendEnv({
      VITE_APP_NAME: 'DayNightOS',
      VITE_DEFAULT_THEME: 'dark',
    });
    const meshBus = new OsMeshBus('test_os_theme');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell
          baseEnv={testEnv}
          meshBus={meshBus}
          toolRegistry={registry}
          initialPathname="/studio"
        />
      );
    });

    const workspace = screen.getByTestId('desktop-workspace');
    expect(workspace.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    const iframe = screen.getByTitle('Receipt & Split Calculator') as HTMLIFrameElement;
    expect(iframe.getAttribute('srcdoc')).toContain('data-theme="dark"');
    expect(iframe.getAttribute('srcdoc')).toContain('html[data-theme="light"]');

    // Click Sun/Moon theme switcher -> transitions to Light Mode
    const toggleBtn = screen.getByTestId('theme-toggle-btn');
    expect(toggleBtn).toHaveAttribute('aria-label', 'Switch to Light Mode');
    fireEvent.click(toggleBtn);

    await waitFor(() => {
      expect(workspace.getAttribute('data-theme')).toBe('light');
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
      expect(document.documentElement.classList.contains('light')).toBe(true);
      expect(localStorage.getItem('os_theme_preference')).toBe('light');
      expect(iframe.getAttribute('data-theme')).toBe('light');
      expect(iframe.getAttribute('srcdoc')).toContain('data-theme="light"');
    });

    // Click again -> transitions back to Dark Mode
    expect(toggleBtn).toHaveAttribute('aria-label', 'Switch to Dark Mode');
    fireEvent.click(toggleBtn);

    await waitFor(() => {
      expect(workspace.getAttribute('data-theme')).toBe('dark');
      expect(localStorage.getItem('os_theme_preference')).toBe('dark');
      expect(iframe.getAttribute('srcdoc')).toContain('data-theme="dark"');
    });

    meshBus.close();
  });

  it('passes strict Anti-Slop, Zero-Emoji, Zero-Alert, and Zero-gemini-2.5 repository audit', () => {
    const frontendSrc = path.resolve(__dirname, '..');
    const backendSrc = path.resolve(__dirname, '../../../backend/src');
    const allFiles = [...collectSourceFiles(frontendSrc), ...collectSourceFiles(backendSrc)];

    // Extended pictographic / emoji Unicode range check
    const emojiRegex = /\p{Extended_Pictographic}/u;

    for (const filePath of allFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      const rel = path.relative(path.resolve(__dirname, '../../..'), filePath);

      // 1. Zero emojis in any source file
      expect(emojiRegex.test(content), `Found banned emoji in ${rel}`).toBe(false);

      // 2. Zero neon purple-pink AI slop hex codes (outside env.ts guard comments if any)
      if (!rel.endsWith('prompts.ts')) {
        expect(content.toLowerCase(), `Found banned neon purple #8b5cf6 in ${rel}`).not.toContain(
          '#8b5cf6'
        );
        expect(content.toLowerCase(), `Found banned neon pink #ec4899 in ${rel}`).not.toContain(
          '#ec4899'
        );
      }

      // 3. Zero deprecated gemini-2.5 model IDs outside the explicit deprecation guard in env.ts
      if (!rel.endsWith(path.join('config', 'env.ts'))) {
        expect(content.toLowerCase(), `Found deprecated gemini-2.5 in ${rel}`).not.toContain(
          'gemini-2.5'
        );
      }
    }

    // 4. Verify all 4 Default Gadgets call real window.os.ai.nano and never use alert()/prompt()
    expect(DEFAULT_GADGETS).toHaveLength(4);
    for (const gadget of DEFAULT_GADGETS) {
      expect(gadget.htmlCode).toContain("window.os.ai.nano(");
      expect(gadget.htmlCode).not.toMatch(/\balert\s*\(/);
      expect(gadget.htmlCode).not.toMatch(/\bprompt\s*\(/);
      for (const nt of gadget.nanoTasks) {
        expect(nt.fields.length).toBeLessThanOrEqual(6);
      }
    }
  });
});
