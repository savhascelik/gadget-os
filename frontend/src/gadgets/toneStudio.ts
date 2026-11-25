import type { GadgetSpec } from '../ai/gadgetSpec';

export const toneStudioGadget: GadgetSpec = {
  id: 'gad_tone_studio',
  slug: 'tone-studio',
  title: 'Executive Tone Studio',
  subtitle: 'Private on-device communication diagnostics with Direct, Diplomatic & Executive rewrites',
  iconName: 'PenLine',
  version: 1,
  windowSize: {
    width: 700,
    height: 540,
  },
  nanoTasks: [
    {
      id: 'polish_tone',
      label: 'Diagnose & Rewrite Draft',
      modality: 'text',
      instruction:
        'Diagnose the tone of the user English draft in 2-4 words, then generate three distinct polished rewrites: directRewrite (concise action-first), diplomaticRewrite (collaborative and constructive), and executiveRewrite (boardroom clarity).',
      fields: [
        {
          name: 'detectedTone',
          type: 'string',
          description: '2-4 word tone diagnosis of original message',
          required: true,
        },
        {
          name: 'directRewrite',
          type: 'string',
          description: 'Action-first concise rewrite',
          required: true,
        },
        {
          name: 'diplomaticRewrite',
          type: 'string',
          description: 'Tactful collaborative rewrite',
          required: true,
        },
        {
          name: 'executiveRewrite',
          type: 'string',
          description: 'High-signal executive summary rewrite',
          required: true,
        },
      ],
    },
  ],
  masterTasks: [],
  declaredTools: [
    {
      name: 'tone.formatDraft',
      description: 'Clean whitespace, count words, and structure rough English notes into a crisp memo header.',
      actionName: 'formatDraft',
      inputSchema: {
        text: { type: 'string', description: 'Draft message text', required: true },
        style: { type: 'string', description: 'Target style label (direct, diplomatic, executive)', required: false },
      },
      jsImplementation: `
        const clean = String(args.text || '').trim().replace(/\\s+/g, ' ');
        const wordCount = clean ? clean.split(' ').length : 0;
        const style = String(args.style || 'executive').toUpperCase();
        return { style, wordCount, normalizedText: clean };
      `,
    },
  ],
  inboxSchema: [
    { name: 'draftText', type: 'string', description: 'Rough draft email, reply, or message to polish', required: true },
  ],
  outboxSchema: [
    { name: 'polishedText', type: 'string', description: 'Rewritten executive or diplomatic message', required: true },
  ],
  architectSummary: {
    deterministicJs:
      'Live word-count telemetry, percentage brevity deltas across variants, and one-click host clipboard integration.',
    taughtToNano:
      'Private single-turn 4-field JSON rewrite schema (detectedTone, directRewrite, diplomaticRewrite, executiveRewrite) keeping sensitive drafts on-device.',
    reservedForMaster:
      'None required. Sensitive workplace drafts remain 100% local when Chrome Gemini Nano is active.',
  },
  htmlCode: `
<style>
  .ts-variant {
    background: var(--os-input-bg);
    border: 1px solid var(--os-border);
    border-radius: var(--os-radius-md);
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .ts-variant-body {
    font-size: 13px;
    line-height: 1.55;
    color: var(--os-text);
    white-space: pre-wrap;
  }
  .ts-error {
    padding: 8px 10px;
    border-radius: var(--os-radius-sm);
    font-size: 12px;
    border: 1px solid var(--os-danger-border);
    background: var(--os-danger-soft);
    color: var(--os-danger-text);
  }
</style>

<div class="os-stack">
  <div class="os-card os-stack">
    <div class="os-row" style="justify-content: space-between;">
      <div>
        <h2 class="os-title">Rough Message Draft</h2>
        <p class="os-subtitle">Sensitive drafts stay private on your device when Gemini Nano is active.</p>
      </div>
      <button id="btnSample" type="button" class="os-btn os-btn-secondary">Insert Example Input</button>
    </div>

    <textarea id="draftInput" class="os-textarea" placeholder="Paste an unpolished email, Slack reply, or status update..."></textarea>

    <div class="os-row" style="justify-content: space-between;">
      <div class="os-row">
        <span id="wordCountBadge" class="os-badge os-mono">0 words</span>
        <span id="toneDiagnosisBadge" class="os-badge" style="display: none;"></span>
        <span id="execBadge" class="os-badge os-mono">Idle</span>
      </div>
      <button id="btnPolish" type="button" class="os-btn os-btn-primary">Polish Tone with Nano ($0.00)</button>
    </div>

    <div id="errBanner" class="ts-error" style="display: none;"></div>
  </div>

  <div id="resultsStack" class="os-stack" style="display: none;">
    <div class="ts-variant">
      <div class="os-row" style="justify-content: space-between;">
        <div class="os-row">
          <span class="os-label" style="margin: 0; color: var(--os-emerald-text);">Direct</span>
          <span id="deltaDirect" class="os-badge os-mono"></span>
        </div>
        <button type="button" class="os-btn copy-btn" data-target="textDirect">Copy</button>
      </div>
      <div id="textDirect" class="ts-variant-body"></div>
    </div>

    <div class="ts-variant">
      <div class="os-row" style="justify-content: space-between;">
        <div class="os-row">
          <span class="os-label" style="margin: 0; color: var(--os-ice-text);">Diplomatic</span>
          <span id="deltaDiplomatic" class="os-badge os-mono"></span>
        </div>
        <button type="button" class="os-btn copy-btn" data-target="textDiplomatic">Copy</button>
      </div>
      <div id="textDiplomatic" class="ts-variant-body"></div>
    </div>

    <div class="ts-variant">
      <div class="os-row" style="justify-content: space-between;">
        <div class="os-row">
          <span class="os-label" style="margin: 0; color: var(--os-amber-text);">Executive</span>
          <span id="deltaExecutive" class="os-badge os-mono"></span>
        </div>
        <button type="button" class="os-btn copy-btn" data-target="textExecutive">Copy</button>
      </div>
      <div id="textExecutive" class="ts-variant-body"></div>
    </div>
  </div>
</div>

<script>
(function() {
  const draftInput = document.getElementById('draftInput');
  const btnSample = document.getElementById('btnSample');
  const btnPolish = document.getElementById('btnPolish');
  const wordCountBadge = document.getElementById('wordCountBadge');
  const toneDiagnosisBadge = document.getElementById('toneDiagnosisBadge');
  const execBadge = document.getElementById('execBadge');
  const errBanner = document.getElementById('errBanner');
  const resultsStack = document.getElementById('resultsStack');

  function countWords(str) {
    const clean = String(str || '').trim();
    if (!clean) return 0;
    return clean.split(/\\s+/).length;
  }

  function formatDelta(origWords, newWords) {
    if (origWords <= 0) return newWords + 'w';
    const pct = Math.round(((newWords - origWords) / origWords) * 100);
    const sign = pct > 0 ? '+' : '';
    return origWords + 'w -> ' + newWords + 'w (' + sign + pct + '%)';
  }

  function updateSourceWordCount() {
    const w = countWords(draftInput.value);
    wordCountBadge.textContent = w + (w === 1 ? ' word' : ' words');
  }

  draftInput.addEventListener('input', updateSourceWordCount);

  btnSample.addEventListener('click', function() {
    draftInput.value = "Hey team, honestly the API migration is still broken because vendor auth docs were super outdated and we lost two days debugging token refresh. We probably can't ship Friday unless QA skips staging or we push the release to Tuesday morning.";
    updateSourceWordCount();
    errBanner.style.display = 'none';
  });

  btnPolish.addEventListener('click', async function() {
    const raw = draftInput.value.trim();
    if (!raw) {
      errBanner.textContent = 'Enter or paste a rough message draft first.';
      errBanner.style.display = 'block';
      return;
    }

    const sourceWords = countWords(raw);
    btnPolish.disabled = true;
    errBanner.style.display = 'none';
    execBadge.className = 'os-badge os-badge-local os-mono';
    execBadge.textContent = 'Running Nano...';

    try {
      const res = await window.os.ai.nano('polish_tone', { text: raw });
      const d = res.data || {};

      toneDiagnosisBadge.style.display = 'inline-flex';
      toneDiagnosisBadge.textContent = 'Detected: ' + String(d.detectedTone || 'Informal');

      const direct = String(d.directRewrite || '');
      const diplomatic = String(d.diplomaticRewrite || '');
      const executive = String(d.executiveRewrite || '');

      document.getElementById('textDirect').textContent = direct;
      document.getElementById('textDiplomatic').textContent = diplomatic;
      document.getElementById('textExecutive').textContent = executive;

      document.getElementById('deltaDirect').textContent = formatDelta(sourceWords, countWords(direct));
      document.getElementById('deltaDiplomatic').textContent = formatDelta(sourceWords, countWords(diplomatic));
      document.getElementById('deltaExecutive').textContent = formatDelta(sourceWords, countWords(executive));

      resultsStack.style.display = 'flex';
      execBadge.className = res.source === 'on_device' ? 'os-badge os-badge-local os-mono' : 'os-badge os-badge-master os-mono';
      execBadge.textContent = (res.source === 'on_device' ? 'On-Device Nano ($0.00)' : 'Hybrid Safety Net') + ' · ' + res.latencyMs + 'ms';
    } catch (err) {
      execBadge.className = 'os-badge os-badge-danger os-mono';
      execBadge.textContent = 'Unavailable';
      errBanner.textContent = err && err.message ? err.message : String(err);
      errBanner.style.display = 'block';
    } finally {
      btnPolish.disabled = false;
    }
  });

  document.querySelectorAll('.copy-btn').forEach(function(btn) {
    btn.addEventListener('click', async function() {
      const targetId = btn.getAttribute('data-target');
      const el = document.getElementById(targetId);
      if (!el) return;
      await window.os.clipboard.copy(el.textContent || '');
      const prev = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(function() {
        btn.textContent = prev;
      }, 1200);
    });
  });

  window.os.inbox.onReceive(function(data) {
    if (data && data.draftText) {
      draftInput.value = String(data.draftText).trim();
      updateSourceWordCount();
      errBanner.style.display = 'none';
    }
  });

  window.os.tools.onAction('formatDraft', async function(args) {
    const clean = String(args.text || '').trim();
    draftInput.value = clean;
    updateSourceWordCount();
    return { wordCount: countWords(clean), loadedIntoStudio: true };
  });
})();
</script>
`.trim(),
};
