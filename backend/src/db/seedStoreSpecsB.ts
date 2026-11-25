import type { SeededStoreListingSpec } from './seedStoreSpecsA.js';

export const STORE_SPECS_B: SeededStoreListingSpec[] = [
  {
    id: 'gad_store_nda_triage',
    storeSlug: 'nda-risk-triage',
    category: 'legal_docs',
    storeDescription:
      'Keep confidential contract drafts on-device: Gemini Nano flags non-compete, IP assignment, and indemnity traps locally before optional Cloud redline escalation.',
    installsCount: 412,
    spec: {
      id: 'gad_store_nda_triage',
      slug: 'nda-risk-triage',
      title: 'NDA Risk Triage Scanner',
      subtitle: 'Private local clause risk classification with optional Cloud Master redline drafting',
      iconName: 'Scale',
      version: 1,
      windowSize: { width: 720, height: 540 },
      nanoTasks: [
        {
          id: 'triage_clause',
          label: 'Classify Clause Risk On-Device',
          modality: 'text',
          instruction:
            'Assess the contract clause for one-sided liability, broad IP assignment, or hidden non-compete terms.',
          fields: [
            {
              name: 'riskLevel',
              type: 'string',
              description: 'SAFE, WATCH, or HIGH_RISK',
              required: true,
              enumValues: ['SAFE', 'WATCH', 'HIGH_RISK'],
            },
            { name: 'issueSummary', type: 'string', description: 'Concise plain-English explanation', required: true },
            { name: 'keyPhrase', type: 'string', description: 'Exact risky phrase quoted', required: true },
          ],
        },
      ],
      masterTasks: [
        {
          id: 'draft_redline',
          label: 'Draft Balanced Counter-Clause',
          instruction: 'Rewrite the clause into mutual, market-standard commercial language.',
          fields: [
            { name: 'counterClause', type: 'string', description: 'Proposed replacement wording', required: true },
          ],
        },
      ],
      declaredTools: [],
      architectSummary: {
        deterministicJs: 'Risk badge styling, clause word-count check, and redline copy helper.',
        taughtToNano: 'Private 3-field local clause triage (SAFE | WATCH | HIGH_RISK).',
        reservedForMaster: 'Optional 1-click mutual counter-clause redline generation.',
      },
      htmlCode: `<div class="os-card os-stack">
  <div class="os-row" style="justify-content:space-between;">
    <div><h2 class="os-title">NDA & Clause Risk Triage</h2><p class="os-subtitle">Screen sensitive clauses locally on Gemini Nano ($0.00).</p></div>
    <button id="exNda" type="button" class="os-btn os-btn-secondary">Insert Example</button>
  </div>
  <textarea id="clauseTxt" class="os-textarea" placeholder="Paste NDA or MSA clause here..."></textarea>
  <div class="os-row" style="justify-content:space-between;">
    <span id="riskPill" class="os-badge os-mono">Untested</span>
    <div class="os-row">
      <button id="triageBtn" type="button" class="os-btn os-btn-primary">Triage Locally ($0.00)</button>
      <button id="redlineBtn" type="button" class="os-btn os-btn-master">Draft Redline (Cloud)</button>
    </div>
  </div>
  <div id="triageOut" style="font-size:13px;color:var(--os-text-secondary);"></div>
</div>
<script>
(function(){
  const clauseTxt = document.getElementById('clauseTxt'), riskPill = document.getElementById('riskPill'), triageOut = document.getElementById('triageOut');
  document.getElementById('exNda').addEventListener('click', function(){
    clauseTxt.value = 'Recipient hereby irrevocably assigns all present and future inventions conceived during the 36-month period following discussions, without territorial limit.';
  });
  document.getElementById('triageBtn').addEventListener('click', async function(){
    const res = await window.os.ai.nano('triage_clause', { text: clauseTxt.value });
    const d = (res && res.data) || {};
    riskPill.textContent = d.riskLevel || 'WATCH';
    riskPill.className = d.riskLevel === 'HIGH_RISK' ? 'os-badge os-badge-danger os-mono' : 'os-badge os-badge-local os-mono';
    triageOut.textContent = (d.issueSummary || '') + (d.keyPhrase ? ' ["' + d.keyPhrase + '"]' : '');
  });
  document.getElementById('redlineBtn').addEventListener('click', async function(){
    const res = await window.os.ai.master('draft_redline', { text: clauseTxt.value, reason: 'Mutual redline requested' });
    triageOut.textContent = (res && res.data && res.data.counterClause) || '';
  });
})();
</script>`,
    },
  },
  {
    id: 'gad_store_exec_tone',
    storeSlug: 'executive-tone-studio',
    category: 'productivity',
    storeDescription:
      'Rewrite sensitive stakeholder updates and Slack drafts privately in your browser into Direct, Diplomatic, and Executive variants with zero cloud leakage.',
    installsCount: 476,
    spec: {
      id: 'gad_store_exec_tone',
      slug: 'executive-tone-studio',
      title: 'Executive Tone Studio',
      subtitle: 'On-device stakeholder draft rewriter with live word-delta telemetry',
      iconName: 'PenLine',
      version: 1,
      windowSize: { width: 700, height: 530 },
      nanoTasks: [
        {
          id: 'rewrite_draft',
          label: 'Generate Direct, Diplomatic & Executive Variants',
          modality: 'text',
          instruction: 'Rewrite the message into concise directVersion, diplomaticVersion, and executiveVersion.',
          fields: [
            { name: 'directVersion', type: 'string', description: 'Crisp direct rewrite', required: true },
            { name: 'diplomaticVersion', type: 'string', description: 'Collaborative diplomatic rewrite', required: true },
            { name: 'executiveVersion', type: 'string', description: 'BLUF executive summary rewrite', required: true },
          ],
        },
      ],
      masterTasks: [],
      declaredTools: [],
      architectSummary: {
        deterministicJs: 'Live word count delta calculation and 1-click clipboard copy.',
        taughtToNano: 'Private 3-variant tone calibration on local 3B Gemini Nano.',
        reservedForMaster: 'None; 100% private local text processing.',
      },
      htmlCode: `<div class="os-card os-stack">
  <div class="os-row" style="justify-content:space-between;">
    <div><h2 class="os-title">Executive Tone Studio</h2><p class="os-subtitle">Polish drafts privately on-device ($0.00).</p></div>
    <button id="exTone" type="button" class="os-btn os-btn-secondary">Example</button>
  </div>
  <textarea id="draftIn" class="os-textarea" placeholder="Paste rough message draft..."></textarea>
  <div class="os-row" style="justify-content:space-between;">
    <span id="wordMeta" class="os-badge os-mono">0 words</span>
    <button id="polishBtn" type="button" class="os-btn os-btn-primary">Polish with Nano ($0.00)</button>
  </div>
  <div id="variantsOut" class="os-stack"></div>
</div>
<script>
(function(){
  const draftIn = document.getElementById('draftIn'), wordMeta = document.getElementById('wordMeta'), variantsOut = document.getElementById('variantsOut');
  draftIn.addEventListener('input', function(){
    const words = draftIn.value.trim() ? draftIn.value.trim().split(/\\s+/).length : 0;
    wordMeta.textContent = words + ' words';
  });
  document.getElementById('exTone').addEventListener('click', function(){
    draftIn.value = 'Hey team, the migration slipped again because QA environments were broken all morning so we probably cannot ship Tuesday unless ops fixes staging today.';
    draftIn.dispatchEvent(new Event('input'));
  });
  document.getElementById('polishBtn').addEventListener('click', async function(){
    const res = await window.os.ai.nano('rewrite_draft', { text: draftIn.value });
    const d = (res && res.data) || {};
    variantsOut.innerHTML = '';
    [['Executive BLUF', d.executiveVersion], ['Direct', d.directVersion], ['Diplomatic', d.diplomaticVersion]].forEach(function(pair){
      const box = document.createElement('div');
      box.className = 'os-card';
      const lbl = document.createElement('span'); lbl.className = 'os-label'; lbl.textContent = pair[0];
      const p = document.createElement('div'); p.textContent = pair[1] || '';
      box.appendChild(lbl); box.appendChild(p); variantsOut.appendChild(box);
    });
  });
})();
</script>`,
    },
  },
  {
    id: 'gad_store_log_sanitizer',
    storeSlug: 'json-log-sanitizer',
    category: 'devtools',
    storeDescription:
      'Deterministically scrub bearer tokens, emails, and IPv4 addresses in client JS, then summarize incident root causes locally with Gemini Nano.',
    installsCount: 364,
    spec: {
      id: 'gad_store_log_sanitizer',
      slug: 'json-log-sanitizer',
      title: 'JSON & Log Sanitizer Workbench',
      subtitle: 'Deterministic PII/token scrubber + local Gemini Nano incident root-cause triage',
      iconName: 'Terminal',
      version: 1,
      windowSize: { width: 740, height: 550 },
      nanoTasks: [
        {
          id: 'summarize_incident',
          label: 'Summarize Sanitized Log Root Cause',
          modality: 'text',
          instruction: 'Identify severity, failingService, and probableRootCause from the sanitized log lines.',
          fields: [
            {
              name: 'severity',
              type: 'string',
              description: 'SEV1, SEV2, or SEV3',
              required: true,
              enumValues: ['SEV1', 'SEV2', 'SEV3'],
            },
            { name: 'failingService', type: 'string', description: 'Service or module name', required: true },
            { name: 'probableRootCause', type: 'string', description: 'Concise root-cause hypothesis', required: true },
          ],
        },
      ],
      masterTasks: [],
      declaredTools: [],
      architectSummary: {
        deterministicJs: 'Client-side regex redaction of emails, IPv4s, and Bearer headers before AI inspection.',
        taughtToNano: '3-field incident severity and root-cause extraction on redacted logs.',
        reservedForMaster: 'None; keeps raw production logs off external servers.',
      },
      htmlCode: `<div class="os-card os-stack">
  <div class="os-row" style="justify-content:space-between;">
    <div><h2 class="os-title">JSON & Log Sanitizer Workbench</h2><p class="os-subtitle">Scrub secrets in JS, then diagnose incidents locally ($0.00).</p></div>
    <button id="exLog" type="button" class="os-btn os-btn-secondary">Example Log</button>
  </div>
  <textarea id="logIn" class="os-textarea os-mono" placeholder="Paste stack trace or JSON log lines..."></textarea>
  <div class="os-row" style="justify-content:space-between;">
    <span id="scrubStat" class="os-badge os-mono">0 secrets redacted</span>
    <div class="os-row">
      <button id="scrubBtn" type="button" class="os-btn">Scrub PII Only</button>
      <button id="diagBtn" type="button" class="os-btn os-btn-primary">Scrub & Diagnose ($0.00)</button>
    </div>
  </div>
  <pre id="diagOut" class="os-mono" style="margin:0;white-space:pre-wrap;font-size:12px;color:var(--os-emerald-text);"></pre>
</div>
<script>
(function(){
  const logIn = document.getElementById('logIn'), scrubStat = document.getElementById('scrubStat'), diagOut = document.getElementById('diagOut');
  function scrub(){
    let count = 0;
    const cleaned = logIn.value
      .replace(/Bearer\\s+[A-Za-z0-9._-]+/gi, function(){ count++; return 'Bearer [REDACTED_TOKEN]'; })
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-z]{2,}/g, function(){ count++; return '[REDACTED_EMAIL]'; })
      .replace(/\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b/g, function(){ count++; return '[REDACTED_IP]'; });
    logIn.value = cleaned;
    scrubStat.textContent = count + ' items redacted';
    return cleaned;
  }
  document.getElementById('exLog').addEventListener('click', function(){
    logIn.value = '2026-11-24T18:10:02Z ERROR checkout-worker ip=10.42.8.19 user=ops@acme.io Authorization: Bearer tok_demo_99881122 Connection pool exhausted waiting 5000ms for replica-db-02';
  });
  document.getElementById('scrubBtn').addEventListener('click', scrub);
  document.getElementById('diagBtn').addEventListener('click', async function(){
    const cleaned = scrub();
    const res = await window.os.ai.nano('summarize_incident', { text: cleaned });
    const d = (res && res.data) || {};
    diagOut.textContent = '[' + (d.severity || 'SEV2') + '] ' + (d.failingService || 'service') + ' — ' + (d.probableRootCause || '');
  });
})();
</script>`,
    },
  },
];
