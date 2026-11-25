import type { GadgetSpec } from '../ai/gadgetSpec';
import type { OsThemeMode } from '../config/env';
import { GADGET_UI_CSS } from './gadgetUiCss';
import type { MeshEventMeta } from './meshBus';

export const STRICT_GADGET_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'";

export const RPC_BRIDGE_CHANNEL = 'gadgetos-rpc-v1';

export type GadgetRpcMethod =
  | 'ai.nano'
  | 'ai.master'
  | 'bus.emit'
  | 'tools.call'
  | 'storage.get'
  | 'storage.set'
  | 'clipboard.copy'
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
  eventType?: 'rpc_response' | 'bus_event' | 'storage_sync' | 'tool_action' | 'theme_sync';
  ok?: boolean;
  result?: unknown;
  error?: string;
  topic?: string;
  payload?: unknown;
  busMeta?: MeshEventMeta;
  actionName?: string;
  actionArgs?: Record<string, unknown>;
  theme?: OsThemeMode;
}

function sanitizeGadgetHtml(rawHtml: string): string {
  // Strip any attempt inside generated HTML to override Content-Security-Policy
  return rawHtml.replace(/<meta[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, '');
}

function buildInjectedBridgeScript(gadgetId: string, instanceNonce: string): string {
  const safeGadgetId = JSON.stringify(gadgetId);
  const safeNonce = JSON.stringify(instanceNonce);
  const safeChannel = JSON.stringify(RPC_BRIDGE_CHANNEL);

  return `
(function() {
  const GADGET_ID = ${safeGadgetId};
  const INSTANCE_NONCE = ${safeNonce};
  const BRIDGE = ${safeChannel};
  let seq = 0;
  const pending = new Map();
  const busListeners = new Map();
  const toolActionHandlers = new Map();

  function sendRpc(method, params, timeoutMs) {
    const limit = typeof timeoutMs === 'number' ? timeoutMs : 60000;
    const isIdempotentBootSafe = method === 'storage.get' || method === 'storage.set' || method === 'bus.emit';
    return new Promise((resolve, reject) => {
      const requestId = 'req_' + (++seq) + '_' + Date.now();
      const payload = {
        __osBridge: BRIDGE,
        direction: 'gadget_to_host',
        instanceNonce: INSTANCE_NONCE,
        gadgetId: GADGET_ID,
        requestId: requestId,
        method: method,
        params: params || {}
      };
      const retryTimers = [];
      const clearAllTimers = () => {
        clearTimeout(timer);
        while (retryTimers.length) clearTimeout(retryTimers.pop());
      };
      const timer = setTimeout(() => {
        if (pending.has(requestId)) {
          pending.delete(requestId);
          clearAllTimers();
          reject(new Error('Sandboxed Gadget RPC call timed out: ' + method));
        }
      }, limit);

      pending.set(requestId, { resolve, reject, timer: { clear: clearAllTimers } });
      window.parent.postMessage(payload, '*');

      if (isIdempotentBootSafe) {
        [120, 350, 800].forEach(function(delay) {
          retryTimers.push(setTimeout(function() {
            if (pending.has(requestId)) {
              window.parent.postMessage(payload, '*');
            }
          }, delay));
        });
      }
    });
  }

  window.addEventListener('message', async function(event) {
    const msg = event.data;
    if (!msg || msg.__osBridge !== BRIDGE || msg.direction !== 'host_to_gadget') return;
    if (msg.instanceNonce !== INSTANCE_NONCE) return;

    if (msg.eventType === 'rpc_response' && msg.requestId) {
      const entry = pending.get(msg.requestId);
      if (!entry) return;
      if (entry.timer && typeof entry.timer.clear === 'function') {
        entry.timer.clear();
      } else {
        clearTimeout(entry.timer);
      }
      pending.delete(msg.requestId);
      if (msg.ok) {
        entry.resolve(msg.result);
      } else {
        entry.reject(new Error(msg.error || 'OS RPC call failed'));
      }
      return;
    }

    if (msg.eventType === 'theme_sync' && (msg.theme === 'dark' || msg.theme === 'light')) {
      document.documentElement.setAttribute('data-theme', msg.theme);
      document.documentElement.classList.toggle('dark', msg.theme === 'dark');
      document.documentElement.classList.toggle('light', msg.theme === 'light');
      return;
    }

    if (msg.eventType === 'bus_event' && msg.topic) {
      const listeners = busListeners.get(msg.topic);
      const meta = msg.busMeta || { topic: msg.topic, timestamp: Date.now() };
      if (listeners) {
        listeners.forEach(function(fn) {
          try { fn(msg.payload, meta); } catch (_err) {}
        });
      }
      return;
    }

    if (msg.eventType === 'tool_action' && msg.actionName && msg.requestId) {
      const handler = toolActionHandlers.get(msg.actionName);
      if (!handler) {
        window.parent.postMessage({
          __osBridge: BRIDGE,
          direction: 'gadget_to_host',
          instanceNonce: INSTANCE_NONCE,
          gadgetId: GADGET_ID,
          requestId: msg.requestId,
          method: 'tools.call',
          params: { __toolActionReply: true, ok: false, error: 'No action handler registered for ' + msg.actionName }
        }, '*');
        return;
      }
      try {
        const output = await handler(msg.actionArgs || {});
        window.parent.postMessage({
          __osBridge: BRIDGE,
          direction: 'gadget_to_host',
          instanceNonce: INSTANCE_NONCE,
          gadgetId: GADGET_ID,
          requestId: msg.requestId,
          method: 'tools.call',
          params: { __toolActionReply: true, ok: true, result: output }
        }, '*');
      } catch (err) {
        window.parent.postMessage({
          __osBridge: BRIDGE,
          direction: 'gadget_to_host',
          instanceNonce: INSTANCE_NONCE,
          gadgetId: GADGET_ID,
          requestId: msg.requestId,
          method: 'tools.call',
          params: { __toolActionReply: true, ok: false, error: err && err.message ? err.message : String(err) }
        }, '*');
      }
    }
  });

  window.addEventListener('error', function(ev) {
    window.parent.postMessage({
      __osBridge: BRIDGE,
      direction: 'gadget_to_host',
      instanceNonce: INSTANCE_NONCE,
      gadgetId: GADGET_ID,
      requestId: 'err_' + Date.now(),
      method: 'runtime.error',
      params: { message: ev.message || 'Unhandled script error inside Gadget' }
    }, '*');
  });

  window.addEventListener('unhandledrejection', function(ev) {
    const reason = ev.reason && ev.reason.message ? ev.reason.message : String(ev.reason || 'Unhandled promise rejection');
    window.parent.postMessage({
      __osBridge: BRIDGE,
      direction: 'gadget_to_host',
      instanceNonce: INSTANCE_NONCE,
      gadgetId: GADGET_ID,
      requestId: 'rej_' + Date.now(),
      method: 'runtime.error',
      params: { message: reason }
    }, '*');
  });

  const nanoFn = function(taskId, input) {
    const normalized = typeof input === 'string' ? { text: input } : (input || {});
    return sendRpc('ai.nano', { taskId: taskId, input: normalized }, 120000);
  };

  const masterFn = function(taskId, input) {
    const normalized = typeof input === 'string' ? { text: input } : (input || {});
    return sendRpc('ai.master', { taskId: taskId, input: normalized }, 120000);
  };

  const osSdk = Object.freeze({
    gadgetId: GADGET_ID,
    ai: Object.freeze({
      nano: nanoFn,
      run: nanoFn,
      master: masterFn
    }),
    bus: Object.freeze({
      emit: function(topic, payload) {
        return sendRpc('bus.emit', { topic: topic, payload: payload }, 5000);
      },
      on: function(topic, handler) {
        if (!busListeners.has(topic)) {
          busListeners.set(topic, new Set());
        }
        const set = busListeners.get(topic);
        set.add(handler);
        return function unsubscribe() {
          set.delete(handler);
        };
      }
    }),
    tools: Object.freeze({
      call: function(toolName, args) {
        return sendRpc('tools.call', { toolName: toolName, args: args || {} });
      },
      onAction: function(actionName, handler) {
        toolActionHandlers.set(actionName, handler);
        return function unregister() {
          toolActionHandlers.delete(actionName);
        };
      }
    }),
    storage: Object.freeze({
      get: function(key) {
        return sendRpc('storage.get', { key: key }, 5000);
      },
      set: function(key, value) {
        return sendRpc('storage.set', { key: key, value: value }, 5000);
      }
    }),
    clipboard: Object.freeze({
      copy: function(text) {
        return sendRpc('clipboard.copy', { text: String(text ?? '') }, 5000);
      }
    })
  });

  Object.defineProperty(window, 'os', {
    value: osSdk,
    writable: false,
    configurable: false
  });
})();
`.trim();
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
