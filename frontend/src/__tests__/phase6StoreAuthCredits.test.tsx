import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type GenerativeModel } from 'firebase/ai';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetFirebaseRuntimeCache, setModelProviderForTesting } from '../ai/firebaseClient';
import { parseFrontendEnv } from '../config/env';
import { clearRuntimeFirebaseOverrides } from '../config/runtimeKeys';
import { DesktopShell } from '../desktop/DesktopShell';
import { OsMeshBus, ToolRegistry } from '../runtime';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function walkFrontendSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '__tests__') {
        continue;
      }
      walkFrontendSourceFiles(full, acc);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

describe('Phase 6 & 7 — Full-Page Editorial Store, Live Product Stage, /auth, /publish/:id & Credits Suite', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const originalUserAgent = navigator.userAgent;

  beforeEach(() => {
    localStorage.clear();
    clearRuntimeFirebaseOverrides();
    resetFirebaseRuntimeCache();
    window.history.replaceState({}, '', '/');
    fetchMock = vi.fn().mockRejectedValue(new Error('Offline hermetic test mode'));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    Object.defineProperty(window.navigator, 'userAgent', {
      value: originalUserAgent,
      configurable: true,
    });
    vi.unstubAllGlobals();
    resetFirebaseRuntimeCache();
    clearRuntimeFirebaseOverrides();
    localStorage.clear();
  });

  it('auto-redeems /?judge=<CODE>, strips ?judge from URL, grants 10,000 bonus credits, and unlocks Carbon Ultra Architect', async () => {
    const testEnv = parseFrontendEnv({ VITE_APP_NAME: 'JudgeVipOS' });
    const meshBus = new OsMeshBus('test_p6_judge');
    const registry = new ToolRegistry();

    window.history.replaceState({}, '', '/?judge=demo-vip-invite&keep=1');

    await act(async () => {
      render(
        <DesktopShell
          baseEnv={testEnv}
          meshBus={meshBus}
          toolRegistry={registry}
          initialPathname="/"
          initialSearch="?judge=demo-vip-invite&keep=1"
        />
      );
    });

    await waitFor(() => {
      expect(window.location.search).not.toContain('judge=');
      expect(window.location.search).toContain('keep=1');
    });

    const banner = await screen.findByTestId('judge-activated-banner');
    expect(banner).toHaveTextContent(/10,000 Bonus Credits & Carbon Ultra Architect Unlocked/i);
    expect(screen.getByTestId('menubar-credits-pill')).toHaveTextContent(/10,000.*VIP/i);

    fireEvent.click(screen.getByTestId('menubar-settings-btn'));
    const settingsDialog = await screen.findByRole('dialog', {
      name: /Workspace & Cloud AI Connection Settings/i,
    });
    const modelSelect = within(settingsDialog).getByLabelText(
      'Cloud Architect Model'
    ) as HTMLSelectElement;
    const carbonOpt = Array.from(modelSelect.options).find(
      (opt) => opt.value === 'carbon-architect'
    );
    expect(carbonOpt).toBeDefined();
    expect(carbonOpt?.disabled).toBe(false);

    meshBus.close();
  });

  it('navigates to full-page /auth, supports Create Account / Sign In, returns to Build Studio, and tops up Dual-Bucket Wallet', async () => {
    const testEnv = parseFrontendEnv({ VITE_APP_NAME: 'AuthWalletOS' });
    const meshBus = new OsMeshBus('test_p7_auth');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell
          baseEnv={testEnv}
          meshBus={meshBus}
          toolRegistry={registry}
          initialPathname="/"
        />
      );
    });

    // Clicking Sign In in MenuBar navigates to full-page /auth
    fireEvent.click(screen.getByTestId('menubar-auth-btn'));
    const authPage = await screen.findByTestId('auth-page');
    expect(window.location.pathname).toBe('/auth');
    expect(
      within(authPage).getByText(
        /Build Once with Cloud Master\. Run Forever for \$0\.00 on Local Gemini Nano\./i
      )
    ).toBeInTheDocument();

    // Switch to Create Account tab on full-page AuthPage
    fireEvent.click(within(authPage).getByRole('tab', { name: /Create Account/i }));
    expect(
      within(authPage).getByText(/Includes 250 Free Bonus Credits on signup/i)
    ).toBeInTheDocument();

    fireEvent.change(within(authPage).getByLabelText('Username'), {
      target: { value: 'aria_builder' },
    });
    fireEvent.change(within(authPage).getByLabelText('Display Name'), {
      target: { value: 'Aria Builder' },
    });
    fireEvent.change(within(authPage).getByLabelText('Email Address'), {
      target: { value: 'aria@example.com' },
    });
    fireEvent.change(within(authPage).getByLabelText('Create Account Password'), {
      target: { value: 'StrongPass123!' },
    });

    await act(async () => {
      fireEvent.click(
        within(authPage).getByRole('button', { name: /Create Account & Claim 250 Credits/i })
      );
    });

    // Returns to Build Studio / with @aria_builder and 250.0 cr
    await waitFor(() => {
      expect(screen.getByTestId('desktop-workspace')).toBeInTheDocument();
      expect(screen.getByTestId('menubar-auth-btn')).toHaveTextContent('@aria_builder');
      expect(screen.getByTestId('menubar-credits-pill')).toHaveTextContent('250.0 cr');
    });

    fireEvent.click(screen.getByTestId('menubar-credits-pill'));
    const walletDialog = await screen.findByTestId('credit-wallet-popover');
    expect(within(walletDialog).getByTestId('wallet-bonus-credits')).toHaveTextContent('250.0 cr');
    expect(within(walletDialog).getByTestId('wallet-purchased-credits')).toHaveTextContent(
      '0.0 cr'
    );

    await act(async () => {
      fireEvent.click(within(walletDialog).getByTestId('wallet-topup-demo-btn'));
    });

    await waitFor(() => {
      expect(within(walletDialog).getByTestId('wallet-purchased-credits')).toHaveTextContent(
        '100.0 cr'
      );
      expect(screen.getByTestId('menubar-credits-pill')).toHaveTextContent('350.0 cr');
    });

    meshBus.close();
  });

  it('navigates from Studio to full-page /store and /store/:slug with Featured Hero, Category Rail, inline Live App Stage, PWA link, and Add to Build Studio', async () => {
    const testEnv = parseFrontendEnv({ VITE_APP_NAME: 'StoreShowcaseOS' });
    const meshBus = new OsMeshBus('test_p7_store');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell
          baseEnv={testEnv}
          meshBus={meshBus}
          toolRegistry={registry}
          initialPathname="/"
        />
      );
    });

    // Click Store button in MenuBar -> navigates to full-page /store
    fireEvent.click(screen.getByTestId('menubar-store-btn'));
    const explorePage = await screen.findByTestId('store-explore-page');
    expect(window.location.pathname).toBe('/store');

    // Featured Hero Showcase + Category Rail + Store cards render
    expect(await within(explorePage).findByTestId('store-hero-showcase')).toBeInTheDocument();
    expect(await within(explorePage).findByTestId('store-card-receipt-splitter')).toBeInTheDocument();
    expect(within(explorePage).getByTestId('store-card-nda-scanner')).toBeInTheDocument();

    // Filter by Legal & Docs in Category Rail
    fireEvent.click(within(explorePage).getByTestId('store-category-legal_docs'));
    await waitFor(() => {
      expect(within(explorePage).getByTestId('store-card-nda-scanner')).toBeInTheDocument();
      expect(
        within(explorePage).queryByTestId('store-card-receipt-splitter')
      ).not.toBeInTheDocument();
    });

    // Click card -> navigates to full-page /store/nda-scanner
    fireEvent.click(within(explorePage).getByTestId('store-card-nda-scanner'));
    const productPage = await screen.findByTestId('store-product-page');
    expect(window.location.pathname).toBe('/store/nda-scanner');

    const headerDetail = await within(productPage).findByTestId('store-detail-nda-scanner');
    expect(within(headerDetail).getByText(/0\.00 cr · Runs Locally/i)).toBeInTheDocument();
    expect(within(productPage).getByText('3-Tier Hybrid Brain Architecture')).toBeInTheDocument();

    // Inline Live App Stage renders active sandboxed iframe immediately when no static screenshots exist
    const liveStage = within(productPage).getByTestId('store-live-app-stage');
    expect(within(liveStage).getByTitle('Contract & NDA Risk Scanner')).toBeInTheDocument();

    // Verify Install App (PWA) button exists and Add to Build Studio installs & returns to /
    expect(within(productPage).getByTestId('store-open-pwa-btn')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(productPage).getByTestId('store-install-workspace-btn'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('desktop-workspace')).toBeInTheDocument();
      expect(window.location.pathname).toBe('/');
      expect(screen.getAllByTestId('gadget-window-nda-scanner').length).toBeGreaterThanOrEqual(1);
    });

    meshBus.close();
  });

  it('navigates to full-page /publish/:id, manages cryptographic unlisted links, generates AI vector icons, and publishes directly to /store/:storeSlug', async () => {
    const configuredEnv = parseFrontendEnv({
      VITE_APP_NAME: 'PublishStudioOS',
      VITE_FIREBASE_API_KEY: 'test-key',
      VITE_FIREBASE_PROJECT_ID: 'test-proj',
      VITE_FIREBASE_APP_ID: '1:111:web:test',
    });

    setModelProviderForTesting({
      getModel() {
        return {
          generateContent: vi.fn().mockResolvedValue({
            response: {
              text: () =>
                JSON.stringify({
                  svgMarkup:
                    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect x="16" y="16" width="480" height="480" rx="112" fill="#0B0D11"/><circle cx="256" cy="256" r="140" fill="#10B981"/></svg>',
                }),
            },
          }),
        } as unknown as GenerativeModel;
      },
    });

    const meshBus = new OsMeshBus('test_p7_publish');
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

    const receiptWin = await screen.findByTestId('gadget-window-receipt-splitter');
    fireEvent.click(within(receiptWin).getByRole('button', { name: /Share Link/i }));

    // Navigates to full-page /publish/:id
    const publishPage = await screen.findByTestId('publish-gadget-page');
    expect(window.location.pathname).toMatch(/^\/publish\//);
    expect(within(publishPage).getByTestId('share-visibility-badge')).toHaveTextContent(
      /Private/i
    );

    // 1. Create cryptographic s_<24+> unlisted link
    await act(async () => {
      fireEvent.click(within(publishPage).getByTestId('share-create-unlisted-btn'));
    });

    const urlInput = (await within(publishPage).findByTestId(
      'share-unlisted-url-input'
    )) as HTMLInputElement;
    const firstUrl = urlInput.value;
    expect(firstUrl).toMatch(/\/g\/s_[A-Za-z0-9_-]{24,}$/);
    expect(within(publishPage).getByTestId('share-visibility-badge')).toHaveTextContent(
      /Unlisted/i
    );

    // 2. Rotate secret link -> produces a brand-new s_ token
    await act(async () => {
      fireEvent.click(within(publishPage).getByTestId('share-rotate-link-btn'));
    });
    const rotatedUrl = (
      within(publishPage).getByTestId('share-unlisted-url-input') as HTMLInputElement
    ).value;
    expect(rotatedUrl).toMatch(/\/g\/s_[A-Za-z0-9_-]{24,}$/);
    expect(rotatedUrl).not.toBe(firstUrl);

    // 3. Revoke link -> returns to Private
    await act(async () => {
      fireEvent.click(within(publishPage).getByTestId('share-revoke-link-btn'));
    });
    expect(within(publishPage).getByTestId('share-visibility-badge')).toHaveTextContent(
      /Private/i
    );

    // 4. Generate AI Vector Icon
    await act(async () => {
      fireEvent.click(within(publishPage).getByTestId('publish-generate-ai-icon-btn'));
    });
    const previewImg = (await within(publishPage).findByTestId(
      'publish-icon-preview'
    )) as HTMLImageElement;
    expect(previewImg.src).toContain('data:image/svg+xml');

    // 5. Clicking Publish as guest navigates to /auth?tab=signup&returnTo=/publish/... and returns after signup!
    await act(async () => {
      fireEvent.click(within(publishPage).getByTestId('publish-submit-store-btn'));
    });

    const authPage = await screen.findByTestId('auth-page');
    fireEvent.change(within(authPage).getByLabelText('Username'), {
      target: { value: 'studio_creator' },
    });
    fireEvent.change(within(authPage).getByLabelText('Email Address'), {
      target: { value: 'creator@example.com' },
    });
    fireEvent.change(within(authPage).getByLabelText('Create Account Password'), {
      target: { value: 'CreatorPass99!' },
    });
    await act(async () => {
      fireEvent.click(
        within(authPage).getByRole('button', { name: /Create Account & Claim 250 Credits/i })
      );
    });

    // Returned right back to /publish/:id as @studio_creator, now publish to Store -> redirects to /store/:storeSlug!
    const returnedPublishPage = await screen.findByTestId('publish-gadget-page');
    await act(async () => {
      fireEvent.click(within(returnedPublishPage).getByTestId('publish-submit-store-btn'));
    });

    const liveStorePage = await screen.findByTestId('store-product-page');
    expect(window.location.pathname).toMatch(/^\/store\/receipt-splitter/);
    expect(
      within(liveStorePage).getByRole('heading', { level: 1, name: 'Receipt & Split Calculator' })
    ).toBeInTheDocument();

    meshBus.close();
  });

  it('injects iOS Safari apple-touch-icon + web-app meta tags and opens iOS Add-to-Home-Screen guide popover', async () => {
    Object.defineProperty(window.navigator, 'userAgent', {
      value:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
      configurable: true,
    });

    const testEnv = parseFrontendEnv({ VITE_APP_NAME: 'IosPwaOS' });
    const meshBus = new OsMeshBus('test_p6_ios_pwa');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell
          baseEnv={testEnv}
          meshBus={meshBus}
          toolRegistry={registry}
          initialPathname="/app/tone-studio"
        />
      );
    });

    const pwaView = await screen.findByTestId('standalone-pwa-view');
    const appleIcon = document.head.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    const capableMeta = document.head.querySelector<HTMLMetaElement>(
      'meta[name="apple-mobile-web-app-capable"]'
    );
    const statusMeta = document.head.querySelector<HTMLMetaElement>(
      'meta[name="apple-mobile-web-app-status-bar-style"]'
    );

    expect(appleIcon?.getAttribute('href')).toBe('/api/v1/pwa/tone-studio/icon-192.png');
    expect(capableMeta?.getAttribute('content')).toBe('yes');
    expect(statusMeta?.getAttribute('content')).toBe('black-translucent');

    await act(async () => {
      fireEvent.click(within(pwaView).getByTestId('pwa-install-btn'));
    });

    const guide = await within(pwaView).findByTestId('pwa-install-guide-popover');
    expect(within(guide).getByText(/Install on iPhone \/ iPad/i)).toBeInTheDocument();
    expect(within(guide).getByText(/Add to Home Screen/i)).toBeInTheDocument();

    meshBus.close();
  });

  it('enforces Zero God-Components (<= 325 lines max) across all frontend/src modules', () => {
    const frontendSrc = path.resolve(__dirname, '..');
    const files = walkFrontendSourceFiles(frontendSrc).filter((f) => {
      const rel = path.relative(frontendSrc, f).replace(/\\/g, '/');
      if (rel.startsWith('gadgets/') && rel !== 'gadgets/index.ts') return false;
      return true;
    });

    expect(files.length).toBeGreaterThanOrEqual(35);

    for (const filePath of files) {
      const rel = path.relative(frontendSrc, filePath);
      const lineCount = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).length;
      expect(lineCount, `frontend/src/${rel} has ${lineCount} lines (max 325)`).toBeLessThanOrEqual(
        325
      );
    }
  });
});
