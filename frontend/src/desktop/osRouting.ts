import { parseStandalonePwaRoute } from '../pwa';
import { parseSharedGadgetRoute, parseWindowPopoutRoute } from '../runtime';

export type AuthRouteTab = 'signin' | 'signup';
export type GadgetStudioTab = 'preview' | 'brain' | 'code';

export type ResolvedOsRoute =
  | { kind: 'desktop'; initialDraftPrompt?: string }
  | { kind: 'gadget_studio'; slugOrId: string; initialTab?: GadgetStudioTab }
  | { kind: 'store'; slug?: string }
  | { kind: 'auth'; tab?: AuthRouteTab; returnTo?: string; contextMessage?: string }
  | { kind: 'publish'; gadgetId: string }
  | { kind: 'shared'; slug: string }
  | { kind: 'window'; slugOrId: string }
  | { kind: 'pwa'; slug: string };

export function sanitizeReturnTo(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return undefined;
  if (/^\/(auth|login|register)(\/|\?|$)/i.test(trimmed)) return '/';
  return trimmed;
}

export function resolveLocationRoute(loc: { pathname: string; search: string }): ResolvedOsRoute {
  const cleanPath = (loc.pathname || '/').replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(loc.search || '');

  if (cleanPath === '/studio') {
    const qPrompt = params.get('prompt')?.trim();
    return qPrompt ? { kind: 'desktop', initialDraftPrompt: qPrompt } : { kind: 'desktop' };
  }

  const studioAppMatch = /^\/(?:studio|brain)\/([^/?#]+)$/i.exec(cleanPath);
  if (studioAppMatch?.[1]) {
    const rawTab = params.get('tab')?.toLowerCase();
    const initialTab: GadgetStudioTab =
      rawTab === 'brain' || cleanPath.toLowerCase().startsWith('/brain/')
        ? 'brain'
        : rawTab === 'code'
          ? 'code'
          : 'preview';
    return { kind: 'gadget_studio', slugOrId: decodeURIComponent(studioAppMatch[1]), initialTab };
  }

  if (cleanPath === '/store') {
    return { kind: 'store' };
  }
  const storeMatch = /^\/store\/([^/?#]+)$/i.exec(cleanPath);
  if (storeMatch?.[1]) {
    return { kind: 'store', slug: decodeURIComponent(storeMatch[1]) };
  }

  if (cleanPath === '/auth' || cleanPath === '/account' || cleanPath === '/login' || cleanPath === '/register') {
    const tabParam = params.get('tab')?.toLowerCase();
    const tab: AuthRouteTab =
      cleanPath === '/register' || tabParam === 'signup' ? 'signup' : 'signin';
    const returnTo = sanitizeReturnTo(params.get('returnTo'));
    return { kind: 'auth', tab, returnTo };
  }

  const publishMatch = /^\/publish\/([^/?#]+)$/i.exec(cleanPath);
  if (publishMatch?.[1]) {
    return { kind: 'publish', gadgetId: decodeURIComponent(publishMatch[1]) };
  }

  const pwaSlug = parseStandalonePwaRoute(loc.pathname, loc.search);
  if (pwaSlug) return { kind: 'pwa', slug: pwaSlug };

  const pathShared = parseSharedGadgetRoute(loc.pathname);
  if (pathShared) return { kind: 'shared', slug: pathShared };

  const pathWindow = parseWindowPopoutRoute(loc.pathname);
  if (pathWindow) return { kind: 'window', slugOrId: pathWindow };

  const qShared = params.get('shared')?.trim();
  if (qShared) return { kind: 'shared', slug: qShared };

  const qWindow = params.get('window')?.trim();
  if (qWindow) return { kind: 'window', slugOrId: qWindow };

  if (params.get('judge')?.trim()) {
    return { kind: 'desktop' };
  }

  return { kind: 'store' };
}

export function resolveInternalUrl(url: string): ResolvedOsRoute {
  const safe = sanitizeReturnTo(url) ?? '/';
  const qIdx = safe.indexOf('?');
  if (qIdx === -1) {
    return resolveLocationRoute({ pathname: safe, search: '' });
  }
  return resolveLocationRoute({
    pathname: safe.slice(0, qIdx) || '/',
    search: safe.slice(qIdx),
  });
}
