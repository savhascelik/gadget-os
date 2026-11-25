import type { GadgetSpec } from '../ai/gadgetSpec';

export const ndaScannerGadget: GadgetSpec = {
  id: 'gad_nda_scanner',
  slug: 'nda-scanner',
  title: 'Contract & NDA Risk Scanner',
  subtitle: 'Private local 3B clause triage with explicit Cloud Master legal counter-clause escalation',
  iconName: 'Scale',
  version: 1,
  windowSize: {
    width: 720,
    height: 560,
  },
  nanoTasks: [
    {
      id: 'scan_clause',
      label: 'Local Legal Risk Triage',
      modality: 'text',
      instruction:
        'Evaluate the contract or NDA clause for counterparty risk. Classify riskLevel as SAFE, WATCH, or HIGH_RISK, identify the clauseCategory, write a plain-English summary, and state the specific keyConcern.',
      fields: [
        {
          name: 'riskLevel',
          type: 'string',
          description: 'Risk severity classification',
          required: true,
          enumValues: ['SAFE', 'WATCH', 'HIGH_RISK'],
        },
        {
          name: 'clauseCategory',
          type: 'string',
          description: 'Legal category such as IP Assignment, Indemnification, Confidentiality, or Term',
          required: true,
        },
        {
          name: 'summary',
          type: 'string',
          description: 'Concise plain-English explanation of what the clause enforces',
          required: true,
        },
        {
          name: 'keyConcern',
          type: 'string',
          description: 'Primary commercial or legal trap, or "Standard mutual obligation" if safe',
          required: true,
        },
      ],
    },
  ],
  masterTasks: [
    {
      id: 'draft_redline',
      label: 'Draft Protective Counter-Clause',
      instruction:
        'Act as senior commercial technology counsel. Draft a balanced, protective replacement clause (counterClause) that neutralizes the identified keyConcern while remaining commercially reasonable, plus a concise negotiationRationale and fallbackPosition.',
      fields: [
        {
          name: 'counterClause',
          type: 'string',
          description: 'Ready-to-paste protective replacement contract wording',
          required: true,
        },
        {
          name: 'negotiationRationale',
          type: 'string',
          description: 'Why this counter-proposal is fair to both parties',
          required: true,
        },
        {
          name: 'fallbackPosition',
          type: 'string',
          description: 'Acceptable middle-ground concession if counterparty pushes back',
          required: true,
        },
      ],
    },
  ],
  declaredTools: [
    {
      name: 'contracts.triageClause',
      description: 'Heuristic pre-check for uncapped liability, perpetuity, or broad IP assignment keywords.',
      actionName: 'triageClause',
      inputSchema: {
        clause: { type: 'string', description: 'Contract clause text', required: true },
      },
      jsImplementation: `
        const text = String(args.clause || '');
        const lower = text.toLowerCase();
        const flags = [];
        if (lower.includes('perpetuity') || lower.includes('irrevocable')) flags.push('Perpetual/irrevocable grant');
        if (lower.includes('indemnify') && !lower.includes('cap')) flags.push('Potentially uncapped indemnity');
        if (lower.includes('all inventions') || lower.includes('prior inventions')) flags.push('Overbroad IP sweep');
        return { wordCount: text.trim().split(/\\s+/).filter(Boolean).length, heuristicFlags: flags };
      `,
    },
  ],
  inboxSchema: [
    { name: 'clauseText', type: 'string', description: 'Contract, SOW, or NDA clause text to scan', required: true },
  ],
  outboxSchema: [
    {
      name: 'riskLevel',
      type: 'string',
      description: 'Assessed clause risk severity',
      required: true,
      enumValues: ['SAFE', 'WATCH', 'HIGH_RISK'],
    },
    { name: 'clauseCategory', type: 'string', description: 'Clause legal category', required: true },
    { name: 'keyConcern', type: 'string', description: 'Primary commercial or legal concern', required: true },
  ],
  architectSummary: {
    deterministicJs:
      'Severity badge styling, privacy gate keeping SAFE/WATCH clauses strictly local, and redline copy workflow.',
    taughtToNano:
      'Fast on-device 4-field triage (SAFE | WATCH | HIGH_RISK, clauseCategory, summary, keyConcern) at $0.00.',
    reservedForMaster:
      'Nuanced legal redline drafting (ONLY_IN_CLOUD) invoked only when HIGH_RISK is flagged or user requests a counter-clause.',
  },
  htmlCode: `
<style>
  .nda-panel {
    background: var(--os-input-bg);
    border: 1px solid var(--os-border);
    border-radius: var(--os-radius-md);
    padding: 12px;
  }
  .nda-panel.high {
    border-color: var(--os-danger-border);
  }
  .nda-panel.watch {
    border-color: var(--os-amber-border);
  }
  .nda-panel.safe {
    border-color: var(--os-emerald-border);
  }
  .nda-quote {
    background: var(--os-amber-soft);
    border-left: 2px solid var(--os-amber);
    padding: 10px 12px;
    border-radius: 0 6px 6px 0;
    font-size: 13px;
    line-height: 1.55;
    white-space: pre-wrap;
  }
  .nda-err {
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
        <h2 class="os-title">Contract or NDA Clause</h2>
        <p class="os-subtitle">Local Nano triages risk privately first. Escalate to Cloud Master only when redlining is needed.</p>
      </div>
      <button id="btnSample" type="button" class="os-btn os-btn-secondary">Insert Example Input</button>
    </div>

    <textarea id="clauseInput" class="os-textarea" placeholder="Paste any indemnification, IP ownership, non-compete, or confidentiality clause..."></textarea>

    <div class="os-row" style="justify-content: space-between;">
      <span id="scanStatus" class="os-badge os-mono">Private Local Triage Ready</span>
      <div class="os-row">
        <button id="btnScan" type="button" class="os-btn os-btn-primary">Scan Clause Locally ($0.00)</button>
        <button id="btnRedline" type="button" class="os-btn os-btn-master">Draft Master Counter-Clause</button>
      </div>
    </div>

    <div id="errBox" class="nda-err" style="display: none;"></div>
  </div>

  <div id="triageCard" class="nda-panel os-stack" style="display: none;">
    <div class="os-row" style="justify-content: space-between;">
      <div class="os-row">
        <span id="riskBadge" class="os-badge os-mono">SAFE</span>
        <span id="categoryBadge" class="os-badge">Confidentiality</span>
      </div>
      <span id="privacyNote" style="font-size: 11.5px; color: var(--os-text-secondary);">Evaluated locally</span>
    </div>
    <div>
      <span class="os-label">Plain-English Summary</span>
      <div id="summaryText" style="font-size: 13px;"></div>
    </div>
    <div>
      <span class="os-label">Key Exposure</span>
      <div id="concernText" style="font-size: 13px; color: var(--os-amber-text);"></div>
    </div>
    <div id="highRiskCallout" class="os-row" style="justify-content: space-between; display: none; padding-top: 6px; border-top: 1px solid var(--os-border);">
      <span style="font-size: 12px; color: var(--os-danger-text);">High-risk terms detected. Escalate this clause to Cloud Master for protective redline language.</span>
      <button id="btnEscalateInline" type="button" class="os-btn os-btn-master">Escalate to Cloud Master</button>
    </div>
  </div>

  <div id="masterCard" class="os-card os-stack" style="display: none;">
    <div class="os-row" style="justify-content: space-between;">
      <div class="os-row">
        <span class="os-badge os-badge-master">Cloud Master Redline</span>
        <span id="masterLatency" class="os-badge os-mono"></span>
      </div>
      <button id="btnCopyRedline" type="button" class="os-btn">Copy Counter-Clause</button>
    </div>
    <div>
      <span class="os-label">Protective Replacement Wording</span>
      <div id="counterClauseText" class="nda-quote"></div>
    </div>
    <div class="os-grid">
      <div>
        <span class="os-label">Negotiation Rationale</span>
        <div id="rationaleText" style="font-size: 12.5px; color: var(--os-text-secondary);"></div>
      </div>
      <div>
        <span class="os-label">Fallback Position</span>
        <div id="fallbackText" style="font-size: 12.5px; color: var(--os-text-secondary);"></div>
      </div>
    </div>
  </div>
</div>

<script>
(function() {
  let latestConcern = '';

  const clauseInput = document.getElementById('clauseInput');
  const btnSample = document.getElementById('btnSample');
  const btnScan = document.getElementById('btnScan');
  const btnRedline = document.getElementById('btnRedline');
  const btnEscalateInline = document.getElementById('btnEscalateInline');
  const scanStatus = document.getElementById('scanStatus');
  const errBox = document.getElementById('errBox');
  const triageCard = document.getElementById('triageCard');
  const riskBadge = document.getElementById('riskBadge');
  const categoryBadge = document.getElementById('categoryBadge');
  const privacyNote = document.getElementById('privacyNote');
  const summaryText = document.getElementById('summaryText');
  const concernText = document.getElementById('concernText');
  const highRiskCallout = document.getElementById('highRiskCallout');
  const masterCard = document.getElementById('masterCard');
  const masterLatency = document.getElementById('masterLatency');
  const counterClauseText = document.getElementById('counterClauseText');
  const rationaleText = document.getElementById('rationaleText');
  const fallbackText = document.getElementById('fallbackText');
  const btnCopyRedline = document.getElementById('btnCopyRedline');

  btnSample.addEventListener('click', function() {
    clauseInput.value = "Contractor hereby irrevocably assigns to Client all right, title, and interest worldwide in perpetuity in and to any and all inventions, tools, pre-existing libraries, and know-how conceived or used during the engagement, and shall indemnify Client without monetary cap against any third-party claim.";
    errBox.style.display = 'none';
  });

  btnScan.addEventListener('click', async function() {
    const text = clauseInput.value.trim();
    if (!text) {
      errBox.textContent = 'Paste a contract or NDA clause to scan.';
      errBox.style.display = 'block';
      return;
    }

    btnScan.disabled = true;
    errBox.style.display = 'none';
    scanStatus.className = 'os-badge os-badge-local os-mono';
    scanStatus.textContent = 'Scanning Locally...';

    try {
      const res = await window.os.ai.nano('scan_clause', { text: text });
      const d = res.data || {};
      const level = String(d.riskLevel || 'WATCH').toUpperCase();
      latestConcern = String(d.keyConcern || '');

      triageCard.style.display = 'flex';
      triageCard.className = 'nda-panel os-stack ' + (level === 'HIGH_RISK' ? 'high' : level === 'WATCH' ? 'watch' : 'safe');

      riskBadge.textContent = level;
      riskBadge.className = 'os-badge os-mono ' + (level === 'HIGH_RISK' ? 'os-badge-danger' : level === 'WATCH' ? 'os-badge-master' : 'os-badge-local');
      categoryBadge.textContent = String(d.clauseCategory || 'General Clause');
      summaryText.textContent = String(d.summary || '');
      concernText.textContent = latestConcern || 'None';
      privacyNote.textContent = res.source === 'on_device'
        ? '100% On-Device Gemini Nano ($0.00) · ' + res.latencyMs + 'ms'
        : 'Hybrid Cloud Safety Net · ' + res.latencyMs + 'ms';

      highRiskCallout.style.display = level === 'HIGH_RISK' ? 'flex' : 'none';
      scanStatus.textContent = (res.source === 'on_device' ? 'On-Device Nano' : 'Hybrid Safety Net') + ' · ' + res.latencyMs + 'ms';
    } catch (err) {
      scanStatus.className = 'os-badge os-badge-danger os-mono';
      scanStatus.textContent = 'Scan failed';
      errBox.textContent = err && err.message ? err.message : String(err);
      errBox.style.display = 'block';
    } finally {
      btnScan.disabled = false;
    }
  });

  async function triggerMasterRedline() {
    const text = clauseInput.value.trim();
    if (!text) {
      errBox.textContent = 'Paste a contract clause before requesting a Cloud Master counter-clause.';
      errBox.style.display = 'block';
      return;
    }

    btnRedline.disabled = true;
    btnEscalateInline.disabled = true;
    errBox.style.display = 'none';
    scanStatus.className = 'os-badge os-badge-master os-mono';
    scanStatus.textContent = 'Cloud Master Redlining...';

    try {
      const res = await window.os.ai.master('draft_redline', {
        text: text,
        reason: latestConcern || 'Draft commercially balanced protective counter-proposal.'
      });
      const d = res.data || {};
      counterClauseText.textContent = String(d.counterClause || '');
      rationaleText.textContent = String(d.negotiationRationale || '');
      fallbackText.textContent = String(d.fallbackPosition || '');
      masterLatency.textContent = res.latencyMs + 'ms';
      masterCard.style.display = 'flex';
      scanStatus.textContent = 'Cloud Master · ' + res.latencyMs + 'ms';
    } catch (err) {
      scanStatus.className = 'os-badge os-badge-danger os-mono';
      scanStatus.textContent = 'Cloud Master unavailable';
      errBox.textContent = err && err.message ? err.message : String(err);
      errBox.style.display = 'block';
    } finally {
      btnRedline.disabled = false;
      btnEscalateInline.disabled = false;
    }
  }

  btnRedline.addEventListener('click', triggerMasterRedline);
  btnEscalateInline.addEventListener('click', triggerMasterRedline);

  btnCopyRedline.addEventListener('click', async function() {
    await window.os.clipboard.copy(counterClauseText.textContent || '');
    const orig = btnCopyRedline.textContent;
    btnCopyRedline.textContent = 'Copied';
    setTimeout(function() { btnCopyRedline.textContent = orig; }, 1200);
  });

  window.os.inbox.onReceive(function(data) {
    if (data && data.clauseText) {
      clauseInput.value = String(data.clauseText);
      errBox.style.display = 'none';
    }
  });

  window.os.tools.onAction('triageClause', async function(args) {
    clauseInput.value = String(args.clause || '');
    return { loaded: true, length: clauseInput.value.length };
  });
})();
</script>
`.trim(),
};
