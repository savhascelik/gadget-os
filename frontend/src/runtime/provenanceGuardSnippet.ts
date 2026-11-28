/**
 * OS-Level Execution Provenance Truth Guard injected into every Gadget sandbox.
 * Guarantees a Gadget can NEVER falsely claim "Local Gemini Nano ($0.00)" in its UI
 * when the call actually executed via `in_cloud_fallback` (e.g. when Chrome's local
 * Nano or Multimodal Vision flag is disabled in the current browser).
 */
export function buildProvenanceGuardSnippet(): string {
  return `
  function auditExecutionProvenance(res, snap) {
    if (!document || !document.body || !res) return;
    const src = res.source || 'on_device';
    document.documentElement.setAttribute('data-last-ai-source', src);

    const existingBar = document.getElementById('os-provenance-truth-bar');
    if (src === 'on_device') {
      if (existingBar && existingBar.parentNode) {
        existingBar.parentNode.removeChild(existingBar);
      }
      return;
    }

    if (src !== 'in_cloud_fallback') return;

    const runAudit = function() {
      let bar = document.getElementById('os-provenance-truth-bar');
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'os-provenance-truth-bar';
        bar.setAttribute('role', 'status');
        bar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 12px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:11px;line-height:1.35;background:rgba(245,158,11,0.14);border-bottom:1px solid rgba(245,158,11,0.38);color:var(--os-text,#fbbf24);z-index:9999;';
        const msgSpan = document.createElement('span');
        msgSpan.id = 'os-provenance-truth-msg';
        const guideBtn = document.createElement('button');
        guideBtn.type = 'button';
        guideBtn.textContent = 'Enable $0 Local Nano';
        guideBtn.style.cssText = 'flex-shrink:0;padding:3px 9px;border-radius:6px;border:1px solid rgba(245,158,11,0.5);background:rgba(245,158,11,0.2);color:inherit;font:inherit;font-weight:600;cursor:pointer;';
        guideBtn.addEventListener('click', function() {
          sendRpc('os.openNanoGuide', {}, 3000).catch(function() {});
        });
        bar.appendChild(msgSpan);
        bar.appendChild(guideBtn);
        document.body.insertBefore(bar, document.body.firstChild);
      }
      const msgEl = document.getElementById('os-provenance-truth-msg');
      const ms = typeof res.latencyMs === 'number' ? res.latencyMs + 'ms' : 'live';
      if (msgEl) {
        msgEl.textContent = 'Hybrid Cloud Fallback (Gemini Flash Lite · ' + ms + ') — Chrome Local Nano or Multimodal Vision flag is inactive in this browser.';
      }

      if (snap && snap.localCalls === 0 && snap.cloudFallbackCalls > 0) {
        const candidates = document.querySelectorAll('.os-badge-local, .os-badge, .os-statusbar span, [id*="status"], [id*="badge"], [class*="badge"]');
        const misleadingRe = /(?:local\\s*(?:gemini\\s*)?nano|on[-\\s]?device|\\$0(?:\\.00)?)/i;
        candidates.forEach(function(el) {
          if (!el || el.id === 'os-provenance-truth-msg' || el.children.length > 1) return;
          const txt = (el.textContent || '').trim();
          if (txt && misleadingRe.test(txt)) {
            el.classList.remove('os-badge-local');
            el.classList.add('os-badge-amber');
            el.textContent = 'Hybrid Cloud Fallback (' + snap.cloudFallbackCalls + (snap.cloudFallbackCalls === 1 ? ' call' : ' calls') + ')';
          }
        });
      }
    };

    Promise.resolve().then(function() {
      runAudit();
      setTimeout(runAudit, 25);
    });
  }
`.trim();
}
