import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { InferenceMode } from 'firebase/ai';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { executeHybridCloudGeneration } from '../ai/cloudBridge';
import { resetFirebaseRuntimeCache } from '../ai/firebaseClient';
import { runNanoTask } from '../ai/hybridEngine';
import { registerAccount } from '../api/authMeClient';
import { backendClient } from '../api/backendClient';
import { creditsAiClient } from '../api/creditsAiClient';
import { buildOfflinePermissions, ensureOfflineSession } from '../api/offlineVault';
import { parseFrontendEnv } from '../config/env';
import { clearRuntimeFirebaseOverrides } from '../config/runtimeKeys';
import { DesktopShell, resolveLocationRoute } from '../desktop/DesktopShell';
import { OsMeshBus, ToolRegistry } from '../runtime';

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

describe('Phase 12 — Client Security Lockdown, Read-Only Wallet & Mandatory Backend Cloud Gate', () => {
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

  it('1. locks unauthenticated guest to 0 credits, can_compile === false, hides menubar-credits-pill in Studio & Store, and redirects compile to /auth?tab=signup', async () => {
    const guestSession = ensureOfflineSession();
    expect(guestSession.user.role).toBe('guest');
    expect(guestSession.wallet?.totalBalance).toBe(0);
    expect(guestSession.permissions?.initial_bonus_credits).toBe(0);
    expect(guestSession.permissions?.can_compile).toBe(false);
    expect(guestSession.permissions?.can_publish_store).toBe(false);
    expect(guestSession.permissions?.can_run_local_nano).toBe(true);
    expect(guestSession.permissions?.can_install_store_apps).toBe(true);

    expect(buildOfflinePermissions('free_user').initial_bonus_credits).toBe(50);
    expect(buildOfflinePermissions('pro_user').initial_bonus_credits).toBe(500);
    expect(buildOfflinePermissions('judge').initial_bonus_credits).toBe(1000);
    expect(buildOfflinePermissions('admin').initial_bonus_credits).toBe(10000);

    const testEnv = parseFrontendEnv({ VITE_APP_NAME: 'LockdownOS' });
    const meshBus = new OsMeshBus('test_p12_guest');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell baseEnv={testEnv} meshBus={meshBus} toolRegistry={registry} initialPathname="/studio" />
      );
    });

    // No credits pill in Studio MenuBar for guest
    expect(screen.queryByTestId('menubar-credits-pill')).not.toBeInTheDocument();

    // Navigate to /store -> No credits pill in StorePlatformHeader for guest
    fireEvent.click(screen.getByTestId('menubar-store-btn'));
    await screen.findByTestId('store-explore-page');
    expect(screen.queryByTestId('menubar-credits-pill')).not.toBeInTheDocument();

    // Return to Studio and attempt to compile a Gadget as guest -> redirected to /auth?tab=signup
    fireEvent.click(screen.getByTestId('platform-nav-studio'));
    await screen.findByTestId('desktop-workspace');
    fireEvent.change(screen.getByLabelText('Create New Gadget Prompt'), {
      target: { value: 'Build a custom invoice tracker' },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Compile Gadget/i }));
    });
    expect(await screen.findByTestId('auth-page')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/auth');
    expect(window.location.search).toContain('tab=signup');

    meshBus.close();
  });

  it('2. renders menubar-credits-pill (50.0 cr) for signed-in free_user with Dual-Bucket display and ZERO Top Up Demo Pack button', async () => {
    expect('grantDemoCreditPack' in creditsAiClient).toBe(false);
    expect('grantDemoCreditPack' in backendClient).toBe(false);

    await registerAccount({
      username: 'lockdown_creator',
      email: 'lockdown@example.com',
      password: 'SecurePassword123!',
      displayName: 'Lockdown Creator',
    });

    const testEnv = parseFrontendEnv({ VITE_APP_NAME: 'WalletReadOnlyOS' });
    const meshBus = new OsMeshBus('test_p12_wallet');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell baseEnv={testEnv} meshBus={meshBus} toolRegistry={registry} initialPathname="/studio" />
      );
    });

    const pill = await screen.findByTestId('menubar-credits-pill');
    expect(pill).toHaveTextContent('50.0 cr');

    fireEvent.click(pill);
    const popover = await screen.findByTestId('credit-wallet-popover');
    expect(within(popover).getByText('Bonus Credits (1st)')).toBeInTheDocument();
    expect(within(popover).getByText('Purchased Credits (2nd)')).toBeInTheDocument();
    expect(within(popover).getByTestId('wallet-bonus-credits')).toHaveTextContent('50.0 cr');
    expect(within(popover).getByTestId('wallet-purchased-credits')).toHaveTextContent('0.0 cr');
    expect(within(popover).queryByTestId('wallet-topup-demo-btn')).toBeNull();
    expect(popover.textContent).not.toContain('Top Up Demo Pack');

    meshBus.close();
  });

  it('3. removes ALL client-side BYOK Firebase key inputs and 1-click unauthenticated Judge backdoor from SettingsModal', async () => {
    const frontendSrc = path.resolve(__dirname, '..');
    expect(fs.existsSync(path.join(frontendSrc, 'desktop/settings/FirebaseCredentialsPanel.tsx'))).toBe(
      false
    );
    expect('loginAsJudge' in backendClient).toBe(false);

    const testEnv = parseFrontendEnv({ VITE_APP_NAME: 'ZeroByokOS' });
    const meshBus = new OsMeshBus('test_p12_settings');
    const registry = new ToolRegistry();

    await act(async () => {
      render(
        <DesktopShell baseEnv={testEnv} meshBus={meshBus} toolRegistry={registry} initialPathname="/studio" />
      );
    });

    fireEvent.click(screen.getByTestId('menubar-settings-btn'));
    const modal = await screen.findByRole('dialog', {
      name: /Workspace & Cloud AI Connection Settings/i,
    });

    expect(within(modal).queryByLabelText(/apiKey/i)).toBeNull();
    expect(within(modal).queryByLabelText(/projectId/i)).toBeNull();
    expect(within(modal).queryByLabelText(/appId/i)).toBeNull();
    expect(within(modal).queryByLabelText(/authDomain/i)).toBeNull();
    expect(within(modal).queryByLabelText(/reCAPTCHA/i)).toBeNull();
    expect(within(modal).queryByLabelText(/Debug Token/i)).toBeNull();
    expect(within(modal).queryByRole('button', { name: /1-Click/i })).toBeNull();
    expect(within(modal).queryByRole('button', { name: /Judge Instant Access/i })).toBeNull();

    // Clean read-only backend role-assigned model info + Judge Invite Code input exist (ZERO client model selector)
    expect(within(modal).queryByLabelText('Cloud Architect Model')).toBeNull();
    expect(within(modal).getByTestId('assigned-architect-model')).toBeInTheDocument();
    expect(within(modal).getByTestId('assigned-fallback-model')).toBeInTheDocument();
    expect(
      within(modal).getByText(/Chrome Built-in Gemini Nano 3B · Always \$0\.00 \/ 0\.00 cr on-device/i)
    ).toBeInTheDocument();
    expect(within(modal).getByLabelText('Judge Invite Code')).toBeInTheDocument();

    meshBus.close();
  });

  it('4. routes executeHybridCloudGeneration strictly to POST /api/v1/ai/jobs with zero client modelId and propagates 402, 403, and 429 without client bypass', async () => {
    const envWithClientKeys = parseFrontendEnv({
      VITE_APP_NAME: 'CloudGateOS',
      VITE_FIREBASE_API_KEY: 'AIzaClientKeyShouldNeverBypassServer',
      VITE_FIREBASE_PROJECT_ID: 'proj-bypass-test',
      VITE_FIREBASE_APP_ID: '1:123:web:bypass',
    });

    const cases: Array<{ status: number; code: string; error: string }> = [
      { status: 402, code: 'INSUFFICIENT_CREDITS', error: 'Insufficient credits in wallet.' },
      { status: 403, code: 'GUEST_AUTH_REQUIRED', error: 'Sign in required for Cloud Master.' },
      { status: 429, code: 'RATE_LIMITED', error: 'Per-minute Cloud compilation limit reached.' },
    ];

    for (const c of cases) {
      const spyFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: c.status,
        json: async () => ({ error: c.error, code: c.code }),
      });
      vi.stubGlobal('fetch', spyFetch);

      await expect(
        executeHybridCloudGeneration({
          taskType: 'compile_gadget',
          prompt: 'Build a calculator',
          cfg: envWithClientKeys,
          buildFirebaseParams: (model) => ({
            mode: InferenceMode.ONLY_IN_CLOUD,
            inCloudParams: { model },
          }),
        })
      ).rejects.toMatchObject({
        status: c.status,
        code: c.code,
      });

      expect(spyFetch).toHaveBeenCalledTimes(1);
      expect(String(spyFetch.mock.calls[0][0])).toContain('/api/v1/ai/jobs');
      const sentPayload = JSON.parse(String((spyFetch.mock.calls[0][1] as RequestInit).body));
      expect(sentPayload.modelId).toBeUndefined();
    }

    // Verify runNanoTask ALSO never bypasses Backend Auth/Cap via direct client Firebase calls!
    delete (globalThis as Record<string, unknown>).LanguageModel;
    const zeroDirectFirebaseSpy = vi.fn().mockRejectedValue(new Error('No network expected for unauthenticated guest'));
    vi.stubGlobal('fetch', zeroDirectFirebaseSpy);
    await expect(
      runNanoTask(
        {
          id: 'triage',
          label: 'Triage',
          modality: 'text',
          instruction: 'Classify',
          fields: [{ name: 'status', type: 'string', description: 'Status', required: true }],
        },
        { text: 'Anonymous bot trying to trigger Firebase billing without login' },
        { cfg: envWithClientKeys }
      )
    ).rejects.toThrow(/Local Gemini Nano is not enabled/i);
    expect(zeroDirectFirebaseSpy).not.toHaveBeenCalled();
  });

  it('5. enforces zero /admin routes in frontend/src and strict Zero God-Components line limits', () => {
    const adminRoute = resolveLocationRoute({ pathname: '/admin', search: '' });
    expect((adminRoute as { kind: string }).kind).not.toBe('admin');

    const frontendSrc = path.resolve(__dirname, '..');
    const touchedLimits: Array<[string, number]> = [
      ['desktop/settings/AiPreferencesPanel.tsx', 145],
      ['desktop/settings/SessionAccountPanel.tsx', 305],
      ['desktop/SettingsModal.tsx', 305],
      ['ai/cloudBridge.ts', 305],
      ['api/creditsAiClient.ts', 305],
      ['api/offlineWalletVault.ts', 305],
      ['api/authMeClient.ts', 305],
      ['auth/CreditWalletPopover.tsx', 305],
      ['desktop/MenuBar.tsx', 305],
      ['pages/StorePlatformHeader.tsx', 305],
      ['desktop/DesktopShell.tsx', 305],
      ['desktop/CommandDock.tsx', 305],
    ];

    for (const [rel, max] of touchedLimits) {
      const lines = fs.readFileSync(path.join(frontendSrc, rel), 'utf8').split(/\r?\n/).length;
      expect(lines, `${rel} has ${lines} lines (limit <= ${max})`).toBeLessThanOrEqual(max);
    }

    const allSrc = walkSourceFiles(frontendSrc).filter((f) => {
      const rel = path.relative(frontendSrc, f).replace(/\\/g, '/');
      return !rel.startsWith('gadgets/') || rel === 'gadgets/index.ts';
    });

    for (const file of allSrc) {
      const rel = path.relative(frontendSrc, file).replace(/\\/g, '/');
      const content = fs.readFileSync(file, 'utf8');
      expect(rel.toLowerCase()).not.toContain('admin');
      expect(content).not.toMatch(/['"`]\/admin\b/);
      const lines = content.split(/\r?\n/).length;
      expect(lines, `${rel} has ${lines} lines (limit <= 315)`).toBeLessThanOrEqual(315);
    }
  });
});
