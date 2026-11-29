import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { isCustomModelProviderActive } from '../ai/firebaseClient';
import { backendClient, isAuthenticatedSession, type CreditWallet, type SessionState } from '../api/backendClient';
import { useJudgeInviteAutoLogin } from '../auth/useJudgeInviteAutoLogin';
import { env, type FrontendEnv } from '../config/env';
import { getEffectiveEnv, subscribeRuntimeConfigChanges } from '../config/runtimeKeys';
import { useOsTheme } from '../config/theme';
import { createEnDictionary } from '../i18n/en';
import { globalMeshBus, globalToolRegistry, type GadgetSandboxHostProps, type OsMeshBus, type ToolRegistry } from '../runtime';
import { CommandDock } from './CommandDock';
import { DesktopLaunchpadGrid } from './DesktopLaunchpadGrid';
import { GadgetWindow } from './GadgetWindow';
import { useDesktopWorkspace } from './hooks/useDesktopWorkspace';
import { MenuBar } from './MenuBar';
import { OsRoutePagesHost } from './OsRoutePagesHost';
import { resolveLocationRoute, type ResolvedOsRoute } from './osRouting';
import { SettingsModal } from './SettingsModal';
import { UserAppsModal } from './UserAppsModal';

export { resolveLocationRoute, type ResolvedOsRoute } from './osRouting';

export interface DesktopShellProps {
  baseEnv?: FrontendEnv;
  meshBus?: OsMeshBus;
  toolRegistry?: ToolRegistry;
  initialPathname?: string;
  initialSearch?: string;
  nanoExecutor?: GadgetSandboxHostProps['nanoExecutor'];
  masterExecutor?: GadgetSandboxHostProps['masterExecutor'];
}

