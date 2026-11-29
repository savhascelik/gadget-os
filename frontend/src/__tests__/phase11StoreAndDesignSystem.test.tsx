import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildArchitectSystemPrompt } from '../ai/prompts';
import { fetchStoreListings, installStoreGadget } from '../api/storeMediaClient';
import type { StoreListingSummary } from '../api/types';
import { parseFrontendEnv } from '../config/env';
import { clearRuntimeFirebaseOverrides } from '../config/runtimeKeys';
import { DesktopShell } from '../desktop/DesktopShell';
import { GADGET_UI_CSS, OsMeshBus, ToolRegistry } from '../runtime';
import {
  AppSquircleIcon,
  EDITORIAL_APP_PALETTES,
  getEditorialAppPalette,
} from '../store/AppSquircleIcon';
import { StoreArtworkBanner } from '../store/StoreArtworkBanner';
import { StoreAppCard } from '../store/StoreAppCard';
import { StoreMediaCard } from '../store/StoreMediaCard';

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

const SAMPLE_LISTING: StoreListingSummary = {
  id: 'store_sample_ocr',
  storeSlug: 'region-ocr-snipper',
  title: 'Region OCR Snipper',
  subtitle: 'Multimodal snip extractor',
  storeDescription: 'Extract clean Markdown and CSV tables locally with Gemini Nano.',
  category: 'vision_ocr',
  iconName: 'FileText',
  iconUrl: '/api/v1/pwa/region-ocr-snipper/icon-192.png',
  screenshotUrls: ['/api/v1/pwa/region-ocr-snipper/preview-1.png'],
  authorName: 'GadgetOS Core Team',
  authorUsername: 'gadgetos',
  installsCount: 0,
  version: 1,
  nanoTaskCount: 1,
  masterTaskCount: 0,
  architectSummary: {
    deterministicJs: 'CSV serializer',
    taughtToNano: 'Image table extraction',
    reservedForMaster: 'None',
  },
  pwaUrl: '/app/region-ocr-snipper',
};

