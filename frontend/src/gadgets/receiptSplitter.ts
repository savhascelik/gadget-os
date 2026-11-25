import type { GadgetSpec } from '../ai/gadgetSpec';

export const receiptSplitterGadget: GadgetSpec = {
  id: 'gad_receipt_splitter',
  slug: 'receipt-splitter',
  title: 'Receipt & Split Calculator',
  subtitle: 'Multimodal JPEG/PNG receipt extraction on-device with deterministic tip & diner math',
  iconName: 'Receipt',
  version: 1,
  windowSize: {
    width: 720,
    height: 560,
  },
  nanoTasks: [
    {
      id: 'extract_receipt',
      label: 'Extract Receipt Totals & Line Items',
      modality: 'image_and_text',
      instruction:
        'Extract the merchant name, currency symbol, subtotal before tax/tip, tax amount, and itemized lineItems from the receipt photo or raw text. Return numeric prices.',
      fields: [
        {
          name: 'merchant',
          type: 'string',
          description: 'Restaurant or merchant name',
          required: true,
        },
        {
          name: 'currency',
          type: 'string',
          description: 'Currency symbol such as $ or EUR',
          required: true,
        },
        {
          name: 'subtotal',
          type: 'number',
          description: 'Subtotal before tax and tip',
          required: true,
        },
        {
          name: 'tax',
          type: 'number',
          description: 'Tax amount on receipt (0 if none)',
          required: true,
        },
        {
          name: 'lineItems',
          type: 'object_array',
          description: 'Extracted receipt items',
          required: true,
          itemFields: [
            { name: 'name', type: 'string', description: 'Line item description', required: true },
            { name: 'price', type: 'number', description: 'Line item total price', required: true },
          ],
        },
      ],
    },
  ],
  masterTasks: [],
  declaredTools: [
    {
      name: 'receipts.calculateSplit',
      description:
        'Deterministic restaurant bill calculator returning tip amount, grand total, and exact per-person split.',
      actionName: 'calculateSplit',
      inputSchema: {
        subtotal: { type: 'number', description: 'Subtotal before tax and tip', required: true },
        tax: { type: 'number', description: 'Tax amount', required: false },
        tipPercent: { type: 'number', description: 'Tip percentage (e.g. 18)', required: false },
        diners: { type: 'integer', description: 'Number of people splitting', required: true },
      },
      jsImplementation: `
        const sub = Number(args.subtotal || 0);
        const tax = Number(args.tax || 0);
        const tipPct = args.tipPercent !== undefined ? Number(args.tipPercent) : 18;
        const diners = Math.max(1, Math.floor(Number(args.diners || 1)));
        const tipAmount = Number(((sub * tipPct) / 100).toFixed(2));
        const grandTotal = Number((sub + tax + tipAmount).toFixed(2));
        const perPerson = Number((grandTotal / diners).toFixed(2));
        return { subtotal: sub, tax, tipPercent: tipPct, tipAmount, grandTotal, diners, perPerson };
      `,
    },
  ],
  inboxSchema: [
    { name: 'merchant', type: 'string', description: 'Merchant or restaurant name', required: false },
    { name: 'subtotal', type: 'number', description: 'Subtotal before tax and tip', required: true },
    { name: 'tax', type: 'number', description: 'Tax amount if present', required: false },
    { name: 'rawReceiptText', type: 'string', description: 'Optional raw OCR receipt text', required: false },
  ],
  outboxSchema: [
    { name: 'task', type: 'string', description: 'Expense settlement action item', required: true },
    { name: 'owner', type: 'string', description: 'Responsible team or diner', required: true },
    {
      name: 'priority',
      type: 'string',
      description: 'Task urgency level',
      required: true,
      enumValues: ['HIGH', 'MEDIUM', 'LOW'],
    },
  ],
  architectSummary: {
    deterministicJs:
      'Client FileReader image encoding, instant tip slider & diner split arithmetic, tabular line-item ledger, and cross-window OS Mesh action dispatch.',
    taughtToNano:
      'Single-turn multimodal (JPEG/PNG + text) extraction into a 5-field grammar-locked JSON schema (merchant, currency, subtotal, tax, lineItems).',
    reservedForMaster:
      'None required at runtime. 100% of receipt scans and split recalculations run locally at $0.00.',
  },
  htmlCode: `
<style>
  .rs-upload-box {
    border: 1px dashed var(--os-border-strong);
    border-radius: var(--os-radius-md);
    padding: 10px 12px;
    background: var(--os-input-bg);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .rs-preview {
    width: 44px;
    height: 44px;
    object-fit: cover;
    border-radius: 6px;
    border: 1px solid var(--os-border-strong);
  }
  .rs-stat-card {
    background: var(--os-input-bg);
    border: 1px solid var(--os-border);
    border-radius: var(--os-radius-sm);
    padding: 10px 12px;
  }
  .rs-stat-val {
    font-size: 18px;
    font-weight: 600;
    color: var(--os-text);
  }
  .rs-stat-val.accent {
    color: var(--os-emerald-text);
  }
  .rs-slider {
    width: 100%;
    accent-color: var(--os-emerald);
    cursor: pointer;
  }
  .rs-banner {
    padding: 8px 10px;
    border-radius: var(--os-radius-sm);
    font-size: 12px;
    border: 1px solid var(--os-border);
    background: var(--os-surface-elevated);
  }
  .rs-banner.error {
    border-color: var(--os-danger-border);
    background: var(--os-danger-soft);
    color: var(--os-danger-text);
  }
  .rs-banner.ok {
    border-color: var(--os-emerald-border);
    background: var(--os-emerald-soft);
    color: var(--os-emerald-text);
  }
</style>

<div class="os-stack">
  <div class="os-card os-stack">
    <div class="os-row" style="justify-content: space-between;">
      <div>
        <h2 class="os-title">Receipt Input (Photo or Text)</h2>
        <p class="os-subtitle">Upload a real JPEG/PNG receipt or paste raw text for local Gemini Nano extraction.</p>
      </div>
      <button id="btnSample" type="button" class="os-btn os-btn-secondary">Insert Example Input</button>
    </div>

    <div class="rs-upload-box">
      <div class="os-row">
        <img id="imgPreview" class="rs-preview" style="display: none;" alt="Uploaded receipt preview" />
        <div>
          <div style="font-size: 12.5px; font-weight: 500;" id="fileLabel">Upload JPEG or PNG Receipt Photo</div>
          <div style="font-size: 11.5px; color: var(--os-text-muted);">Processed via inlineData without third-party servers</div>
        </div>
      </div>
      <div class="os-row">
        <label class="os-btn" style="cursor: pointer;">
          <span>Choose Image</span>
          <input id="fileInput" type="file" accept="image/jpeg,image/png" style="display: none;" />
        </label>
        <button id="btnClearImg" type="button" class="os-btn os-btn-secondary" style="display: none;">Clear</button>
      </div>
    </div>

    <div>
      <label class="os-label" for="receiptText">Raw Receipt Text or Notes</label>
      <textarea id="receiptText" class="os-textarea" placeholder="Paste itemized receipt lines, subtotal, and tax here..."></textarea>
    </div>

    <div class="os-row" style="justify-content: space-between;">
      <span id="statusBadge" class="os-badge os-mono">Awaiting input</span>
      <button id="btnExtract" type="button" class="os-btn os-btn-primary">Extract Receipt with Nano ($0.00)</button>
    </div>

    <div id="feedbackBanner" class="rs-banner" style="display: none;"></div>
  </div>

  <div class="os-card os-stack">
    <div class="os-row" style="justify-content: space-between;">
      <div>
        <h3 class="os-title" id="merchantHeading">Deterministic Split & Tip Calculator</h3>
        <p class="os-subtitle">Instant client-side math — zero AI tokens spent while adjusting sliders</p>
      </div>
      <button id="btnSendBoard" type="button" class="os-btn">Send Action to Board</button>
    </div>

    <div class="os-grid" style="grid-template-columns: repeat(4, minmax(110px, 1fr));">
      <div>
        <label class="os-label" for="subInput">Subtotal</label>
        <input id="subInput" type="number" step="0.01" min="0" value="0" class="os-input os-mono" />
      </div>
      <div>
        <label class="os-label" for="taxInput">Tax</label>
        <input id="taxInput" type="number" step="0.01" min="0" value="0" class="os-input os-mono" />
      </div>
      <div>
        <label class="os-label" for="dinersInput">Diners</label>
        <input id="dinersInput" type="number" step="1" min="1" max="32" value="3" class="os-input os-mono" />
      </div>
      <div>
        <label class="os-label" for="tipSlider">Tip (<span id="tipPctLabel" class="os-mono">18%</span>)</label>
        <input id="tipSlider" type="range" min="0" max="30" step="1" value="18" class="rs-slider" style="margin-top: 8px;" />
      </div>
    </div>

    <div class="os-grid" style="grid-template-columns: repeat(3, minmax(130px, 1fr));">
      <div class="rs-stat-card">
        <span class="os-label">Tip Amount</span>
        <div id="tipAmountVal" class="rs-stat-val os-mono">$0.00</div>
      </div>
      <div class="rs-stat-card">
        <span class="os-label">Grand Total</span>
        <div id="grandTotalVal" class="rs-stat-val os-mono">$0.00</div>
      </div>
      <div class="rs-stat-card">
        <span class="os-label">Each Person Pays</span>
        <div id="perPersonVal" class="rs-stat-val accent os-mono">$0.00</div>
      </div>
    </div>

    <div id="itemsWrap" style="display: none;">
      <span class="os-label">Extracted Line Items</span>
      <table class="os-table">
        <thead>
          <tr>
            <th>Item</th>
            <th style="text-align: right;">Price</th>
          </tr>
        </thead>
        <tbody id="itemsBody"></tbody>
      </table>
    </div>
  </div>
</div>

<script>
(function() {
  let uploadedBase64 = '';
  let uploadedMime = '';
  let currency = '$';
  let merchant = 'Team Meal';
  let lineItems = [];

  const fileInput = document.getElementById('fileInput');
  const imgPreview = document.getElementById('imgPreview');
  const fileLabel = document.getElementById('fileLabel');
  const btnClearImg = document.getElementById('btnClearImg');
  const receiptText = document.getElementById('receiptText');
  const btnSample = document.getElementById('btnSample');
  const btnExtract = document.getElementById('btnExtract');
  const statusBadge = document.getElementById('statusBadge');
  const feedbackBanner = document.getElementById('feedbackBanner');
  const merchantHeading = document.getElementById('merchantHeading');
  const subInput = document.getElementById('subInput');
  const taxInput = document.getElementById('taxInput');
  const dinersInput = document.getElementById('dinersInput');
  const tipSlider = document.getElementById('tipSlider');
  const tipPctLabel = document.getElementById('tipPctLabel');
  const tipAmountVal = document.getElementById('tipAmountVal');
  const grandTotalVal = document.getElementById('grandTotalVal');
  const perPersonVal = document.getElementById('perPersonVal');
  const itemsWrap = document.getElementById('itemsWrap');
  const itemsBody = document.getElementById('itemsBody');
  const btnSendBoard = document.getElementById('btnSendBoard');

  function showBanner(text, kind) {
    feedbackBanner.textContent = text;
    feedbackBanner.className = 'rs-banner ' + (kind || '');
    feedbackBanner.style.display = text ? 'block' : 'none';
  }

  function fmtMoney(val) {
    const n = Number.isFinite(val) ? val : 0;
    return currency + n.toFixed(2);
  }

  function computeSplit(sub, tax, tipPct, diners) {
    const safeSub = Math.max(0, Number(sub) || 0);
    const safeTax = Math.max(0, Number(tax) || 0);
    const safeTipPct = Math.max(0, Number(tipPct) || 0);
    const safeDiners = Math.max(1, Math.floor(Number(diners) || 1));
    const tipAmount = (safeSub * safeTipPct) / 100;
    const grandTotal = safeSub + safeTax + tipAmount;
    const perPerson = grandTotal / safeDiners;
    return {
      subtotal: Number(safeSub.toFixed(2)),
      tax: Number(safeTax.toFixed(2)),
      tipPercent: safeTipPct,
      tipAmount: Number(tipAmount.toFixed(2)),
      grandTotal: Number(grandTotal.toFixed(2)),
      diners: safeDiners,
      perPerson: Number(perPerson.toFixed(2))
    };
  }

  function recalculateUI() {
    const res = computeSplit(subInput.value, taxInput.value, tipSlider.value, dinersInput.value);
    tipPctLabel.textContent = res.tipPercent + '%';
    tipAmountVal.textContent = fmtMoney(res.tipAmount);
    grandTotalVal.textContent = fmtMoney(res.grandTotal);
    perPersonVal.textContent = fmtMoney(res.perPerson);
    return res;
  }

  function renderLineItems() {
    itemsBody.innerHTML = '';
    if (!Array.isArray(lineItems) || lineItems.length === 0) {
      itemsWrap.style.display = 'none';
      return;
    }
    itemsWrap.style.display = 'block';
    lineItems.forEach(function(entry) {
      const tr = document.createElement('tr');
      const tdName = document.createElement('td');
      tdName.textContent = String(entry.name || 'Item');
      const tdPrice = document.createElement('td');
      tdPrice.style.textAlign = 'right';
      tdPrice.className = 'os-mono';
      tdPrice.textContent = fmtMoney(Number(entry.price || 0));
      tr.appendChild(tdName);
      tr.appendChild(tdPrice);
      itemsBody.appendChild(tr);
    });
  }

  fileInput.addEventListener('change', function(ev) {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
      showBanner('Please select a JPEG or PNG receipt image.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = function() {
      uploadedBase64 = String(reader.result || '');
      uploadedMime = file.type;
      imgPreview.src = uploadedBase64;
      imgPreview.style.display = 'block';
      btnClearImg.style.display = 'inline-flex';
      fileLabel.textContent = file.name + ' (' + Math.round(file.size / 1024) + ' KB)';
      showBanner('', '');
    };
    reader.readAsDataURL(file);
  });

  btnClearImg.addEventListener('click', function() {
    uploadedBase64 = '';
    uploadedMime = '';
    fileInput.value = '';
    imgPreview.style.display = 'none';
    btnClearImg.style.display = 'none';
    fileLabel.textContent = 'Upload JPEG or PNG Receipt Photo';
  });

  btnSample.addEventListener('click', function() {
    receiptText.value = [
      'OSTERIA VENTO - SAN FRANCISCO',
      '1x Wood-Fired Margherita   $22.00',
      '2x Branzino Al Forno       $68.00',
      '1x Truffle Polenta Fries   $14.50',
      '3x Espresso Macchiato      $13.50',
      'Subtotal: $118.00',
      'CA Sales Tax (8.625%): $10.18'
    ].join('\\n');
    showBanner('Example receipt text inserted. Click "Extract Receipt with Nano" to run real inference.', '');
  });

  [subInput, taxInput, dinersInput, tipSlider].forEach(function(el) {
    el.addEventListener('input', recalculateUI);
  });

  btnExtract.addEventListener('click', async function() {
    const textVal = receiptText.value.trim();
    if (!textVal && !uploadedBase64) {
      showBanner('Upload a JPEG/PNG receipt photo or paste receipt text first.', 'error');
      return;
    }
    btnExtract.disabled = true;
    statusBadge.className = 'os-badge os-badge-local os-mono';
    statusBadge.textContent = 'Running Nano...';
    showBanner('', '');

    try {
      const payload = {};
      if (textVal) payload.text = textVal;
      if (uploadedBase64) {
        payload.imageBase64 = uploadedBase64;
        payload.mimeType = uploadedMime;
      }
      const res = await window.os.ai.nano('extract_receipt', payload);
      const d = res.data || {};
      merchant = d.merchant || 'Receipt';
      currency = d.currency || '$';
      subInput.value = Number(d.subtotal || 0).toFixed(2);
      taxInput.value = Number(d.tax || 0).toFixed(2);
      lineItems = Array.isArray(d.lineItems) ? d.lineItems : [];

      merchantHeading.textContent = merchant + ' — Split Calculator';
      renderLineItems();
      recalculateUI();

      const sourceLabel = res.source === 'on_device' ? 'On-Device Nano ($0.00)' : 'Hybrid Cloud Safety Net';
      statusBadge.className = res.source === 'on_device' ? 'os-badge os-badge-local os-mono' : 'os-badge os-badge-master os-mono';
      statusBadge.textContent = sourceLabel + ' · ' + res.latencyMs + 'ms';
    } catch (err) {
      statusBadge.className = 'os-badge os-badge-danger os-mono';
      statusBadge.textContent = 'Inference unavailable';
      showBanner(err && err.message ? err.message : String(err), 'error');
    } finally {
      btnExtract.disabled = false;
    }
  });

  btnSendBoard.addEventListener('click', async function() {
    const calc = recalculateUI();
    if (calc.grandTotal <= 0) {
      showBanner('Enter or extract a receipt amount greater than 0 before sending to the Action Board.', 'error');
      return;
    }
    const item = {
      id: 'act_' + Date.now(),
      task: 'Settle ' + merchant + ' bill (' + fmtMoney(calc.perPerson) + '/person across ' + calc.diners + ' diners, total ' + fmtMoney(calc.grandTotal) + ')',
      owner: 'Team Expense',
      priority: 'MEDIUM',
      status: 'todo',
      sourceGadget: 'Receipt & Split Calculator'
    };
    await window.os.outbox.send(item, { topic: 'action.item_created' });
    showBanner('Dispatched "' + item.task + '" to Outbox -> Action Board.', 'ok');
  });

  window.os.inbox.onReceive(function(data, meta) {
    if (!data) return;
    if (data.merchant) {
      merchant = String(data.merchant);
      merchantHeading.textContent = merchant + ' — Split Calculator';
    }
    if (data.rawReceiptText) receiptText.value = String(data.rawReceiptText);
    if (data.subtotal !== undefined) subInput.value = Number(data.subtotal || 0).toFixed(2);
    if (data.tax !== undefined) taxInput.value = Number(data.tax || 0).toFixed(2);
    recalculateUI();
    showBanner('Synced receipt figures from ' + ((meta && meta.sourceTitle) || 'Inbox') + '.', 'ok');
  });

  window.os.tools.onAction('calculateSplit', async function(args) {
    if (args.subtotal !== undefined) subInput.value = String(args.subtotal);
    if (args.tax !== undefined) taxInput.value = String(args.tax);
    if (args.tipPercent !== undefined) tipSlider.value = String(args.tipPercent);
    if (args.diners !== undefined) dinersInput.value = String(args.diners);
    return recalculateUI();
  });

  recalculateUI();
})();
</script>
`.trim(),
};
