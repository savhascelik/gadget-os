import { useCallback, useEffect, useState } from 'react';
import { env } from '../config/env';
import { STATIC_SAME_ORIGIN_PWA_SLUGS } from './staticPwaCatalog';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface PwaInstallState {
  manifestHref: string;
  appleTouchIconHref: string;
  canInstallNatively: boolean;
  isIosSafari: boolean;
  isInstalled: boolean;
  isStandalone: boolean;
  guideOpen: boolean;
  installHint: string | null;
  triggerInstall: () => Promise<void>;
  closeGuide: () => void;
  dismissInstallHint: () => void;
}

export function detectStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia?.('(display-mode: standalone)')?.matches) {
      return true;
    }
    const nav = window.navigator as Navigator & { standalone?: boolean };
    return Boolean(nav?.standalone);
  } catch {
    return false;
  }
}

export function detectIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (detectStandaloneDisplay()) return false;
  const ua = navigator.userAgent || '';
  const isIosDevice =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1);
  return isIosDevice;
}

function upsertHeadMeta(name: string, content: string): () => void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  const created = !el;
  const prev = el?.getAttribute('content') ?? null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', name);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
  return () => {
    if (created && el?.parentNode) el.parentNode.removeChild(el);
    else if (el && prev !== null) el.setAttribute('content', prev);
  };
}

function upsertHeadLink(rel: string, href: string, crossOrigin?: string): () => void {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  const created = !el;
  const prev = el?.getAttribute('href') ?? null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    el.setAttribute('data-gadget-pwa', 'true');
    document.head.appendChild(el);
  }
  if (crossOrigin) el.setAttribute('crossorigin', crossOrigin);
  else el.removeAttribute('crossorigin');
  el.setAttribute('href', href);
  return () => {
    if (created && el?.parentNode) el.parentNode.removeChild(el);
    else if (el && prev !== null) el.setAttribute('href', prev);
  };
}

export function buildManifestHrefForApi(apiBaseUrl: string, encodedSlug: string, pageOrigin?: string): {
  href: string;
  isCrossOrigin: boolean;
} {
  const baseHref = `${apiBaseUrl}/pwa/${encodedSlug}/manifest.webmanifest`;
  if (!/^https?:\/\//i.test(apiBaseUrl) || !pageOrigin) {
    return { href: baseHref, isCrossOrigin: false };
  }
  try {
    const apiOrigin = new URL(apiBaseUrl).origin;
    if (apiOrigin !== pageOrigin) {
      const normalizedSlug = decodeURIComponent(encodedSlug).toLowerCase();
      if (STATIC_SAME_ORIGIN_PWA_SLUGS.has(normalizedSlug)) {
        return {
          href: `/pwa/${encodedSlug}/manifest.webmanifest`,
          isCrossOrigin: false,
        };
      }
      return {
        href: `${baseHref}?origin=${encodeURIComponent(pageOrigin)}`,
        isCrossOrigin: true,
      };
    }
  } catch {
    // Keep same-origin relative fallback
  }
  return { href: baseHref, isCrossOrigin: false };
}

export function usePwaInstallPrompt(slug: string): PwaInstallState {
  const encodedSlug = encodeURIComponent(slug);
  const pageOrigin = typeof window !== 'undefined' ? window.location.origin : undefined;
  const { href: manifestHref, isCrossOrigin } = buildManifestHrefForApi(
    env.apiBaseUrl,
    encodedSlug,
    pageOrigin
  );
  const hasSameOriginStaticIcon =
    /^https?:\/\//i.test(env.apiBaseUrl) &&
    STATIC_SAME_ORIGIN_PWA_SLUGS.has(slug.toLowerCase());
  const appleTouchIconHref = hasSameOriginStaticIcon
    ? `/pwa/${encodedSlug}/icon-192.png`
    : `${env.apiBaseUrl}/pwa/${encodedSlug}/icon-192.png`;

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => detectStandaloneDisplay());
  const [isIosSafari, setIsIosSafari] = useState<boolean>(() => detectIosSafari());
  const [guideOpen, setGuideOpen] = useState(false);
  const [installHint, setInstallHint] = useState<string | null>(null);

  useEffect(() => {
    setIsIosSafari(detectIosSafari());
  }, [slug]);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const cleanups = [
      upsertHeadLink('manifest', manifestHref, isCrossOrigin ? 'anonymous' : undefined),
      upsertHeadLink('apple-touch-icon', appleTouchIconHref),
      upsertHeadMeta('theme-color', '#10B981'),
      upsertHeadMeta('apple-mobile-web-app-capable', 'yes'),
      upsertHeadMeta('apple-mobile-web-app-status-bar-style', 'black-translucent'),
    ];

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
    }

    return () => {
      for (const fn of cleanups) fn();
    };
  }, [appleTouchIconHref, isCrossOrigin, manifestHref]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBeforeInstall = (ev: Event) => {
      ev.preventDefault();
      setDeferredPrompt(ev as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setGuideOpen(false);
      setInstallHint(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    const media = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayChange = () => setIsStandalone(detectStandaloneDisplay());
    media?.addEventListener?.('change', handleDisplayChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
      media?.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  const triggerInstall = useCallback(async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
        setGuideOpen(false);
        setInstallHint(null);
      }
      setDeferredPrompt(null);
      return;
    }

    const iosNow = detectIosSafari();
    setIsIosSafari(iosNow);
    setGuideOpen(true);
    setInstallHint(
      iosNow
        ? 'Tap Share -> Add to Home Screen in Safari to install this Gadget as a full-screen iPhone or iPad app.'
        : 'Open your browser menu and choose "Install App" or "Add to Home Screen" to install this Gadget as a standalone app.'
    );
  }, [deferredPrompt]);

  const closeAll = useCallback(() => {
    setGuideOpen(false);
    setInstallHint(null);
  }, []);

  return {
    manifestHref,
    appleTouchIconHref,
    canInstallNatively: Boolean(deferredPrompt),
    isIosSafari,
    isInstalled,
    isStandalone,
    guideOpen,
    installHint,
    triggerInstall,
    closeGuide: closeAll,
    dismissInstallHint: closeAll,
  };
}