export const DesktopShell: React.FC<DesktopShellProps> = ({
  baseEnv = env,
  meshBus = globalMeshBus,
  toolRegistry = globalToolRegistry,
  initialPathname,
  initialSearch,
  nanoExecutor,
  masterExecutor,
}) => {
  const [configVersion, setConfigVersion] = useState(0);
  useEffect(() => subscribeRuntimeConfigChanges(() => setConfigVersion((v) => v + 1)), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const effectiveCfg = useMemo(() => getEffectiveEnv(baseEnv), [baseEnv, configVersion]);
  const dict = useMemo(() => createEnDictionary(effectiveCfg), [effectiveCfg]);
  const { theme, setTheme, toggleTheme } = useOsTheme(effectiveCfg.defaultTheme);
  const isLight = theme === 'light';

  const [route, setRoute] = useState<ResolvedOsRoute>(() =>
    resolveLocationRoute({
      pathname: initialPathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/'),
      search: initialSearch ?? (typeof window !== 'undefined' ? window.location.search : ''),
    })
  );

  useEffect(() => {
    if (route.kind !== 'pwa' && !(route.kind === 'store' && route.slug) && typeof document !== 'undefined') {
      document.title = effectiveCfg.appName;
    }
  }, [effectiveCfg.appName, route]);

  useEffect(() => {
    if (initialPathname !== undefined || typeof window === 'undefined') return;
    const onPop = () => setRoute(resolveLocationRoute({ pathname: window.location.pathname, search: window.location.search }));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [initialPathname]);

  const navigateRoute = useCallback((nextUrl: string, nextResolved: ResolvedOsRoute) => {
    if (typeof window !== 'undefined' && window.history?.pushState) window.history.pushState({}, '', nextUrl);
    setRoute(nextResolved);
  }, []);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [userAppsOpen, setUserAppsOpen] = useState(false);
  const [vipBanner, setVipBanner] = useState<string | null>(null);

  const ws = useDesktopWorkspace({ effectiveCfg, meshBus, toolRegistry, onRequireSettings: () => setSettingsOpen(true) });

  const syncedUserRef = useRef<string | null>(null);
  useEffect(() => {
    const sess = ws.session;
    if (!sess || !isAuthenticatedSession(sess) || syncedUserRef.current === sess.user.id) return;
    syncedUserRef.current = sess.user.id;
    if (sess.settings?.theme === 'dark' || sess.settings?.theme === 'light') setTheme(sess.settings.theme);
  }, [setTheme, ws.session]);

  const applySessionTransition = useCallback(
    (nextSession: SessionState) => {
      ws.setSession(nextSession);
      void ws.reloadDesktopForUser(nextSession.user.id);
    },
    [ws]
  );

  useJudgeInviteAutoLogin({
    initialSearch,
    onActivated: useCallback(
      (nextSession: SessionState, bannerMessage: string) => {
        applySessionTransition(nextSession);
        setVipBanner(bannerMessage);
      },
      [applySessionTransition]
    ),
  });

  const handleToggleTheme = useCallback(() => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    toggleTheme();
    if (isAuthenticatedSession(ws.session)) void backendClient.updateMySettings({ theme: nextTheme }).catch(() => undefined);
  }, [theme, toggleTheme, ws.session]);

  const handleWalletSync = useCallback(
    (wallet: CreditWallet) => ws.setSession((prev) => (prev ? { ...prev, wallet } : prev)),
    [ws]
  );

  const openStorePage = useCallback(() => navigateRoute('/store', { kind: 'store' }), [navigateRoute]);

  const handleAuthOrAppsButton = useCallback(() => {
    if (isAuthenticatedSession(ws.session)) {
      setUserAppsOpen(true);
      return;
    }
    navigateRoute('/auth', { kind: 'auth', tab: 'signin', returnTo: '/studio' });
  }, [navigateRoute, ws.session]);

  const redirectGuestToSignup = useCallback(() => {
    const msg = 'Create a free account (+50 Starter Bonus Credits) to compile new Gadgets with Cloud Master.';
    navigateRoute('/auth?tab=signup&returnTo=%2Fstudio', { kind: 'auth', tab: 'signup', returnTo: '/studio', contextMessage: msg });
  }, [navigateRoute]);

  const handleGuardedCompile = useCallback(
    async (promptText: string) => {
      const canCompile = Boolean(ws.session?.permissions?.can_compile);
      if (!canCompile && !isCustomModelProviderActive()) {
        redirectGuestToSignup();
        return;
      }
      try {
        await ws.handleCompileNewGadget(promptText);
      } catch (err) {
        if ((err as { status?: number })?.status === 401 || (err as { code?: string })?.code === 'GUEST_AUTH_REQUIRED') {
          redirectGuestToSignup();
          return;
        }
        throw err;
      }
    },
    [redirectGuestToSignup, ws]
  );

  const userAppsModalNode = (
    <UserAppsModal
      open={userAppsOpen} onClose={() => setUserAppsOpen(false)} theme={theme} session={ws.session} gadgets={ws.gadgets}
      onOpenInStudio={(gadgetId) => { navigateRoute('/studio', { kind: 'desktop' }); ws.openOrToggleGadget(gadgetId); }}
      onManageShare={(id) => navigateRoute(`/publish/${encodeURIComponent(id)}`, { kind: 'publish', gadgetId: id })}
      onOpenStoreProduct={(slug) => navigateRoute(`/store/${encodeURIComponent(slug)}`, { kind: 'store', slug })}
      onOpenPwa={(slug) => navigateRoute(`/app/${encodeURIComponent(slug)}`, { kind: 'pwa', slug })}
      onSwitchAccountPage={() => navigateRoute('/auth', { kind: 'auth', tab: 'signin', returnTo: '/studio' })}
      onSessionChange={applySessionTransition}
    />
  );

  if (route.kind !== 'desktop') {
    return (
      <>
        <OsRoutePagesHost
          route={route} cfg={effectiveCfg} dict={dict} theme={theme} onToggleTheme={handleToggleTheme}
          nanoStatus={ws.nanoStatus} session={ws.session} gadgets={ws.gadgets} meshBus={meshBus} toolRegistry={toolRegistry}
          nanoExecutor={nanoExecutor} masterExecutor={masterExecutor} navigateRoute={navigateRoute}
          onSessionChange={applySessionTransition} onWalletSync={handleWalletSync}
          onAcceptForkedGadget={ws.acceptForkedGadget} onReplaceGadgetRecord={ws.replaceGadgetRecord}
          onOpenUserApps={() => setUserAppsOpen(true)}
        />
        {userAppsModalNode}
      </>
    );
  }

  return (
    <div
      data-testid="desktop-workspace"
      data-theme={theme}
      className={`os-desktop-canvas relative flex h-screen w-screen flex-col overflow-hidden ${isLight ? 'text-[#0F172A]' : 'text-zinc-100'}`}
    >
      <MenuBar
        cfg={effectiveCfg}
        dict={dict}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        nanoStatus={ws.nanoStatus}
        warmupPercent={ws.warmupPercent}
        onTriggerWarmup={ws.handleWarmup}
        metrics={ws.metrics}
        toolRegistry={toolRegistry}
        session={ws.session}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenStore={openStorePage}
        onOpenAuth={handleAuthOrAppsButton}
        onWalletSync={handleWalletSync}
      />

      {vipBanner && (
        <div
          role="status"
          data-testid="judge-activated-banner"
          className={`z-30 flex items-center justify-between gap-2 border-b px-4 py-1.5 text-xs font-medium ${
            isLight ? 'border-amber-600/30 bg-amber-50 text-[#92400E]' : 'border-amber-500/30 bg-amber-500/12 text-amber-200'
          }`}
        >
          <span className="flex items-center gap-2">
            <ShieldCheck size={14} strokeWidth={1.5} className="text-amber-400" />
            <span>{vipBanner}</span>
          </span>
          <button type="button" aria-label="Dismiss VIP banner" onClick={() => setVipBanner(null)}>
            <X size={13} strokeWidth={1.5} />
          </button>
        </div>
      )}

      <main className="relative flex-1 overflow-hidden p-5">
        <DesktopLaunchpadGrid
          gadgets={ws.gadgets}
          currentUserId={ws.session?.user.id}
          theme={theme}
          cfg={effectiveCfg}
          dict={dict}
          onOpenGadget={ws.openOrToggleGadget}
          onOpenStore={openStorePage}
        />
        {ws.gadgets.map((record) => (
          <GadgetWindow
            key={record.id}
            record={record}
            installedGadgets={ws.gadgets}
            pinnedBusSourceGadgetId={ws.pinnedBusSources[record.id] ?? null}
            isFocused={ws.focusedGadgetId === record.id}
            theme={theme}
            cfg={effectiveCfg}
            dict={dict}
            meshBus={meshBus}
            toolRegistry={toolRegistry}
            onFocus={ws.focusGadgetWindow}
            onUpdateWindow={ws.updateGadgetWindow}
            onChangePinnedBusSource={ws.setPinnedBusSource}
            onRefineGadget={ws.handleRefineGadget}
            onActivateVersion={ws.handleActivateGadgetVersion}
            onForkGadget={ws.handleForkOwnedGadget}
            onShareGadget={ws.handleShareGadget}
            onOpenPublishShareModal={(rec) => navigateRoute(`/publish/${encodeURIComponent(rec.id)}`, { kind: 'publish', gadgetId: rec.id })}
            onTelemetryActivity={ws.handleTelemetryActivity}
            onNavigateSharedPreview={(slug) => navigateRoute(`/g/${slug}`, { kind: 'shared', slug })}
            onOpenStandalonePwa={(slug) => navigateRoute(`/app/${slug}`, { kind: 'pwa', slug })}
            nanoExecutor={nanoExecutor}
            masterExecutor={masterExecutor}
          />
        ))}
      </main>

      <CommandDock
        gadgets={ws.gadgets}
        currentUserId={ws.session?.user.id}
        focusedGadgetId={ws.focusedGadgetId}
        theme={theme}
        quota={ws.session?.quota}
        dict={dict}
        initialPrompt={route.initialDraftPrompt}
        onConsumeInitialPrompt={() => setRoute({ kind: 'desktop' })}
        onSelectGadget={ws.openOrToggleGadget}
        onOpenStore={openStorePage}
        onCompileNewGadget={handleGuardedCompile}
        onRunCodeMode={ws.handleRunCodeMode}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        cfg={effectiveCfg}
        dict={dict}
        session={ws.session}
        onRedeemJudgeInvite={async (code) => applySessionTransition(await backendClient.redeemJudgeInvite(code))}
        onClaimAccount={async (params) => applySessionTransition(await backendClient.claimWorkspace(params))}
      />
      {userAppsModalNode}
    </div>
  );
};
