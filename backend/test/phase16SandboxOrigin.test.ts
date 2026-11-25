import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AppDatabase } from '../src/db/database.js';
import { SANDBOX_HOST_CSP, SANDBOX_PERMISSIONS_POLICY } from '../src/routes/sandboxHost.js';

describe('Phase 16 — Dedicated Cross-Origin Gadget Sandbox Host (/sandbox/gadgets/:id)', () => {
  let db: AppDatabase;
  let app: ReturnType<typeof createApp>['app'];

  beforeEach(() => {
    const instance = createApp({
      appName: 'GadgetOSSandboxOriginTest',
      sqliteDbPath: ':memory:',
      jwtSecret: 'phase16-sandbox-secret-not-leaked',
      serverGeminiApiKey: 'phase16-gemini-key-not-leaked',
    });
    app = instance.app;
    db = instance.db;
  });

  afterEach(() => {
    db.close();
  });

  it('serves clean HTML5 Origin Bootloader with connect-src none CSP, Permissions-Policy, CORP cross-origin, and zero secret leaks', async () => {
    const res = await app.request(
      '/sandbox/gadgets/gad_receipt_splitter?v=1&nonce=nonce_test_99&theme=light'
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(res.headers.get('content-security-policy')).toBe(SANDBOX_HOST_CSP);
    expect(res.headers.get('content-security-policy')).toContain("connect-src 'none'");
    expect(res.headers.get('content-security-policy')).toContain('media-src data: blob: mediastream:');
    expect(res.headers.get('permissions-policy')).toBe(SANDBOX_PERMISSIONS_POLICY);
    expect(res.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');

    const html = await res.text();
    expect(html).toContain('data-theme="light"');
    expect(html).toContain('"gad_receipt_splitter"');
    expect(html).toContain('"nonce_test_99"');
    expect(html).toContain("method: 'sandbox.ready'");
    expect(html).toContain("msg.eventType !== 'sandbox_mount_html'");
    expect(html).not.toContain('phase16-sandbox-secret-not-leaked');
    expect(html).not.toContain('phase16-gemini-key-not-leaked');
  });

  it('sanitizes malicious gadgetId/nonce query strings to prevent reflected XSS in bootloader', async () => {
    const maliciousId = encodeURIComponent('gad_bad"><script>alert(1)</script>');
    const maliciousNonce = encodeURIComponent("bad'<svg onload=alert(1)>");
    const res = await app.request(
      `/sandbox/gadgets/${maliciousId}?nonce=${maliciousNonce}&theme=dark`
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<svg onload=alert(1)>');
  });
});
