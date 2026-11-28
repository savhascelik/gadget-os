import type { StoreCategory, StoredGadgetSpec } from '../types.js';

export interface SeededStoreListingSpec {
  id: string;
  storeSlug: string;
  category: StoreCategory;
  storeDescription: string;
  installsCount: number;
  spec: StoredGadgetSpec;
}

export const STORE_SPECS_A: SeededStoreListingSpec[] = [
  {
    id: 'gad_store_region_ocr',
    storeSlug: 'region-ocr-snipper',
    category: 'vision_ocr',
    storeDescription:
      'Extract structured key-value pairs and clean Markdown/CSV tables from whiteboard photos, slides, and document snips locally via Gemini Nano.',
    installsCount: 0,
    spec: {
      id: 'gad_store_region_ocr',
      slug: 'region-ocr-snipper',
      title: 'Region OCR Snipper',
      subtitle: 'Multimodal document & whiteboard snip extractor with instant CSV/Markdown export',
      iconName: 'FileText',
      version: 1,
      windowSize: { width: 700, height: 540 },
      nanoTasks: [
        {
          id: 'extract_snip',
          label: 'Extract Structured Snip Text & Rows',
          modality: 'image_and_text',
          instruction: 'Read the uploaded image or OCR text and extract heading, summaryText, and structured rows.',
          fields: [
            { name: 'heading', type: 'string', description: 'Document heading', required: true },
            { name: 'summaryText', type: 'string', description: 'Clean transcribed text', required: true },
            {
              name: 'rows',
              type: 'object_array',
              description: 'Structured label/value pairs found in snip',
              required: true,
              itemFields: [
                { name: 'label', type: 'string', description: 'Column or key', required: true },
                { name: 'value', type: 'string', description: 'Extracted value', required: true },
              ],
            },
          ],
        },
      ],
      masterTasks: [],
      declaredTools: [],
      architectSummary: {
        deterministicJs: 'FileReader image encoding, CSV/Markdown table serializer, and clipboard export.',
        taughtToNano: 'Multimodal JPEG/PNG OCR transcription into heading, summaryText, and rows.',
        reservedForMaster: 'None required at runtime; runs 100% locally at $0.00.',
      },
      htmlCode: `<div class="os-card os-stack">
  <div class="os-row" style="justify-content:space-between;">
    <div><h2 class="os-title">Region OCR & Table Snipper</h2><p class="os-subtitle">Drop a PNG/JPEG snip or notes for local Nano extraction.</p></div>
    <button id="sampleBtn" type="button" class="os-btn os-btn-secondary">Insert Example</button>
  </div>
  <input id="imgFile" type="file" accept="image/png,image/jpeg" class="os-input" />
  <textarea id="rawNotes" class="os-textarea" placeholder="Optional context or raw text..."></textarea>
  <div class="os-row" style="justify-content:space-between;">
    <span id="statusPill" class="os-badge os-mono">Idle</span>
    <div class="os-row">
      <button id="copyCsvBtn" type="button" class="os-btn">Copy CSV</button>
      <button id="runBtn" type="button" class="os-btn os-btn-primary">Extract Snip</button>
    </div>
  </div>
  <div id="outSummary" class="os-mono" style="font-size:12px;color:var(--os-text-secondary);"></div>
  <table class="os-table"><thead><tr><th>Label</th><th>Value</th></tr></thead><tbody id="rowsBody"></tbody></table>
</div>
<script>
(function(){
  let imgB64 = '', imgMime = '', rows = [];
  const imgFile = document.getElementById('imgFile'), rawNotes = document.getElementById('rawNotes'), statusPill = document.getElementById('statusPill'), outSummary = document.getElementById('outSummary'), rowsBody = document.getElementById('rowsBody');
  imgFile.addEventListener('change', function(e){
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const r = new FileReader(); r.onload = function(){ imgB64 = String(r.result||''); imgMime = f.type; }; r.readAsDataURL(f);
  });
  document.getElementById('sampleBtn').addEventListener('click', function(){
    rawNotes.value = 'Q4 INVOICE #INV-8841\\nVendor: CloudEdge Systems\\nCompute Cluster: $1,420.00\\nDue Date: 2026-12-15';
  });
  document.getElementById('runBtn').addEventListener('click', async function(){
    const res = await window.os.ai.nano('extract_snip', { text: rawNotes.value, imageBase64: imgB64 || undefined, mimeType: imgMime || undefined });
    const d = (res && res.data) || {};
    outSummary.textContent = (d.heading ? d.heading + ': ' : '') + (d.summaryText || '');
    rows = Array.isArray(d.rows) ? d.rows : [];
    rowsBody.innerHTML = '';
    rows.forEach(function(item){
      const tr = document.createElement('tr'), td1 = document.createElement('td'), td2 = document.createElement('td');
      td1.textContent = item.label || ''; td2.className = 'os-mono'; td2.textContent = item.value || '';
      tr.appendChild(td1); tr.appendChild(td2); rowsBody.appendChild(tr);
    });
    statusPill.className = res.source === 'on_device' ? 'os-badge os-badge-local os-mono' : 'os-badge os-badge-amber os-mono';
    statusPill.textContent = (res.modelUsed || (res.source === 'on_device' ? 'gemini-nano' : 'cloud-fallback')) + ' · ' + res.latencyMs + 'ms';
  });
  document.getElementById('copyCsvBtn').addEventListener('click', function(){
    window.os.clipboard.copy(['label,value'].concat(rows.map(function(r){ return JSON.stringify(r.label||'')+','+JSON.stringify(r.value||''); })).join('\\n'));
  });
})();
</script>`,
    },
  },
  {
    id: 'gad_store_scope_rate',
    storeSlug: 'scope-rate-analyzer',
    category: 'finance_freelance',
    storeDescription:
      'Parse messy client briefs into estimated deliverables on-device, compute risk-buffered freelance quotes in JS, and escalate complex SOW clauses to Cloud Master.',
    installsCount: 0,
    spec: {
      id: 'gad_store_scope_rate',
      slug: 'scope-rate-analyzer',
      title: 'Scope Creep & Rate Analyzer',
      subtitle: 'Local brief decomposition + deterministic day-rate & buffer quote calculator',
      iconName: 'Calculator',
      version: 1,
      windowSize: { width: 720, height: 550 },
      nanoTasks: [
        {
          id: 'parse_deliverables',
          label: 'Extract Deliverables & Ambiguity Score',
          modality: 'text',
          instruction: 'Extract deliverables with estimated hours and scopeCreepRisk (LOW, MEDIUM, HIGH).',
          fields: [
            {
              name: 'scopeCreepRisk',
              type: 'string',
              description: 'Risk level',
              required: true,
              enumValues: ['LOW', 'MEDIUM', 'HIGH'],
            },
            { name: 'missingSpecs', type: 'string', description: 'Unstated assumptions', required: true },
            {
              name: 'deliverables',
              type: 'object_array',
              description: 'Deliverables',
              required: true,
              itemFields: [
                { name: 'title', type: 'string', description: 'Deliverable', required: true },
                { name: 'hours', type: 'number', description: 'Estimated hours', required: true },
              ],
            },
          ],
        },
      ],
      masterTasks: [
        {
          id: 'audit_sow',
          label: 'Draft Protective SOW Boundaries',
          instruction: 'Write concise statement-of-work boundary clauses protecting against revision creep.',
          fields: [{ name: 'sowClause', type: 'string', description: 'Protective SOW clause', required: true }],
        },
      ],
      declaredTools: [],
      architectSummary: {
        deterministicJs: 'Hourly rate, risk buffer %, and milestone deposit arithmetic.',
        taughtToNano: '3-field deliverable hours and scopeCreepRisk extraction on-device.',
        reservedForMaster: 'Optional SOW protective boundary drafting.',
      },
      htmlCode: `<div class="os-card os-stack">
  <div class="os-row" style="justify-content:space-between;">
    <div><h2 class="os-title">Client Brief & Rate Estimator</h2><p class="os-subtitle">Decompose asks locally and calculate buffered project pricing.</p></div>
    <button id="exBtn" type="button" class="os-btn os-btn-secondary">Insert Example</button>
  </div>
  <textarea id="briefBox" class="os-textarea" placeholder="Paste client email or project brief..."></textarea>
  <div class="os-grid" style="grid-template-columns:repeat(3,1fr);">
    <div><label class="os-label">Hourly Rate ($)</label><input id="rateIn" type="number" value="140" class="os-input os-mono" /></div>
    <div><label class="os-label">Risk Buffer (%)</label><input id="bufIn" type="number" value="20" class="os-input os-mono" /></div>
    <div><label class="os-label">Total Estimate</label><div id="quoteOut" class="os-mono" style="font-size:18px;font-weight:600;color:var(--os-emerald-text);padding-top:6px;">$0</div></div>
  </div>
  <div class="os-row" style="justify-content:space-between;">
    <span id="badge" class="os-badge os-mono">Ready</span>
    <div class="os-row">
      <button id="parseBtn" type="button" class="os-btn os-btn-primary">Analyze Scope</button>
      <button id="sowBtn" type="button" class="os-btn os-btn-master">Draft SOW Guardrail (Cloud)</button>
    </div>
  </div>
  <div id="notesOut" style="font-size:12.5px;color:var(--os-text-secondary);"></div>
</div>
<script>
(function(){
  let baseHours = 0;
  const briefBox = document.getElementById('briefBox'), rateIn = document.getElementById('rateIn'), bufIn = document.getElementById('bufIn'), quoteOut = document.getElementById('quoteOut'), badge = document.getElementById('badge'), notesOut = document.getElementById('notesOut');
  function recalc(){ quoteOut.textContent = '$' + Math.round(baseHours * (1 + Number(bufIn.value||0)/100) * Number(rateIn.value||0)).toLocaleString(); }
  [rateIn, bufIn].forEach(function(el){ el.addEventListener('input', recalc); });
  document.getElementById('exBtn').addEventListener('click', function(){ briefBox.value = 'Customer portal with SSO login, Stripe billing webhook sync, CSV export, and maybe mobile admin view by Friday.'; });
  document.getElementById('parseBtn').addEventListener('click', async function(){
    const r = await window.os.ai.nano('parse_deliverables', { text: briefBox.value });
    const d = (r && r.data) || {};
    baseHours = (Array.isArray(d.deliverables) ? d.deliverables : []).reduce(function(s, x){ return s + Number(x.hours||0); }, 0);
    recalc();
    badge.className = 'os-badge os-badge-local os-mono';
    badge.textContent = 'Risk: ' + (d.scopeCreepRisk || 'MEDIUM') + ' · ' + baseHours + 'h';
    notesOut.textContent = d.missingSpecs || '';
  });
  document.getElementById('sowBtn').addEventListener('click', async function(){
    const r = await window.os.ai.master('audit_sow', { text: briefBox.value, reason: 'Protective SOW clause' });
    notesOut.textContent = (r && r.data && r.data.sowClause) || '';
  });
})();
</script>`,
    },
  },
  {
    id: 'gad_store_receipt_tip',
    storeSlug: 'receipt-tip-studio',
    category: 'finance_freelance',
    storeDescription:
      'Scan dinner or team expense receipts locally with multimodal Gemini Nano and compute instant tip, tax, and per-person splits.',
    installsCount: 0,
    spec: {
      id: 'gad_store_receipt_tip',
      slug: 'receipt-tip-studio',
      title: 'Receipt & Tip Split Studio',
      subtitle: 'Private multimodal receipt parser with instant diner & gratuity math',
      iconName: 'Receipt',
      version: 1,
      windowSize: { width: 700, height: 520 },
      nanoTasks: [
        {
          id: 'extract_receipt',
          label: 'Extract Merchant, Subtotal & Tax',
          modality: 'image_and_text',
          instruction: 'Extract merchant, subtotal, and tax from the receipt text or photo.',
          fields: [
            { name: 'merchant', type: 'string', description: 'Merchant name', required: true },
            { name: 'subtotal', type: 'number', description: 'Subtotal before tax/tip', required: true },
            { name: 'tax', type: 'number', description: 'Tax amount', required: true },
          ],
        },
      ],
      masterTasks: [],
      declaredTools: [],
      architectSummary: {
        deterministicJs: 'Zero-latency diner split and gratuity calculation.',
        taughtToNano: '3-field multimodal receipt subtotal and tax extraction.',
        reservedForMaster: 'None; executes locally at $0.00.',
      },
      htmlCode: `<div class="os-card os-stack">
  <div class="os-row" style="justify-content:space-between;"><h2 class="os-title">Receipt & Tip Split Studio</h2><button id="exR" type="button" class="os-btn os-btn-secondary">Example</button></div>
  <textarea id="rcptTxt" class="os-textarea" placeholder="Paste receipt items and totals..."></textarea>
  <div class="os-grid" style="grid-template-columns:repeat(4,1fr);">
    <div><label class="os-label">Subtotal</label><input id="subV" type="number" value="0" class="os-input os-mono"/></div>
    <div><label class="os-label">Tax</label><input id="taxV" type="number" value="0" class="os-input os-mono"/></div>
    <div><label class="os-label">Tip %</label><input id="tipV" type="number" value="18" class="os-input os-mono"/></div>
    <div><label class="os-label">Diners</label><input id="dinV" type="number" value="2" min="1" class="os-input os-mono"/></div>
  </div>
  <div class="os-row" style="justify-content:space-between;">
    <span id="perOut" class="os-mono" style="font-size:16px;font-weight:600;color:var(--os-emerald-text);">$0.00 / person</span>
    <button id="scanBtn" type="button" class="os-btn os-btn-primary">Scan Receipt</button>
  </div>
</div>
<script>
(function(){
  const rcptTxt = document.getElementById('rcptTxt'), subV = document.getElementById('subV'), taxV = document.getElementById('taxV'), tipV = document.getElementById('tipV'), dinV = document.getElementById('dinV'), perOut = document.getElementById('perOut');
  function calc(){ const s=Number(subV.value||0), t=Number(taxV.value||0), tip=s*(Number(tipV.value||0)/100), d=Math.max(1,Number(dinV.value||1)); perOut.textContent='$'+((s+t+tip)/d).toFixed(2)+' / person'; }
  [subV, taxV, tipV, dinV].forEach(function(el){ el.addEventListener('input', calc); });
  document.getElementById('exR').addEventListener('click', function(){ rcptTxt.value = 'Bistro Lumen\\nSubtotal: 84.00\\nTax: 7.35'; });
  document.getElementById('scanBtn').addEventListener('click', async function(){
    const res = await window.os.ai.nano('extract_receipt', { text: rcptTxt.value });
    if (res && res.data) { subV.value = Number(res.data.subtotal||0); taxV.value = Number(res.data.tax||0); calc(); }
  });
})();
</script>`,
    },
  },
];
