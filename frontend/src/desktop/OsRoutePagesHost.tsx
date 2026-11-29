import React from 'react';
import type { CreditWallet, DesktopGadgetRecord, SessionState } from '../api/backendClient';
import type { FrontendEnv, OsThemeMode } from '../config/env';
import type { UiDictionary } from '../i18n/en';
import {
  AuthPage,
  PublishGadgetPage,
  StoreExplorePage,
  StoreProductPage,
} from '../pages';
import { StandalonePwaView } from '../pwa';
import type { GadgetSandboxHostProps, OsMeshBus, ToolRegistry } from '../runtime';
import type { NanoStatusKind } from './MenuBar';
import { resolveInternalUrl, type AuthRouteTab, type ResolvedOsRoute } from './osRouting';
import { PopoutWindowView } from './PopoutWindowView';
import { SharedGadgetView } from './SharedGadgetView';

export interface OsRoutePagesHostProps {
  route: Exclude<ResolvedOsRoute, { kind: 'desktop' }>;
  cfg: FrontendEnv;
  dict: UiDictionary;
  theme: OsThemeMode;
  onToggleTheme: () => void;
  nanoStatus: NanoStatusKind;
  session: SessionState | null;
  gadgets: DesktopGadgetRecord[];
  meshBus: OsMeshBus;
  toolRegistry: ToolRegistry;
  nanoExecutor?: GadgetSandboxHostProps['nanoExecutor'];
  masterExecutor?: GadgetSandboxHostProps['masterExecutor'];
  navigateRoute: (nextUrl: string, nextResolved: ResolvedOsRoute) => void;
  onSessionChange: (next: SessionState) => void;
  onWalletSync: (wallet: CreditWallet) => void;
  onAcceptForkedGadget: (gadget: DesktopGadgetRecord) => void;
  onReplaceGadgetRecord: (previousId: string, updated: DesktopGadgetRecord) => void;
  onOpenGadgetInStudio?: (gadgetId: string) => void;
}

