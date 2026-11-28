import type { GadgetSpec } from '../ai/gadgetSpec';
import type { OsThemeMode } from '../config/env';
import { buildInjectedBridgeScript, RPC_BRIDGE_CHANNEL } from './bridgeScriptBuilder';
import { GADGET_UI_CSS } from './gadgetUiCss';
import type { MeshEventMeta } from './meshBus';

export { buildInjectedBridgeScript, RPC_BRIDGE_CHANNEL };

export const STRICT_GADGET_CSP =
  "default-src 'none'; script-src 'self' 'unsafe-inline' blob: 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob: mediastream:; font-src data:; worker-src 'self' blob:; connect-src 'none'";

export type GadgetRpcMethod =
  | 'sandbox.ready'
  | 'ai.nano'
  | 'ai.prompt'
  | 'ai.master'
  | 'bus.emit'
  | 'outbox.send'
  | 'tools.call'
  | 'storage.get'
  | 'storage.set'
  | 'clipboard.copy'
  | 'os.openNanoGuide'
  | 'runtime.error';

export interface GadgetRpcRequest {
  __osBridge: typeof RPC_BRIDGE_CHANNEL;
  direction: 'gadget_to_host';
  instanceNonce: string;
  gadgetId: string;
  requestId: string;
  method: GadgetRpcMethod;
  params: Record<string, unknown>;
}

export interface GadgetRpcResponse {
  __osBridge: typeof RPC_BRIDGE_CHANNEL;
  direction: 'host_to_gadget';
  instanceNonce: string;
  requestId?: string;
  eventType?:
    | 'sandbox_mount_html'
    | 'rpc_response'
    | 'bus_event'
    | 'inbox_deliver'
    | 'storage_sync'
    | 'tool_action'
    | 'theme_sync';
  html?: string;
  ok?: boolean;
  result?: unknown;
  error?: string;
  topic?: string;
  payload?: unknown;
  busMeta?: MeshEventMeta;
  adaptedPayload?: Record<string, unknown>;
  inboxMeta?: MeshEventMeta;
  actionName?: string;
  actionArgs?: Record<string, unknown>;
  theme?: OsThemeMode;
}

function sanitizeGadgetHtml(rawHtml: string): string {
  // Strip any attempt inside generated HTML to override Content-Security-Policy
  return rawHtml.replace(/<meta[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, '');
}

export function buildSandboxedGadgetSrcDoc(
  gadget: GadgetSpec,
  instanceNonce: string,
  theme: OsThemeMode = 'dark'
): string {
  const safeTheme: OsThemeMode = theme === 'light' ? 'light' : 'dark';
  const cleanHtml = sanitizeGadgetHtml(gadget.htmlCode);
  const headInjection = [
    `<meta charset="UTF-8" />`,
    `<meta name="viewport" content="width=device-width, initial-scale=1.0" />`,
    `<meta http-equiv="Content-Security-Policy" content="${STRICT_GADGET_CSP}" />`,
    `<style id="os-gadget-ui-css">${GADGET_UI_CSS}</style>`,
    `<script>${buildInjectedBridgeScript(gadget.id, instanceNonce)}</script>`,
  ].join('\n');

  if (/<html[\s>]/i.test(cleanHtml)) {
    const withThemeAttr = cleanHtml.replace(
      /<html([^>]*)>/i,
      `<html$1 data-theme="${safeTheme}" class="${safeTheme}">`
    );
    if (/<head[\s>]/i.test(withThemeAttr)) {
      return withThemeAttr.replace(/<head([^>]*)>/i, `<head$1>\n${headInjection}`);
    }
    return withThemeAttr.replace(
      /<html([^>]*)>/i,
      `<html$1>\n<head>\n${headInjection}\n</head>`
    );
  }

  return [
    `<!doctype html>`,
    `<html lang="en" class="${safeTheme}" data-theme="${safeTheme}">`,
    `<head>`,
    headInjection,
    `</head>`,
    `<body class="os-surface">`,
    cleanHtml,
    `</body>`,
    `</html>`,
  ].join('\n');
}
