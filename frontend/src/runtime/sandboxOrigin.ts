import type { OsThemeMode } from '../config/env';

export interface ResolveSandboxOriginInput {
  configuredSandboxOrigin?: string;
  hostOrigin?: string;
  hostHostname?: string;
  hostProtocol?: string;
  userAgent?: string;
  isOnline?: boolean;
  localBackendPort?: number;
}

/**
 * Resolves a Dedicated Isolated Sandbox Origin guaranteed to be Cross-Origin
 * (`sandboxOrigin !== hostOrigin`) while remaining a W3C Potentially Trustworthy
 * Secure Context (`window.isSecureContext === true`) so Web Platform APIs such as
 * `getDisplayMedia`, `getUserMedia`, `IndexedDB`, `WebWorkers`, and `AudioContext`
 * execute natively without exposing the OS Shell's origin, cookies, or localStorage.
 */
export function resolveIsolatedSandboxOrigin(input: ResolveSandboxOriginInput = {}): string | null {
  const isOnline = input.isOnline ?? true;
  if (!isOnline) return null;

  const hostOrigin =
    input.hostOrigin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  const hostHostname =
    input.hostHostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');
  const hostProtocol =
    input.hostProtocol ?? (typeof window !== 'undefined' ? window.location.protocol : 'http:');
  const userAgent =
    input.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');

  const explicit = (input.configuredSandboxOrigin ?? '').trim();
  if (explicit) {
    try {
      const parsed = new URL(explicit);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      // Strict Security Invariant: NEVER grant allow-same-origin on the OS Shell's own origin
      if (hostOrigin && parsed.origin.toLowerCase() === hostOrigin.toLowerCase()) {
        return null;
      }
      return parsed.origin;
    } catch {
      return null;
    }
  }

  // Hermetic jsdom unit tests do not run an external HTTP server unless explicitly configured
  if (/\bjsdom\b/i.test(userAgent)) {
    return null;
  }

  // Local development automatic cross-origin loopback pairing:
  // localhost <-> 127.0.0.1 (both are W3C Secure Contexts, strictly distinct Web Origins)
  const port = input.localBackendPort ?? 8787;
  if (hostHostname === 'localhost') {
    const candidate = `http://127.0.0.1:${port}`;
    return candidate.toLowerCase() !== hostOrigin.toLowerCase() ? candidate : null;
  }
  if (hostHostname === '127.0.0.1') {
    const candidate = `http://localhost:${port}`;
    return candidate.toLowerCase() !== hostOrigin.toLowerCase() ? candidate : null;
  }

  // Production automatic sibling subdomain fallback if host starts with app.
  if (hostProtocol === 'https:' && hostHostname.startsWith('app.')) {
    return `https://sandbox.${hostHostname.slice(4)}`;
  }

  return null;
}

export function buildIsolatedGadgetSandboxUrl(
  sandboxOrigin: string,
  gadgetId: string,
  gadgetVersion: number,
  instanceNonce: string,
  theme: OsThemeMode
): string {
  const safeTheme: OsThemeMode = theme === 'light' ? 'light' : 'dark';
  const params = new URLSearchParams({
    v: String(gadgetVersion),
    nonce: instanceNonce,
    theme: safeTheme,
  });
  return `${sandboxOrigin.replace(/\/+$/, '')}/sandbox/gadgets/${encodeURIComponent(gadgetId)}?${params.toString()}`;
}