describe('Phase 11 — Google Play Editorial Store Redesign & Shadcn/Geist Gadget UI System (T-33..T-37)', () => {
  beforeEach(() => {
    localStorage.clear();
    clearRuntimeFirebaseOverrides();
    window.history.replaceState({}, '', '/');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline hermetic test mode')));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearRuntimeFirebaseOverrides();
    localStorage.clear();
  });

  it('T-33: offline catalog starts at installsCount === 0, hides "0 installs" clutter, and shows real count when > 0', async () => {
    const { listings } = await fetchStoreListings();
    expect(listings.length).toBeGreaterThanOrEqual(4);
    for (const item of listings) {
      expect(item.installsCount).toBe(0);
    }

    const installed = await installStoreGadget(listings[0].storeSlug);
    expect(installed.installsCount).toBe(1);

    const { rerender } = render(
      <StoreAppCard listing={{ ...SAMPLE_LISTING, installsCount: 0 }} isLight={true} onSelect={() => undefined} />
    );
    const card = screen.getByTestId('store-card-region-ocr-snipper');
    expect(card).toHaveTextContent('Region OCR Snipper');
    expect(card).toHaveTextContent('Vision & OCR');
    expect(card.textContent).not.toMatch(/\b0\s+install/i);
    expect(card.textContent).not.toMatch(/342|412|624|48/);

    rerender(
      <StoreAppCard listing={{ ...SAMPLE_LISTING, installsCount: 3 }} isLight={true} onSelect={() => undefined} />
    );
    expect(screen.getByTestId('store-card-region-ocr-snipper')).toHaveTextContent(
      'Vision & OCR · 3 installs'
    );
  });

  it('T-34 & T-35: renders Google Play editorial /store shelves, AppSquircleIcon deterministic palettes + media override, and 16:9 StoreArtworkBanner', async () => {
    // 1. Deterministic non-slop palettes & custom /media/ image override
    expect(EDITORIAL_APP_PALETTES).toHaveLength(12);
    const bannedPurple = '#' + '8b5cf6';
    const bannedPink = '#' + 'ec4899';
    for (const pal of EDITORIAL_APP_PALETTES) {
      expect(pal.from.toLowerCase()).not.toBe(bannedPurple);
      expect(pal.to.toLowerCase()).not.toBe(bannedPink);
    }
    expect(getEditorialAppPalette('region-ocr-snipper').id).toBe(
      getEditorialAppPalette('region-ocr-snipper').id
    );

    const { unmount: unmountIcons } = render(
      <div>
        <AppSquircleIcon
          slug="region-ocr-snipper"
          iconName="FileText"
          iconUrl="/api/v1/pwa/region-ocr-snipper/icon-192.png"
          size="lg"
        />
        <AppSquircleIcon
          slug="custom-media-app"
          iconName="Calculator"
          iconUrl="/api/v1/media/med_12345"
          alt="Custom Uploaded App Icon"
          size="md"
        />
        <StoreArtworkBanner listing={SAMPLE_LISTING} />
        <StoreMediaCard
          listing={{ ...SAMPLE_LISTING, installsCount: 2 }}
          isLight={true}
          onSelect={() => undefined}
        />
      </div>
    );

    expect(screen.getAllByTestId('app-squircle-region-ocr-snipper')[0]).toHaveAttribute(
      'data-palette'
    );
    const customImg = screen.getByAltText('Custom Uploaded App Icon') as HTMLImageElement;
    expect(customImg.src).toContain('/media/med_12345');

    const banner = screen.getAllByTestId('store-artwork-region-ocr-snipper')[0];
    expect(banner).toHaveAttribute('data-artwork-category', 'vision_ocr');
    expect(banner.querySelector('svg')).not.toBeNull();

    const mediaCard = screen.getByTestId('store-media-card-region-ocr-snipper');
    expect(mediaCard).toHaveTextContent('Vision & OCR · 2 installs');
    unmountIcons();

    // 2. Full /store Google Play layout in Light Mode: pure #FFFFFF bg, horizontal pills, clean Hero, Recommended & Featured shelves
    const testEnv = parseFrontendEnv({ VITE_APP_NAME: 'PlayEditorialOS', VITE_DEFAULT_THEME: 'light' });
    const meshBus = new OsMeshBus('test_p11_store');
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

    const explorePage = await screen.findByTestId('store-explore-page');
    expect(explorePage.className).toContain('bg-white');
    expect(within(explorePage).getByTestId('store-studio-launcher')).toBeInTheDocument();

    const tablist = within(explorePage).getByRole('tablist', { name: 'Store Categories' });
    expect(within(tablist).getByTestId('store-category-all')).toHaveAttribute('aria-selected', 'true');
    expect(within(tablist).getByTestId('store-category-games')).toHaveTextContent('Games');
    expect(explorePage.textContent).not.toContain('Why Hybrid Store?');

    const hero = await within(explorePage).findByTestId('store-hero-showcase');
    expect(within(hero).getByTestId('hero-open-app-btn')).toHaveTextContent('Open App');
    expect(within(hero).getByTestId('hero-install-pwa-btn')).toHaveTextContent('Install PWA');
    expect(hero.textContent).not.toContain('Strict Sandbox');
    expect(hero.textContent).not.toContain('Deterministic JS');

    expect(await within(explorePage).findByRole('region', { name: 'Recommended for you' })).toBeInTheDocument();
    expect(within(explorePage).getByRole('region', { name: 'Featured workspaces' })).toBeInTheDocument();

    fireEvent.click(within(explorePage).getByTestId('store-card-receipt-splitter'));
    const productPage = await screen.findByTestId('store-product-page');
    expect(productPage.className).toContain('bg-white');
    expect(productPage.textContent).not.toMatch(/\b0\s+installs\b/i);
    expect(within(productPage).getByText(/On-Device · gemini-nano|Hybrid · gemini-3\.5-flash-lite/i)).toBeInTheDocument();

    // Navigate back to Store and verify StoreStudioLauncher carries draft prompt into /studio CommandDock
    fireEvent.click(within(productPage).getByTestId('platform-nav-store'));
    const exploreAgain = await screen.findByTestId('store-explore-page');
    const launcher = within(exploreAgain).getByTestId('store-studio-launcher');
    fireEvent.change(within(launcher).getByTestId('store-studio-prompt-input'), {
      target: { value: 'Build a local CSV log anomaly scanner' },
    });
    fireEvent.click(within(launcher).getByTestId('store-studio-launch-btn'));

    const studioView = await screen.findByTestId('desktop-workspace');
    expect(window.location.pathname).toBe('/studio');
    expect(
      (within(studioView).getByLabelText('Create New Gadget Prompt') as HTMLInputElement).value
    ).toBe('Build a local CSV log anomaly scanner');

    meshBus.close();
  });

  it('T-36: GADGET_UI_CSS exposes Shadcn/Geist primitives and buildArchitectSystemPrompt enforces autonomous anti-slop UI design', () => {
    for (const tokenOrClass of [
      '--os-surface-subtle',
      '--os-shadow-xs',
      '--os-shadow-sm',
      '--os-accent',
      '--os-accent-fg',
      '--os-radius-xl',
      '.tabular-nums',
      '.os-toolbar',
      '.os-tabs',
      '.os-tab[aria-selected="true"]',
      '.os-split',
      '.os-dropzone',
      '.os-stat',
      '.os-stat-value',
      '.os-chip',
      '.os-empty',
    ]) {
      expect(GADGET_UI_CSS).toContain(tokenOrClass);
    }

    const env = parseFrontendEnv({ VITE_APP_NAME: 'GadgetOS' });
    const prompt = buildArchitectSystemPrompt(env, '');
    expect(prompt).toContain('Infer the domain, user persona, and primary workflow');
    expect(prompt).toContain('.os-split');
    expect(prompt).toContain('.os-tabs');
    expect(prompt).toContain('.os-dropzone');
    expect(prompt).toContain('Do NOT default to generic stacked forms');
    expect(prompt).toContain('NO fake placeholder statistics/ratings');
  });

  it('T-37: enforces strict Zero God-Components line limits across all Phase 11 & frontend source files', () => {
    const frontendSrc = path.resolve(__dirname, '..');
    const phase11Budgets: Array<[string, number]> = [
      ['store/AppSquircleIcon.tsx', 160],
      ['store/StoreArtworkBanner.tsx', 175],
      ['pages/store/StoreCategoryRail.tsx', 130],
      ['pages/store/StoreHeroShowcase.tsx', 175],
      ['store/StoreAppCard.tsx', 120],
      ['store/StoreMediaCard.tsx', 115],
      ['pages/store/StoreExplorePage.tsx', 245],
      ['pages/store/StoreProductPage.tsx', 295],
      ['runtime/gadgetUiCss.ts', 305],
      ['ai/prompts.ts', 115],
      ['api/storeMediaClient.ts', 305],
    ];

    for (const [rel, maxLines] of phase11Budgets) {
      const full = path.join(frontendSrc, rel);
      const count = fs.readFileSync(full, 'utf8').split(/\r?\n/).length;
      expect(count, `${rel} has ${count} lines (budget <= ${maxLines})`).toBeLessThanOrEqual(
        maxLines
      );
    }

    const allNonGadgetSrc = walkSourceFiles(frontendSrc).filter((f) => {
      const rel = path.relative(frontendSrc, f).replace(/\\/g, '/');
      return !rel.startsWith('gadgets/') || rel === 'gadgets/index.ts';
    });

    for (const file of allNonGadgetSrc) {
      const rel = path.relative(frontendSrc, file);
      const count = fs.readFileSync(file, 'utf8').split(/\r?\n/).length;
      expect(count, `${rel} has ${count} lines (limit <= 315)`).toBeLessThanOrEqual(315);
    }
  });
});
