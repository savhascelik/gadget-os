import { Hono } from 'hono';

export const SANDBOX_HOST_CSP =
  "default-src 'none'; script-src 'self' 'unsafe-inline' blob: 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob: mediastream:; font-src data:; worker-src 'self' blob:; connect-src 'none'";

export const SANDBOX_PERMISSIONS_POLICY =
  'display-capture=*, camera=*, microphone=*, clipboard-read=*, clipboard-write=*, autoplay=*, fullscreen=*';

function sanitizeIdentifier(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 120);
  return cleaned || fallback;
}

export function createSandboxHostRoutes() {
  const router = new Hono();

  router.get('/gadgets/:gadgetId', (c) => {
    const gadgetId = sanitizeIdentifier(c.req.param('gadgetId'), 'gad_unknown');
    const nonce = sanitizeIdentifier(c.req.query('nonce'), 'nonce_missing');
    const theme = c.req.query('theme') === 'light' ? 'light' : 'dark';
    const bgHex = theme === 'light' ? '#FFFFFF' : '#12141A';

    c.header('Content-Type', 'text/html; charset=utf-8');
    c.header('Content-Security-Policy', SANDBOX_HOST_CSP);
    c.header('Permissions-Policy', SANDBOX_PERMISSIONS_POLICY);
    c.header('Cross-Origin-Resource-Policy', 'cross-origin');
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Cache-Control', 'no-store');

    const html = `<!doctype html>
<html lang="en" class="${theme}" data-theme="${theme}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="${SANDBOX_HOST_CSP}" />
  <title>Gadget Sandbox</title>
  <style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:${bgHex};}</style>
</head>
<body>
<script>
(function() {
  var BRIDGE = 'gadgetos-rpc-v1';
  var GADGET_ID = ${JSON.stringify(gadgetId)};
  var NONCE = ${JSON.stringify(nonce)};
  var mounted = false;

  function handleMount(ev) {
    var msg = ev.data;
    if (!msg || msg.__osBridge !== BRIDGE || msg.direction !== 'host_to_gadget') return;
    if (msg.instanceNonce !== NONCE || msg.eventType !== 'sandbox_mount_html') return;
    if (mounted || typeof msg.html !== 'string') return;
    mounted = true;
    window.removeEventListener('message', handleMount);
    document.open();
    document.write(msg.html);
    document.close();
  }

  window.addEventListener('message', handleMount);
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({
      __osBridge: BRIDGE,
      direction: 'gadget_to_host',
      instanceNonce: NONCE,
      gadgetId: GADGET_ID,
      requestId: 'boot_' + Date.now(),
      method: 'sandbox.ready',
      params: {}
    }, '*');
  }
})();
</script>
</body>
</html>`;

    return c.body(html, 200);
  });

  return router;
}
