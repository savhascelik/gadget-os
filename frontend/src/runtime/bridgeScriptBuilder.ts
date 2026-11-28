import { buildProvenanceGuardSnippet } from './provenanceGuardSnippet';
import { buildUiBridgeSnippet } from './uiBridgeSnippet';
import { buildWorkerBridgeSnippet } from './workerBridgeSnippet';

export const RPC_BRIDGE_CHANNEL = 'gadgetos-rpc-v1';

export function buildInjectedBridgeScript(gadgetId: string, instanceNonce: string): string {
  const safeGadgetId = JSON.stringify(gadgetId);
  const safeNonce = JSON.stringify(instanceNonce);
  const safeChannel = JSON.stringify(RPC_BRIDGE_CHANNEL);
  const workerSnippet = buildWorkerBridgeSnippet();
  const uiSnippet = buildUiBridgeSnippet();
  const provenanceSnippet = buildProvenanceGuardSnippet();

  return `
(function() {
  const GADGET_ID = ${safeGadgetId};
  const INSTANCE_NONCE = ${safeNonce};
  const BRIDGE = ${safeChannel};
  let seq = 0;
  const pending = new Map();
  const busListeners = new Map();
  const inboxListeners = new Set();
  const toolActionHandlers = new Map();
  const aiStatsListeners = new Set();
  const aiStatsState = { localCalls: 0, cloudFallbackCalls: 0, masterCalls: 0, totalCalls: 0, totalLatencyMs: 0, estimatedUsdSaved: 0 };

  function recordAiCallStat(kind, res) {
    const latency = res && typeof res.latencyMs === 'number' ? res.latencyMs : 0;
    aiStatsState.totalCalls += 1;
    aiStatsState.totalLatencyMs += latency;
    if (kind === 'master' || (res && res.source === 'cloud_master_delegated')) {
      aiStatsState.masterCalls += 1;
    } else if (res && res.source === 'in_cloud_fallback') {
      aiStatsState.cloudFallbackCalls += 1;
    } else {
      aiStatsState.localCalls += 1;
      aiStatsState.estimatedUsdSaved = Number((aiStatsState.estimatedUsdSaved + 0.005).toFixed(4));
    }
    const snap = Object.assign({}, aiStatsState);
    aiStatsListeners.forEach(function(fn) { try { fn(snap); } catch (_e) {} });
    if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      try { window.dispatchEvent(new CustomEvent('os:ai-stats', { detail: snap })); } catch (_e) {}
    }
    if (kind !== 'master') {
      try { auditExecutionProvenance(res, snap); } catch (_e) {}
    }
  }

  function isExtensionErrorSource(text) {
    return typeof text === 'string' && /(?:chrome|moz|safari-web)-extension:\\/\\//i.test(text);
  }

  function sendRpc(method, params, timeoutMs) {
    const limit = typeof timeoutMs === 'number' ? timeoutMs : 60000;
    const isIdempotentBootSafe =
      method === 'storage.get' || method === 'storage.set' || method === 'bus.emit' || method === 'outbox.send';
    return new Promise((resolve, reject) => {
      const requestId = 'req_' + (++seq) + '_' + Date.now();
      const payload = {
        __osBridge: BRIDGE, direction: 'gadget_to_host', instanceNonce: INSTANCE_NONCE,
        gadgetId: GADGET_ID, requestId: requestId, method: method, params: params || {}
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
            if (pending.has(requestId)) window.parent.postMessage(payload, '*');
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
      if (entry.timer && typeof entry.timer.clear === 'function') entry.timer.clear();
      else clearTimeout(entry.timer);
      pending.delete(msg.requestId);
      if (msg.ok) entry.resolve(msg.result);
      else entry.reject(new Error(msg.error || 'OS RPC call failed'));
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
      if (listeners) listeners.forEach(function(fn) { try { fn(msg.payload, meta); } catch (_err) {} });
      return;
    }

    if (msg.eventType === 'inbox_deliver' && msg.adaptedPayload) {
      const meta = msg.inboxMeta || { topic: 'inbox.message', timestamp: Date.now() };
      if (inboxListeners.size > 0) {
        inboxListeners.forEach(function(fn) { try { fn(msg.adaptedPayload, meta); } catch (_err) {} });
        return;
      }
      const topicSet = meta.topic ? busListeners.get(meta.topic) : null;
      if (topicSet && topicSet.size > 0) {
        topicSet.forEach(function(fn) { try { fn(msg.adaptedPayload, meta); } catch (_err) {} });
        return;
      }
      if (busListeners.size > 0) {
        busListeners.forEach(function(set) { set.forEach(function(fn) { try { fn(msg.adaptedPayload, meta); } catch (_err) {} }); });
        return;
      }
      const inputEl = document.querySelector('textarea, input[type="text"]');
      if (inputEl) {
        inputEl.value = typeof msg.adaptedPayload.text === 'string'
          ? msg.adaptedPayload.text
          : JSON.stringify(msg.adaptedPayload, null, 2);
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }

    if (msg.eventType === 'tool_action' && msg.actionName && msg.requestId) {
      const handler = toolActionHandlers.get(msg.actionName);
      if (!handler) {
        window.parent.postMessage({
          __osBridge: BRIDGE, direction: 'gadget_to_host', instanceNonce: INSTANCE_NONCE,
          gadgetId: GADGET_ID, requestId: msg.requestId, method: 'tools.call',
          params: { __toolActionReply: true, ok: false, error: 'No action handler registered for ' + msg.actionName }
        }, '*');
        return;
      }
      try {
        const output = await handler(msg.actionArgs || {});
        window.parent.postMessage({
          __osBridge: BRIDGE, direction: 'gadget_to_host', instanceNonce: INSTANCE_NONCE,
          gadgetId: GADGET_ID, requestId: msg.requestId, method: 'tools.call',
          params: { __toolActionReply: true, ok: true, result: output }
        }, '*');
      } catch (err) {
        window.parent.postMessage({
          __osBridge: BRIDGE, direction: 'gadget_to_host', instanceNonce: INSTANCE_NONCE,
          gadgetId: GADGET_ID, requestId: msg.requestId, method: 'tools.call',
          params: { __toolActionReply: true, ok: false, error: err && err.message ? err.message : String(err) }
        }, '*');
      }
    }
  });

  window.addEventListener('error', function(ev) {
    if (isExtensionErrorSource(ev && ev.filename) || isExtensionErrorSource(ev && ev.error && ev.error.stack)) return;
    window.parent.postMessage({
      __osBridge: BRIDGE, direction: 'gadget_to_host', instanceNonce: INSTANCE_NONCE,
      gadgetId: GADGET_ID, requestId: 'err_' + Date.now(), method: 'runtime.error',
      params: { message: ev.message || 'Unhandled script error inside Gadget' }
    }, '*');
  });

  window.addEventListener('unhandledrejection', function(ev) {
    const stack = ev && ev.reason && ev.reason.stack ? String(ev.reason.stack) : '';
    if (isExtensionErrorSource(stack)) return;
    const reason = ev.reason && ev.reason.message ? ev.reason.message : String(ev.reason || 'Unhandled promise rejection');
    window.parent.postMessage({
      __osBridge: BRIDGE, direction: 'gadget_to_host', instanceNonce: INSTANCE_NONCE,
      gadgetId: GADGET_ID, requestId: 'rej_' + Date.now(), method: 'runtime.error',
      params: { message: reason }
    }, '*');
  });

  const nanoFn = function(taskId, input) {
    const normalized = typeof input === 'string' ? { text: input } : (input || {});
    return sendRpc('ai.nano', { taskId: taskId, input: normalized }, 120000).then(function(r) {
      recordAiCallStat('nano', r);
      return r;
    });
  };

  const promptFn = function(input) {
    const normalized = typeof input === 'string' ? { text: input } : (input || {});
    return sendRpc('ai.prompt', { input: normalized }, 120000).then(function(r) {
      recordAiCallStat('prompt', r);
      return r;
    });
  };

  const masterFn = function(taskId, input) {
    const normalized = typeof input === 'string' ? { text: input } : (input || {});
    return sendRpc('ai.master', { taskId: taskId, input: normalized }, 180000).then(function(r) {
      recordAiCallStat('master', r);
      return r;
    });
  };

  ${workerSnippet}
  ${uiSnippet}
  ${provenanceSnippet}

  const osSdk = Object.freeze({
    gadgetId: GADGET_ID,
    ai: Object.freeze({
      nano: nanoFn,
      run: nanoFn,
      prompt: promptFn,
      master: masterFn,
      stats: function() { return Object.assign({}, aiStatsState); },
      onStats: function(fn) {
        if (typeof fn !== 'function') return function noop() {};
        aiStatsListeners.add(fn);
        return function unsubscribe() { aiStatsListeners.delete(fn); };
      }
    }),
    ui: osUi,
    worker: Object.freeze({ create: createGadgetWorker }),
    bus: Object.freeze({
      emit: function(topic, payload) { return sendRpc('bus.emit', { topic: topic, payload: payload }, 5000); },
      on: function(topic, handler) {
        if (!busListeners.has(topic)) busListeners.set(topic, new Set());
        const set = busListeners.get(topic);
        set.add(handler);
        return function unsubscribe() { set.delete(handler); };
      }
    }),
    inbox: Object.freeze({
      onReceive: function(handler) {
        if (typeof handler !== 'function') return function noop() {};
        inboxListeners.add(handler);
        return function unsubscribe() { inboxListeners.delete(handler); };
      }
    }),
    outbox: Object.freeze({
      send: function(payload, opts) {
        const options = opts || {};
        return sendRpc('outbox.send', {
          payload: payload, topic: options.topic || 'inbox.message', targetGadgetId: options.targetGadgetId || null
        }, 5000);
      }
    }),
    tools: Object.freeze({
      call: function(toolName, args) { return sendRpc('tools.call', { toolName: toolName, args: args || {} }); },
      onAction: function(actionName, handler) {
        toolActionHandlers.set(actionName, handler);
        return function unregister() { toolActionHandlers.delete(actionName); };
      }
    }),
    storage: Object.freeze({
      get: function(key) { return sendRpc('storage.get', { key: key }, 5000); },
      set: function(key, value) { return sendRpc('storage.set', { key: key, value: value }, 5000); }
    }),
    clipboard: Object.freeze({
      copy: function(text) { return sendRpc('clipboard.copy', { text: String(text ?? '') }, 5000); }
    })
  });

  Object.defineProperty(window, 'os', { value: osSdk, writable: false, configurable: false });
})();
`.trim();
}
