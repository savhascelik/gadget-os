/**
 * Builds the injected `window.os.worker` runtime factory so Gadgets can offload
 * heavy Canvas/OffscreenCanvas frame processing, WebAssembly kernels, DSP, or
 * continuous stream pipelines to a dedicated background Web Worker thread with
 * zero-copy Transferables and direct `ctx.os.ai` access.
 */
export function buildWorkerBridgeSnippet(): string {
  return `
  function createGadgetWorker(handlersOrScript) {
    let workerBootstrap = '';
    if (typeof handlersOrScript === 'string') {
      workerBootstrap = handlersOrScript;
    } else if (typeof handlersOrScript === 'function') {
      workerBootstrap = 'self.__defaultFn = (' + handlersOrScript.toString() + ');\\n' +
        'self.registerHandler("default", self.__defaultFn);';
    } else if (handlersOrScript && typeof handlersOrScript === 'object') {
      const entries = Object.keys(handlersOrScript).map(function(k) {
        const fn = handlersOrScript[k];
        if (typeof fn !== 'function') return '';
        let src = fn.toString().trim();
        if (!/^function\\b|^async\\s+function\\b|^\\(|^[a-zA-Z_$][a-zA-Z0-9_$]*\\s*=>/.test(src)) {
          src = src.startsWith('async ')
            ? 'async function ' + src.slice(6)
            : 'function ' + src;
        }
        return 'self.registerHandler(' + JSON.stringify(k) + ', ' + src + ');';
      }).filter(Boolean).join('\\n');
      workerBootstrap = entries;
    } else {
      throw new Error('window.os.worker.create requires an object of handler functions, a function, or a worker JS string.');
    }

    const fullWorkerSource = [
      '(function() {',
      '  const handlers = new Map();',
      '  const pendingHostCalls = new Map();',
      '  let hostSeq = 0;',
      '  function callHostAi(method, payload) {',
      '    return new Promise(function(resolve, reject) {',
      '      const hid = "wh_" + (++hostSeq) + "_" + Date.now();',
      '      pendingHostCalls.set(hid, { resolve: resolve, reject: reject });',
      '      self.postMessage({ __osWorker: true, kind: "host_rpc", hid: hid, method: method, payload: payload });',
      '    });',
      '  }',
      '  function emitEvent(eventName, data, transferList) {',
      '    self.postMessage({ __osWorker: true, kind: "event", event: String(eventName), data: data }, transferList || []);',
      '  }',
      '  const workerOs = Object.freeze({',
      '    emit: emitEvent,',
      '    ai: Object.freeze({',
      '      nano: function(taskId, input) { return callHostAi("nano", { taskId: taskId, input: input }); },',
      '      prompt: function(input) { return callHostAi("prompt", { input: input }); },',
      '      master: function(taskId, input) { return callHostAi("master", { taskId: taskId, input: input }); }',
      '    })',
      '  });',
      '  const workerCtx = Object.freeze({ emit: emitEvent, os: workerOs, ai: workerOs.ai });',
      '  self.os = workerOs;',
      '  self.emit = emitEvent;',
      '  self.registerHandler = function(name, fn) { if (typeof fn === "function") handlers.set(String(name), fn); };',
      '  self.addEventListener("message", async function(ev) {',
      '    const msg = ev.data;',
      '    if (!msg || !msg.__osWorker) return;',
      '    if (msg.kind === "host_rpc_reply" && msg.hid) {',
      '      const p = pendingHostCalls.get(msg.hid);',
      '      if (!p) return;',
      '      pendingHostCalls.delete(msg.hid);',
      '      if (msg.ok) p.resolve(msg.result); else p.reject(new Error(msg.error || "Worker OS AI call failed"));',
      '      return;',
      '    }',
      '    if (msg.kind === "call" && msg.cid) {',
      '      const fn = handlers.get(msg.method);',
      '      if (!fn) {',
      '        self.postMessage({ __osWorker: true, kind: "reply", cid: msg.cid, ok: false, error: "Unknown worker handler: " + msg.method });',
      '        return;',
      '      }',
      '      try {',
      '        const out = await fn(msg.payload, workerCtx);',
      '        if (out && typeof out === "object" && Array.isArray(out.__transfer)) {',
      '          self.postMessage({ __osWorker: true, kind: "reply", cid: msg.cid, ok: true, result: out.value }, out.__transfer);',
      '        } else {',
      '          const autoTx = (typeof ArrayBuffer !== "undefined" && out instanceof ArrayBuffer) || (typeof ImageBitmap !== "undefined" && out instanceof ImageBitmap) ? [out] : [];',
      '          self.postMessage({ __osWorker: true, kind: "reply", cid: msg.cid, ok: true, result: out }, autoTx);',
      '        }',
      '      } catch (err) {',
      '        self.postMessage({ __osWorker: true, kind: "reply", cid: msg.cid, ok: false, error: err && err.message ? err.message : String(err) });',
      '      }',
      '    }',
      '  });',
      '})();',
      workerBootstrap
    ].join('\\n');

    const blob = new Blob([fullWorkerSource], { type: 'application/javascript' });
    const blobUrl = URL.createObjectURL(blob);
    const worker = new Worker(blobUrl);
    let callSeq = 0;
    const pendingCalls = new Map();
    const eventSubscribers = new Map();

    worker.addEventListener('message', async function(ev) {
      const msg = ev.data;
      if (!msg || !msg.__osWorker) return;
      if (msg.kind === 'reply' && msg.cid) {
        const entry = pendingCalls.get(msg.cid);
        if (!entry) return;
        pendingCalls.delete(msg.cid);
        if (msg.ok) entry.resolve(msg.result);
        else entry.reject(new Error(msg.error || 'Worker call failed'));
        return;
      }
      if (msg.kind === 'event' && msg.event) {
        const subs = eventSubscribers.get(msg.event);
        if (subs) subs.forEach(function(cb) { try { cb(msg.data); } catch (_e) {} });
        return;
      }
      if (msg.kind === 'host_rpc' && msg.hid) {
        try {
          let res;
          if (msg.method === 'nano') res = await nanoFn(msg.payload.taskId, msg.payload.input);
          else if (msg.method === 'prompt') res = await promptFn(msg.payload.input);
          else if (msg.method === 'master') res = await masterFn(msg.payload.taskId, msg.payload.input);
          else throw new Error('Unsupported worker host RPC: ' + msg.method);
          worker.postMessage({ __osWorker: true, kind: 'host_rpc_reply', hid: msg.hid, ok: true, result: res });
        } catch (err) {
          worker.postMessage({ __osWorker: true, kind: 'host_rpc_reply', hid: msg.hid, ok: false, error: err && err.message ? err.message : String(err) });
        }
      }
    });

    return Object.freeze({
      raw: worker,
      call: function(method, payload, transferList) {
        const actualMethod = typeof handlersOrScript === 'function' && payload === undefined ? 'default' : String(method);
        const actualPayload = typeof handlersOrScript === 'function' && payload === undefined ? method : payload;
        return new Promise(function(resolve, reject) {
          const cid = 'wc_' + (++callSeq) + '_' + Date.now();
          pendingCalls.set(cid, { resolve: resolve, reject: reject });
          worker.postMessage({ __osWorker: true, kind: 'call', cid: cid, method: actualMethod, payload: actualPayload }, transferList || []);
        });
      },
      on: function(eventName, callback) {
        const key = String(eventName);
        if (!eventSubscribers.has(key)) eventSubscribers.set(key, new Set());
        const set = eventSubscribers.get(key);
        set.add(callback);
        return function unsubscribe() { set.delete(callback); };
      },
      terminate: function() {
        worker.terminate();
        URL.revokeObjectURL(blobUrl);
        pendingCalls.forEach(function(p) { p.reject(new Error('Worker terminated')); });
        pendingCalls.clear();
      }
    });
  }
`.trim();
}
