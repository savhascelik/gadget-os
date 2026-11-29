/**
 * Zero-dependency Shadcn/Geist UI micro-helpers (`window.os.ui`) injected
 * into the Gadget sandbox: crisp stroke-1.65 Lucide vector icons, declarative
 * `[data-os-icon]` + template-token icon hydration, non-blocking toasts,
 * accessible animated tabs, and 100% honest live telemetry (`[data-os-telemetry]`).
 */
export function buildUiBridgeSnippet(): string {
  return `
  const ICON_PATHS = {
    sparkles: '<path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z"/>',
    cpu: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/>',
    layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    play: '<polygon points="6 3 20 12 6 21 6 3"/>',
    pause: '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    filter: '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
    bolt: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'
  };

  function renderIconSvg(name, size) {
    const px = typeof size === 'number' && size > 0 ? size : 14;
    const key = String(name || 'sparkles').toLowerCase();
    const inner = ICON_PATHS[key] || '<circle cx="12" cy="12" r="8"/>';
    return '<svg width="' + px + '" height="' + px + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
  }

  let hydratingIcons = false;
  function hydrateIconsInDom(rootEl) {
    if (hydratingIcons) return;
    const scope = rootEl || (typeof document !== 'undefined' ? document.body || document : null);
    if (!scope) return;
    hydratingIcons = true;
    try {
      if (typeof scope.querySelectorAll === 'function') {
        const decl = scope.querySelectorAll('[data-os-icon]');
        Array.from(decl || []).forEach(function(el) {
          if (el.querySelector && el.querySelector('svg')) return;
          const iconName = el.getAttribute('data-os-icon');
          if (!iconName) return;
          const sz = Number(el.getAttribute('data-os-size') || 14);
          el.innerHTML = renderIconSvg(iconName, sz > 0 ? sz : 14);
        });
      }
      const doc = (scope && scope.ownerDocument) || (typeof document !== 'undefined' ? document : null);
      if (doc && typeof doc.createTreeWalker === 'function') {
        const tokenRe = /\\$\\{\\s*(?:window\\.)?os\\.ui\\.icon\\(\\s*['"]([^'"]+)['"]\\s*(?:,\\s*(\\d+))?\\s*\\)\\s*\\}/g;
        const showTextMask = typeof NodeFilter !== 'undefined' && NodeFilter.SHOW_TEXT ? NodeFilter.SHOW_TEXT : 4;
        const walker = doc.createTreeWalker(scope, showTextMask, null);
        const hits = [];
        let current;
        while ((current = walker.nextNode())) {
          const parentTag = current.parentNode && current.parentNode.nodeName ? String(current.parentNode.nodeName).toUpperCase() : '';
          if (parentTag === 'SCRIPT' || parentTag === 'STYLE' || parentTag === 'TEXTAREA' || parentTag === 'CODE' || parentTag === 'PRE') continue;
          const val = current.nodeValue || '';
          if (val.indexOf('os.ui.icon(') !== -1 && tokenRe.test(val)) hits.push(current);
          tokenRe.lastIndex = 0;
        }
        hits.forEach(function(textNode) {
          const raw = textNode.nodeValue || '';
          tokenRe.lastIndex = 0;
          const frag = doc.createDocumentFragment();
          let lastIdx = 0;
          let m;
          while ((m = tokenRe.exec(raw)) !== null) {
            if (m.index > lastIdx) frag.appendChild(doc.createTextNode(raw.slice(lastIdx, m.index)));
            const wrap = doc.createElement('span');
            wrap.style.display = 'inline-flex';
            wrap.style.alignItems = 'center';
            wrap.innerHTML = renderIconSvg(m[1], m[2] ? Number(m[2]) : 14);
            if (wrap.firstChild) frag.appendChild(wrap.firstChild);
            lastIdx = m.index + m[0].length;
          }
          if (lastIdx < raw.length) frag.appendChild(doc.createTextNode(raw.slice(lastIdx)));
          if (textNode.parentNode) textNode.parentNode.replaceChild(frag, textNode);
        });
      }
    } finally {
      hydratingIcons = false;
    }
  }

  function showToast(message, variant, durationMs) {
    if (!document || !document.body) return;
    let region = document.querySelector('.os-toast-region');
    if (!region) {
      region = document.createElement('div');
      region.className = 'os-toast-region';
      document.body.appendChild(region);
    }
    const item = document.createElement('div');
    item.className = 'os-toast';
    item.setAttribute('role', 'status');
    item.setAttribute('data-variant', variant || 'info');
    item.textContent = String(message || '');
    region.appendChild(item);
    const ttl = typeof durationMs === 'number' && durationMs > 0 ? durationMs : 3200;
    setTimeout(function() {
      if (item.parentNode) item.parentNode.removeChild(item);
    }, ttl);
  }

  function bindTabs(rootEl) {
    const scope = rootEl || document;
    if (!scope || typeof scope.querySelectorAll !== 'function') return { activate: function() {} };
    const buttons = Array.from(scope.querySelectorAll('[data-os-tab]'));
    const panels = Array.from(scope.querySelectorAll('[data-os-panel]'));
    function activate(targetId) {
      buttons.forEach(function(btn) {
        const active = btn.getAttribute('data-os-tab') === targetId;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      panels.forEach(function(panel) {
        const match = panel.getAttribute('data-os-panel') === targetId;
        if (match) panel.removeAttribute('hidden');
        else panel.setAttribute('hidden', '');
      });
    }
    buttons.forEach(function(btn) {
      btn.addEventListener('click', function() {
        activate(btn.getAttribute('data-os-tab'));
      });
    });
    return { activate: activate };
  }

  function formatHonestTelemetryLabel(snap) {
    if (!snap || !snap.totalCalls || !snap.lastModelUsed) {
      return { text: 'AI Ready · 0 calls', tier: 'idle' };
    }
    const ms = typeof snap.lastLatencyMs === 'number' && snap.lastLatencyMs > 0 ? (' · ' + snap.lastLatencyMs + 'ms') : '';
    if (snap.lastSource === 'on_device') {
      return { text: snap.lastModelUsed + ' · On-Device ($0.00)' + ms, tier: 'on_device' };
    }
    return { text: snap.lastModelUsed + ' · Cloud' + ms, tier: 'cloud' };
  }

  function syncTelemetryDomNodes(rootEl, snap) {
    const scope = rootEl || (typeof document !== 'undefined' ? document : null);
    if (!scope || typeof scope.querySelectorAll !== 'function') return;
    const nodes = scope.querySelectorAll('[data-os-telemetry]');
    if (!nodes || !nodes.length) return;
    const formatted = formatHonestTelemetryLabel(snap || aiStatsState);
    Array.from(nodes).forEach(function(el) {
      el.textContent = formatted.text;
      if (typeof el.setAttribute === 'function') el.setAttribute('data-os-source', formatted.tier);
    });
  }

  function bindTelemetry(targetEl) {
    if (targetEl && typeof targetEl.setAttribute === 'function' && !targetEl.hasAttribute('data-os-telemetry')) {
      targetEl.setAttribute('data-os-telemetry', '');
    }
    syncTelemetryDomNodes(targetEl && targetEl.querySelectorAll ? targetEl : undefined, aiStatsState);
    syncTelemetryDomNodes(undefined, aiStatsState);
    const handler = function(s) { syncTelemetryDomNodes(undefined, s); };
    aiStatsListeners.add(handler);
    return function unbind() { aiStatsListeners.delete(handler); };
  }

  function bootUiDomObservers() {
    hydrateIconsInDom(undefined);
    syncTelemetryDomNodes(undefined, aiStatsState);
    if (typeof MutationObserver === 'function' && document && document.body) {
      const obs = new MutationObserver(function() {
        if (!hydratingIcons) hydrateIconsInDom(document.body);
      });
      obs.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootUiDomObservers);
    } else {
      setTimeout(bootUiDomObservers, 0);
    }
  }

  const osUi = Object.freeze({
    icon: renderIconSvg,
    bindIcons: hydrateIconsInDom,
    toast: showToast,
    bindTabs: bindTabs,
    bindTelemetry: bindTelemetry
  });
`.trim();
}
