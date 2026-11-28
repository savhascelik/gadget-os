import type { SeededStoreListingSpec } from './seedStoreSpecsA.js';

export const STORE_SPECS_C: SeededStoreListingSpec[] = [
  {
    id: 'gad_store_canvas_ocr',
    storeSlug: 'canvas-region-ocr-snipper',
    category: 'vision_ocr',
    storeDescription:
      'Interactive HTML5 Canvas drag-rectangle crop selector with live pixel dimensions and cropped region preview, running multimodal Gemini Nano OCR ($0.00) and broadcasting ocr.extracted over os.bus.',
    installsCount: 0,
    spec: {
      id: 'gad_store_canvas_ocr',
      slug: 'canvas-region-ocr-snipper',
      title: 'Canvas Region Crop OCR',
      subtitle: 'Interactive HTML5 canvas drag-crop selector + local Gemini Nano JPEG region OCR',
      iconName: 'FileText',
      version: 1,
      windowSize: { width: 760, height: 580 },
      nanoTasks: [
        {
          id: 'crop_ocr',
          label: 'Extract Text & Key Values from Cropped JPEG Region',
          modality: 'image_and_text',
          instruction:
            'Transcribe text inside the cropped image region and extract regionLabel, transcribedText, and detectedAmount.',
          fields: [
            { name: 'regionLabel', type: 'string', description: 'Detected section header', required: true },
            { name: 'transcribedText', type: 'string', description: 'Clean OCR text from crop', required: true },
            { name: 'detectedAmount', type: 'number', description: 'Numeric total if present, else 0', required: true },
          ],
        },
      ],
      masterTasks: [],
      declaredTools: [],
      outboxSchema: [
        { name: 'label', type: 'string', description: 'Detected region header', required: true },
        { name: 'text', type: 'string', description: 'Transcribed region OCR text', required: true },
        { name: 'total', type: 'number', description: 'Numeric total if present', required: true },
      ],
      architectSummary: {
        deterministicJs:
          'HTML5 2D canvas pointer drag-crop math, live pixel dimensions, offscreen JPEG encoder, and os.bus broadcast.',
        taughtToNano: 'Focused multimodal JPEG OCR on just the user-cropped bounding box ($0.00).',
        reservedForMaster: 'None; 100% local multimodal execution with zero image exfiltration.',
      },
      htmlCode: `<div class="os-card os-stack">
  <div class="os-row" style="justify-content:space-between;">
    <div>
      <h2 class="os-title">Canvas Region Crop OCR</h2>
      <p class="os-subtitle">Drag a bounding box on the canvas to run focused Local Nano OCR ($0.00) and emit ocr.extracted.</p>
    </div>
    <button id="demoDocBtn" type="button" class="os-btn os-btn-secondary">Render Sample Invoice</button>
  </div>
  <div class="os-row">
    <input id="fileIn" type="file" accept="image/png,image/jpeg" class="os-input" />
    <span id="cropDims" class="os-badge os-mono">Crop: 40, 32 · 300 x 110 px</span>
  </div>
  <div class="os-grid" style="grid-template-columns:2fr 1fr;align-items:start;">
    <canvas id="srcCanvas" width="440" height="220" style="width:100%;border-radius:8px;border:1px solid var(--os-border);cursor:crosshair;background:#0D0F14;"></canvas>
    <div class="os-stack">
      <span class="os-label">Cropped JPEG Region</span>
      <canvas id="cropCanvas" width="200" height="110" style="width:100%;border-radius:8px;border:1px solid var(--os-border);background:#0D0F14;"></canvas>
      <button id="ocrBtn" type="button" class="os-btn os-btn-primary">OCR Crop</button>
    </div>
  </div>
  <div class="os-row" style="justify-content:space-between;">
    <span id="ocrStatus" class="os-badge os-mono">Ready</span>
    <div id="ocrTextOut" class="os-mono" style="font-size:12px;color:var(--os-emerald-text);"></div>
  </div>
</div>
<script>
(function(){
  const src = document.getElementById('srcCanvas'), sctx = src.getContext('2d');
  const crop = document.getElementById('cropCanvas'), cctx = crop.getContext('2d');
  const dims = document.getElementById('cropDims'), statusEl = document.getElementById('ocrStatus'), outEl = document.getElementById('ocrTextOut');
  let baseImg = null, rect = { x: 40, y: 32, w: 300, h: 110 }, dragging = false, sx = 0, sy = 0;

  function drawSampleSheet() {
    baseImg = null;
    redraw();
  }
  function paintBase() {
    sctx.fillStyle = '#0F131B'; sctx.fillRect(0, 0, src.width, src.height);
    if (baseImg) { sctx.drawImage(baseImg, 0, 0, src.width, src.height); return; }
    sctx.fillStyle = '#E2E8F0'; sctx.font = '600 14px monospace';
    sctx.fillText('PURCHASE ORDER #PO-9042', 24, 34);
    sctx.fillStyle = '#94A3B8'; sctx.font = '12px monospace';
    sctx.fillText('Edge GPU Workstation Cluster   $1,280.00', 24, 70);
    sctx.fillText('Offline Sync License (Annual)    $340.00', 24, 96);
    sctx.fillStyle = '#10B981'; sctx.font = '600 13px monospace';
    sctx.fillText('TOTAL AUTHORIZED:              $1,620.00', 24, 132);
  }
  function redraw() {
    paintBase();
    cctx.clearRect(0, 0, crop.width, crop.height);
    cctx.drawImage(src, rect.x, rect.y, Math.max(8, rect.w), Math.max(8, rect.h), 0, 0, crop.width, crop.height);
    sctx.strokeStyle = '#10B981'; sctx.lineWidth = 2;
    sctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
    dims.textContent = 'Crop: ' + Math.round(rect.x) + ', ' + Math.round(rect.y) + ' · ' + Math.round(rect.w) + ' x ' + Math.round(rect.h) + ' px';
  }
  src.addEventListener('pointerdown', function(e){
    const b = src.getBoundingClientRect();
    sx = (e.clientX - b.left) * (src.width / b.width);
    sy = (e.clientY - b.top) * (src.height / b.height);
    dragging = true;
  });
  window.addEventListener('pointermove', function(e){
    if (!dragging) return;
    const b = src.getBoundingClientRect();
    const cx = Math.max(0, Math.min(src.width, (e.clientX - b.left) * (src.width / b.width)));
    const cy = Math.max(0, Math.min(src.height, (e.clientY - b.top) * (src.height / b.height)));
    rect = { x: Math.min(sx, cx), y: Math.min(sy, cy), w: Math.max(16, Math.abs(cx - sx)), h: Math.max(16, Math.abs(cy - sy)) };
    redraw();
  });
  window.addEventListener('pointerup', function(){ dragging = false; });
  document.getElementById('demoDocBtn').addEventListener('click', drawSampleSheet);
  document.getElementById('fileIn').addEventListener('change', function(e){
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const img = new Image();
    img.onload = function(){ baseImg = img; redraw(); };
    img.src = URL.createObjectURL(f);
  });
  document.getElementById('ocrBtn').addEventListener('click', async function(){
    const jpegUrl = crop.toDataURL('image/jpeg', 0.9);
    const res = await window.os.ai.nano('crop_ocr', { text: 'Crop ' + dims.textContent, imageBase64: jpegUrl, mimeType: 'image/jpeg' });
    const d = (res && res.data) || {};
    outEl.textContent = (d.regionLabel ? '[' + d.regionLabel + '] ' : '') + (d.transcribedText || '') + (d.detectedAmount ? ' ($' + d.detectedAmount + ')' : '');
    statusEl.className = res.source === 'on_device' ? 'os-badge os-badge-local os-mono' : 'os-badge os-badge-amber os-mono';
    statusEl.textContent = (res.modelUsed || (res.source === 'on_device' ? 'gemini-nano' : 'cloud-fallback')) + ' · ' + res.latencyMs + 'ms';
    window.os.outbox.send({ label: d.regionLabel || 'crop', text: d.transcribedText || '', total: Number(d.detectedAmount || 0) }, { topic: 'ocr.extracted' });
  });
  redraw();
})();
</script>`,
    },
  },
  {
    id: 'gad_store_change_order',
    storeSlug: 'change-order-reply-desk',
    category: 'finance_freelance',
    storeDescription:
      'Subscribes live to os.bus quote.ready events, computes itemized change-order totals with tax and discount in JS, drafts polite client replies locally ($0.00), and escalates >$500 contracts to Cloud Master for formal legal amendment clauses.',
    installsCount: 0,
    spec: {
      id: 'gad_store_change_order',
      slug: 'change-order-reply-desk',
      title: 'Live Change-Order & Reply Desk',
      subtitle: 'os.bus quote.ready listener + JS pricing math + Local Nano reply + >$500 Master legal amendment',
      iconName: 'Scale',
      version: 1,
      windowSize: { width: 760, height: 570 },
      nanoTasks: [
        {
          id: 'draft_client_reply',
          label: 'Draft Polite Change-Order Client Reply',
          modality: 'text',
          instruction: 'Draft a clear, polite client reply confirming the change-order scope, net total, and schedule impact.',
          fields: [
            { name: 'subjectLine', type: 'string', description: 'Email subject line', required: true },
            { name: 'clientReply', type: 'string', description: 'Polite client-ready reply message', required: true },
          ],
        },
      ],
      masterTasks: [
        {
          id: 'draft_legal_amendment',
          label: 'Draft Formal Contract Amendment Clause (>$500)',
          instruction: 'Write a formal bilateral Statement of Work amendment clause covering payment milestones and IP terms.',
          fields: [
            { name: 'amendmentClause', type: 'string', description: 'Formal legal SOW amendment text', required: true },
          ],
        },
      ],
      declaredTools: [],
      inboxSchema: [
        { name: 'title', type: 'string', description: 'Quoted deliverable or scope item title', required: true },
        { name: 'amount', type: 'number', description: 'Quoted change-order amount in USD', required: true },
      ],
      architectSummary: {
        deterministicJs: 'Live os.bus quote.ready listener, itemized subtotal, discount %, and tax % arithmetic.',
        taughtToNano: 'Instant $0.00 polite client reply email synthesis on local 3B Gemini Nano.',
        reservedForMaster: 'Formal legal SOW contract amendment drafting when net contract value exceeds $500.',
      },
      htmlCode: `<div class="os-card os-stack">
  <div class="os-row" style="justify-content:space-between;">
    <div>
      <h2 class="os-title">Live Change-Order &amp; Reply Desk</h2>
      <p class="os-subtitle">Listening on os.bus ("quote.ready") · Local Nano client reply + &gt;$500 Cloud Master legal clause.</p>
    </div>
    <button id="sampleCoBtn" type="button" class="os-btn os-btn-secondary">Load Sample Scope</button>
  </div>
  <textarea id="itemsBox" class="os-textarea os-mono" placeholder="One item per line: Deliverable | Price">SSO SAML Integration | 480
Audit Webhook Export | 260</textarea>
  <div class="os-grid" style="grid-template-columns:repeat(3,1fr);">
    <div><label class="os-label">Discount (%)</label><input id="discIn" type="number" value="5" class="os-input os-mono" /></div>
    <div><label class="os-label">Tax (%)</label><input id="taxIn" type="number" value="8" class="os-input os-mono" /></div>
    <div><label class="os-label">Net Change-Order</label><div id="netOut" class="os-mono" style="font-size:17px;font-weight:600;color:var(--os-emerald-text);padding-top:6px;">$0.00</div></div>
  </div>
  <div class="os-row" style="justify-content:space-between;">
    <span id="busBadge" class="os-badge os-mono">Bus: Listening (quote.ready)</span>
    <div class="os-row">
      <button id="replyBtn" type="button" class="os-btn os-btn-primary">Draft Reply</button>
      <button id="amendBtn" type="button" class="os-btn os-btn-master">Escalation: Legal Clause (&gt;$500)</button>
    </div>
  </div>
  <div id="deskOut" style="font-size:12.5px;white-space:pre-wrap;color:var(--os-text-secondary);"></div>
</div>
<script>
(function(){
  const itemsBox = document.getElementById('itemsBox'), discIn = document.getElementById('discIn'), taxIn = document.getElementById('taxIn'), netOut = document.getElementById('netOut'), busBadge = document.getElementById('busBadge'), amendBtn = document.getElementById('amendBtn'), deskOut = document.getElementById('deskOut');
  let currentNet = 0;
  function recalc(){
    const sub = itemsBox.value.split('\\n').reduce(function(sum, line){
      const parts = line.split('|'); const v = Number((parts[1] || '0').replace(/[^0-9.-]/g, ''));
      return sum + (Number.isFinite(v) ? v : 0);
    }, 0);
    const afterDisc = sub * (1 - Math.min(100, Math.max(0, Number(discIn.value || 0))) / 100);
    currentNet = afterDisc * (1 + Math.max(0, Number(taxIn.value || 0)) / 100);
    netOut.textContent = '$' + currentNet.toFixed(2);
    amendBtn.disabled = currentNet <= 500;
  }
  [itemsBox, discIn, taxIn].forEach(function(el){ el.addEventListener('input', recalc); });
  document.getElementById('sampleCoBtn').addEventListener('click', function(){
    itemsBox.value = 'Multi-Region Failover Setup | 620\\nSOC2 Evidence Export | 310'; recalc();
  });
  function applyIncomingQuote(payload, meta){
    if (payload && payload.amount !== undefined) {
      itemsBox.value = (payload.title || 'Inbox Quote Item') + ' | ' + Number(payload.amount);
      busBadge.className = 'os-badge os-badge-local os-mono';
      busBadge.textContent = 'Synced from ' + ((meta && meta.sourceSlug) || 'Inbox');
      recalc();
    }
  }
  window.os.inbox.onReceive(applyIncomingQuote);
  window.os.bus.on('quote.ready', applyIncomingQuote);
  document.getElementById('replyBtn').addEventListener('click', async function(){
    const res = await window.os.ai.nano('draft_client_reply', { text: itemsBox.value + '\\nNet Total: $' + currentNet.toFixed(2) });
    const d = (res && res.data) || {};
    deskOut.textContent = (d.subjectLine ? 'Subject: ' + d.subjectLine + '\\n\\n' : '') + (d.clientReply || '');
  });
  amendBtn.addEventListener('click', async function(){
    const res = await window.os.ai.master('draft_legal_amendment', { text: itemsBox.value + '\\nContract Delta: $' + currentNet.toFixed(2), reason: 'Contract change order exceeds $500 threshold' });
    deskOut.textContent = (res && res.data && res.data.amendmentClause) || '';
  });
  recalc();
})();
</script>`,
    },
  },
];