export const OsRoutePagesHost: React.FC<OsRoutePagesHostProps> = ({
  route,
  cfg,
  dict,
  theme,
  onToggleTheme,
  nanoStatus,
  session,
  gadgets,
  meshBus,
  toolRegistry,
  nanoExecutor,
  masterExecutor,
  navigateRoute,
  onSessionChange,
  onWalletSync,
  onAcceptForkedGadget,
  onReplaceGadgetRecord,
  onOpenGadgetInStudio,
}) => {
  const goStudio = () => navigateRoute('/studio', { kind: 'desktop' });
  const goStudioWithPrompt = (draftPrompt?: string) =>
    navigateRoute(
      '/studio',
      draftPrompt?.trim()
        ? { kind: 'desktop', initialDraftPrompt: draftPrompt.trim() }
        : { kind: 'desktop' }
    );
  const goStore = () => navigateRoute('/store', { kind: 'store' });
  const goStoreProduct = (slug: string) =>
    navigateRoute(`/store/${encodeURIComponent(slug)}`, { kind: 'store', slug });
  const goPwa = (slug: string) =>
    navigateRoute(`/app/${encodeURIComponent(slug)}`, { kind: 'pwa', slug });
  const goAuth = (tab: AuthRouteTab = 'signin', returnTo = '/store') =>
    navigateRoute(
      `/auth?tab=${tab}&returnTo=${encodeURIComponent(returnTo)}`,
      { kind: 'auth', tab, returnTo }
    );

  const handleInstalledToStudio = (installed: DesktopGadgetRecord) => {
    onAcceptForkedGadget(installed);
    navigateRoute('/studio', { kind: 'desktop' });
  };

  if (route.kind === 'pwa') {
    return (
      <StandalonePwaView
        slug={route.slug}
        theme={theme}
        onToggleTheme={onToggleTheme}
        cfg={cfg}
        dict={dict}
        meshBus={meshBus}
        toolRegistry={toolRegistry}
        onOpenStudio={goStudio}
        nanoExecutor={nanoExecutor}
        masterExecutor={masterExecutor}
      />
    );
  }

  if (route.kind === 'shared') {
    return (
      <SharedGadgetView
        slug={route.slug}
        theme={theme}
        onToggleTheme={onToggleTheme}
        cfg={cfg}
        dict={dict}
        onBackToDesktop={goStudio}
        onForkedToDesktop={handleInstalledToStudio}
      />
    );
  }

  if (route.kind === 'window') {
    return (
      <PopoutWindowView
        slugOrId={route.slugOrId}
        theme={theme}
        onToggleTheme={onToggleTheme}
        cfg={cfg}
        dict={dict}
        onReturnToDesktop={goStudio}
      />
    );
  }

  if (route.kind === 'store') {
    if (route.slug) {
      return (
        <StoreProductPage
          slug={route.slug}
          cfg={cfg}
          dict={dict}
          theme={theme}
          onToggleTheme={onToggleTheme}
          nanoStatus={nanoStatus}
          session={session}
          meshBus={meshBus}
          toolRegistry={toolRegistry}
          nanoExecutor={nanoExecutor}
          masterExecutor={masterExecutor}
          onSessionChange={onSessionChange}
          onWalletSync={onWalletSync}
          onNavigateStore={goStore}
          onNavigateStudio={goStudio}
          onNavigateAuth={(tab) => goAuth(tab ?? 'signin', `/store/${route.slug}`)}
          onSelectApp={goStoreProduct}
          onOpenPwa={goPwa}
          onInstalledGadget={handleInstalledToStudio}
        />
      );
    }

    return (
      <StoreExplorePage
        cfg={cfg}
        dict={dict}
        theme={theme}
        onToggleTheme={onToggleTheme}
        nanoStatus={nanoStatus}
        session={session}
        onSessionChange={onSessionChange}
        onWalletSync={onWalletSync}
        onNavigateStudio={goStudio}
        onLaunchStudioPrompt={goStudioWithPrompt}
        onNavigateAuth={(tab) => goAuth(tab ?? 'signin', '/store')}
        onSelectApp={goStoreProduct}
        onOpenPwa={goPwa}
        onInstalledGadget={handleInstalledToStudio}
      />
    );
  }

  if (route.kind === 'auth') {
    return (
      <AuthPage
        cfg={cfg}
        dict={dict}
        theme={theme}
        onToggleTheme={onToggleTheme}
        nanoStatus={nanoStatus}
        session={session}
        gadgets={gadgets}
        initialTab={route.tab}
        returnTo={route.returnTo}
        contextMessage={route.contextMessage}
        onSessionChange={onSessionChange}
        onWalletSync={onWalletSync}
        onNavigateStore={goStore}
        onNavigateStudio={goStudio}
        onOpenInStudio={(gadgetId) => {
          navigateRoute('/studio', { kind: 'desktop' });
          onOpenGadgetInStudio?.(gadgetId);
        }}
        onManageShare={(gadgetId) =>
          navigateRoute(`/publish/${encodeURIComponent(gadgetId)}`, { kind: 'publish', gadgetId })
        }
        onOpenStoreProduct={goStoreProduct}
        onOpenPwa={goPwa}
        onAuthComplete={(returnTo) => {
          const dest = returnTo || '/studio';
          navigateRoute(dest, resolveInternalUrl(dest));
        }}
      />
    );
  }

  return (
    <PublishGadgetPage
      gadgetId={route.gadgetId}
      gadgets={gadgets}
      cfg={cfg}
      dict={dict}
      theme={theme}
      onToggleTheme={onToggleTheme}
      nanoStatus={nanoStatus}
      session={session}
      onSessionChange={onSessionChange}
      onWalletSync={onWalletSync}
      onRecordUpdated={(prevId, updated) => {
        onReplaceGadgetRecord(prevId, updated);
        if (updated.id !== prevId) {
          navigateRoute(`/publish/${encodeURIComponent(updated.id)}`, {
            kind: 'publish',
            gadgetId: updated.id,
          });
        }
      }}
      onRequireAuthForPublish={(record) => {
        const ret = `/publish/${encodeURIComponent(record.id)}`;
        navigateRoute(`/auth?tab=signup&returnTo=${encodeURIComponent(ret)}`, {
          kind: 'auth',
          tab: 'signup',
          returnTo: ret,
          contextMessage:
            'Create a free account (+50 Starter Bonus Credits) to publish Gadgets under your @username.',
        });
      }}
      onNavigateStore={goStore}
      onNavigateStudio={goStudio}
      onNavigateAuth={(tab) => goAuth(tab ?? 'signin', `/publish/${route.gadgetId}`)}
      onOpenStoreProduct={goStoreProduct}
      onNavigateSharedPreview={(slug) => navigateRoute(`/g/${slug}`, { kind: 'shared', slug })}
      onOpenPwa={goPwa}
    />
  );
};
