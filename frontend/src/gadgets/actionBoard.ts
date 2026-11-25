import type { GadgetSpec } from '../ai/gadgetSpec';

export const actionBoardGadget: GadgetSpec = {
  id: 'gad_action_board',
  slug: 'action-board',
  title: 'Notes to Action Board',
  subtitle: 'Extracts structured tasks locally into a persistent Kanban synced live across windows & tabs',
  iconName: 'Kanban',
  version: 1,
  windowSize: {
    width: 760,
    height: 560,
  },
  nanoTasks: [
    {
      id: 'extract_tasks',
      label: 'Extract Structured Tasks',
      modality: 'text',
      instruction:
        'Extract concrete action items from the raw meeting or project notes. Return a one-sentence meetingSummary and an items array where each item has task, owner (or Unassigned), and priority (HIGH, MEDIUM, or LOW).',
      fields: [
        {
          name: 'meetingSummary',
          type: 'string',
          description: 'Concise one-sentence summary of the notes',
          required: true,
        },
        {
          name: 'items',
          type: 'object_array',
          description: 'Structured action items extracted from the notes',
          required: true,
          itemFields: [
            { name: 'task', type: 'string', description: 'Clear action item title', required: true },
            { name: 'owner', type: 'string', description: 'Assigned person or team', required: true },
            {
              name: 'priority',
              type: 'string',
              description: 'HIGH, MEDIUM, or LOW',
              required: true,
            },
          ],
        },
      ],
    },
  ],
  masterTasks: [],
  declaredTools: [
    {
      name: 'board.addActionItem',
      description:
        'Add a new action item to the Notes to Action Board Kanban and broadcast it live across all open tabs.',
      actionName: 'addActionItem',
      inputSchema: {
        task: { type: 'string', description: 'Action item description', required: true },
        owner: { type: 'string', description: 'Assigned owner name', required: false },
        priority: {
          type: 'string',
          description: 'Priority level: HIGH, MEDIUM, or LOW',
          required: false,
        },
      },
      jsImplementation: `
        const existing = Array.isArray(storage.get('boardItems')) ? storage.get('boardItems') : [];
        const newItem = {
          id: 'act_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          task: String(args.task || 'Untitled task'),
          owner: String(args.owner || 'Unassigned'),
          priority: String(args.priority || 'MEDIUM').toUpperCase(),
          status: 'todo',
          sourceGadget: 'OS Code Mode'
        };
        const updated = [newItem, ...existing];
        storage.set('boardItems', updated);
        bus.emit('action.item_created', newItem);
        return { added: true, item: newItem, totalItems: updated.length };
      `,
    },
    {
      name: 'board.listItems',
      description: 'List all current Todo, In Progress, and Done items stored on the Action Board.',
      actionName: 'listItems',
      inputSchema: {
        status: {
          type: 'string',
          description: 'Optional status filter: todo, in_progress, or done',
          required: false,
        },
      },
      jsImplementation: `
        const items = Array.isArray(storage.get('boardItems')) ? storage.get('boardItems') : [];
        const filter = args.status ? String(args.status).toLowerCase() : '';
        const filtered = filter ? items.filter((i) => i.status === filter) : items;
        return { count: filtered.length, items: filtered };
      `,
    },
  ],
  inboxSchema: [
    { name: 'task', type: 'string', description: 'Actionable task title to add to the Kanban board', required: true },
    { name: 'owner', type: 'string', description: 'Assigned person or team', required: false },
    {
      name: 'priority',
      type: 'string',
      description: 'Task priority level',
      required: false,
      enumValues: ['HIGH', 'MEDIUM', 'LOW'],
    },
  ],
  outboxSchema: [
    { name: 'task', type: 'string', description: 'Action item summary', required: true },
    { name: 'status', type: 'string', description: 'Kanban status column', required: true },
  ],
  architectSummary: {
    deterministicJs:
      'Persistent 3-column Kanban state (window.os.storage), cross-tab BroadcastChannel listener (action.item_created), and OS tool endpoints.',
    taughtToNano:
      'Compact 2-field structured extraction (meetingSummary + items[{ task, owner, priority }]) running locally at $0.00.',
    reservedForMaster:
      'Global Code Mode can orchestrate board.addActionItem and board.listItems with other Gadgets on demand.',
  },
  htmlCode: `
<style>
  .ab-cols {
    display: grid;
    grid-template-columns: repeat(3, minmax(180px, 1fr));
    gap: 10px;
  }
  .ab-col {
    background: var(--os-input-bg);
    border: 1px solid var(--os-border);
    border-radius: var(--os-radius-md);
    padding: 10px;
    min-height: 210px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .ab-item {
    background: var(--os-surface);
    border: 1px solid var(--os-border);
    border-radius: var(--os-radius-sm);
    padding: 9px 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .ab-item-title {
    font-size: 12.5px;
    font-weight: 500;
    color: var(--os-text);
    line-height: 1.4;
  }
  .ab-mini-btn {
    padding: 2px 6px;
    font-size: 11px;
    border-radius: 4px;
    border: 1px solid var(--os-border);
    background: var(--os-surface-elevated);
    color: var(--os-text-secondary);
    cursor: pointer;
  }
  .ab-mini-btn:hover {
    color: var(--os-text);
    border-color: var(--os-border-strong);
  }
  .ab-banner {
    padding: 7px 10px;
    border-radius: var(--os-radius-sm);
    font-size: 12px;
    border: 1px solid var(--os-emerald-border);
    background: var(--os-emerald-soft);
    color: var(--os-emerald-text);
  }
  .ab-banner.error {
    border-color: var(--os-danger-border);
    background: var(--os-danger-soft);
    color: var(--os-danger-text);
  }
</style>

<div class="os-stack">
  <div class="os-card os-stack">
    <div class="os-row" style="justify-content: space-between;">
      <div>
        <h2 class="os-title">Meeting & Project Notes Extractor</h2>
        <p class="os-subtitle">Listening live on OS Mesh topic <code class="os-mono">action.item_created</code> across windows and tabs.</p>
      </div>
      <button id="btnSample" type="button" class="os-btn os-btn-secondary">Insert Example Input</button>
    </div>

    <textarea id="notesInput" class="os-textarea" style="min-height: 74px;" placeholder="Paste raw standup notes, transcript snippets, or action bullets..."></textarea>

    <div class="os-row" style="justify-content: space-between;">
      <div class="os-row">
        <span id="boardStatus" class="os-badge os-badge-local os-mono">Mesh Synced</span>
        <span id="summaryLine" style="font-size: 12px; color: var(--os-text-secondary);"></span>
      </div>
      <div class="os-row">
        <button id="btnClearDone" type="button" class="os-btn os-btn-secondary">Clear Done</button>
        <button id="btnExtract" type="button" class="os-btn os-btn-primary">Extract Tasks with Nano ($0.00)</button>
      </div>
    </div>

    <div id="meshBanner" class="ab-banner" style="display: none;"></div>
  </div>

  <div class="os-row" style="gap: 6px;">
    <input id="quickTaskInput" type="text" class="os-input" placeholder="Quick manual task title..." style="flex: 1;" />
    <input id="quickOwnerInput" type="text" class="os-input" placeholder="Owner" style="width: 120px;" />
    <button id="btnQuickAdd" type="button" class="os-btn">Add Task</button>
  </div>

  <div class="ab-cols">
    <div class="ab-col">
      <div class="os-row" style="justify-content: space-between;">
        <span class="os-label" style="margin: 0;">Todo</span>
        <span id="countTodo" class="os-badge os-mono">0</span>
      </div>
      <div id="colTodo" class="os-stack" style="gap: 8px;"></div>
    </div>

    <div class="ab-col">
      <div class="os-row" style="justify-content: space-between;">
        <span class="os-label" style="margin: 0; color: var(--os-ice-text);">In Progress</span>
        <span id="countProg" class="os-badge os-mono">0</span>
      </div>
      <div id="colProg" class="os-stack" style="gap: 8px;"></div>
    </div>

    <div class="ab-col">
      <div class="os-row" style="justify-content: space-between;">
        <span class="os-label" style="margin: 0; color: var(--os-emerald-text);">Done</span>
        <span id="countDone" class="os-badge os-mono">0</span>
      </div>
      <div id="colDone" class="os-stack" style="gap: 8px;"></div>
    </div>
  </div>
</div>

<script>
(function() {
  let items = [];

  const notesInput = document.getElementById('notesInput');
  const btnSample = document.getElementById('btnSample');
  const btnExtract = document.getElementById('btnExtract');
  const btnClearDone = document.getElementById('btnClearDone');
  const boardStatus = document.getElementById('boardStatus');
  const summaryLine = document.getElementById('summaryLine');
  const meshBanner = document.getElementById('meshBanner');
  const quickTaskInput = document.getElementById('quickTaskInput');
  const quickOwnerInput = document.getElementById('quickOwnerInput');
  const btnQuickAdd = document.getElementById('btnQuickAdd');
  const colTodo = document.getElementById('colTodo');
  const colProg = document.getElementById('colProg');
  const colDone = document.getElementById('colDone');
  const countTodo = document.getElementById('countTodo');
  const countProg = document.getElementById('countProg');
  const countDone = document.getElementById('countDone');

  function showNotice(msg, isErr) {
    meshBanner.textContent = msg;
    meshBanner.className = isErr ? 'ab-banner error' : 'ab-banner';
    meshBanner.style.display = msg ? 'block' : 'none';
  }

  async function persistItems() {
    await window.os.storage.set('boardItems', items);
  }

  function priorityBadgeClass(prio) {
    const p = String(prio || 'MEDIUM').toUpperCase();
    if (p === 'HIGH') return 'os-badge os-badge-danger os-mono';
    if (p === 'MEDIUM') return 'os-badge os-badge-master os-mono';
    return 'os-badge os-mono';
  }

  function renderBoard() {
    colTodo.innerHTML = '';
    colProg.innerHTML = '';
    colDone.innerHTML = '';

    let nTodo = 0, nProg = 0, nDone = 0;

    items.forEach(function(item) {
      const card = document.createElement('div');
      card.className = 'ab-item';

      const title = document.createElement('div');
      title.className = 'ab-item-title';
      title.textContent = item.task;
      card.appendChild(title);

      const meta = document.createElement('div');
      meta.className = 'os-row';
      meta.style.justifyContent = 'space-between';

      const leftBadges = document.createElement('div');
      leftBadges.className = 'os-row';
      leftBadges.style.gap = '4px';

      const ownerSpan = document.createElement('span');
      ownerSpan.className = 'os-badge';
      ownerSpan.textContent = item.owner || 'Unassigned';
      leftBadges.appendChild(ownerSpan);

      const prioSpan = document.createElement('span');
      prioSpan.className = priorityBadgeClass(item.priority);
      prioSpan.textContent = String(item.priority || 'MEDIUM').toUpperCase();
      leftBadges.appendChild(prioSpan);

      meta.appendChild(leftBadges);

      const actions = document.createElement('div');
      actions.className = 'os-row';
      actions.style.gap = '4px';

      if (item.status !== 'todo') {
        const backBtn = document.createElement('button');
        backBtn.type = 'button';
        backBtn.className = 'ab-mini-btn';
        backBtn.textContent = '<';
        backBtn.title = 'Move back';
        backBtn.addEventListener('click', function() {
          item.status = item.status === 'done' ? 'in_progress' : 'todo';
          persistItems();
          renderBoard();
        });
        actions.appendChild(backBtn);
      }

      if (item.status !== 'done') {
        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'ab-mini-btn';
        nextBtn.textContent = '>';
        nextBtn.title = 'Advance status';
        nextBtn.addEventListener('click', function() {
          item.status = item.status === 'todo' ? 'in_progress' : 'done';
          persistItems();
          renderBoard();
        });
        actions.appendChild(nextBtn);
      }

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'ab-mini-btn';
      delBtn.textContent = 'x';
      delBtn.title = 'Remove';
      delBtn.addEventListener('click', function() {
        items = items.filter(function(x) { return x.id !== item.id; });
        persistItems();
        renderBoard();
      });
      actions.appendChild(delBtn);

      meta.appendChild(actions);
      card.appendChild(meta);

      if (item.status === 'in_progress') {
        nProg++;
        colProg.appendChild(card);
      } else if (item.status === 'done') {
        nDone++;
        colDone.appendChild(card);
      } else {
        nTodo++;
        colTodo.appendChild(card);
      }
    });

    countTodo.textContent = String(nTodo);
    countProg.textContent = String(nProg);
    countDone.textContent = String(nDone);
  }

  async function upsertItem(raw) {
    if (!raw || !raw.task) return null;
    const id = raw.id || ('act_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6));
    if (items.some(function(existing) { return existing.id === id; })) {
      return null;
    }
    const entry = {
      id: id,
      task: String(raw.task),
      owner: String(raw.owner || 'Unassigned'),
      priority: String(raw.priority || 'MEDIUM').toUpperCase(),
      status: raw.status || 'todo',
      sourceGadget: raw.sourceGadget || 'Action Board'
    };
    items = [entry].concat(items);
    await persistItems();
    renderBoard();
    return entry;
  }

  btnSample.addEventListener('click', function() {
    notesInput.value = [
      'Release sync notes (Nov 24):',
      '- Maya needs to finalize Firebase App Check Enterprise keys before Wednesday freeze (urgent).',
      '- Devon will benchmark Chrome Gemini Nano responseConstraint latency on Windows & macOS.',
      '- Priya to update Dokploy Nginx SPA fallback config and verify /g/:slug sharing.'
    ].join('\\n');
    showNotice('', false);
  });

  btnQuickAdd.addEventListener('click', async function() {
    const t = quickTaskInput.value.trim();
    if (!t) return;
    await upsertItem({
      task: t,
      owner: quickOwnerInput.value.trim() || 'Unassigned',
      priority: 'MEDIUM',
      status: 'todo'
    });
    quickTaskInput.value = '';
    quickOwnerInput.value = '';
  });

  btnClearDone.addEventListener('click', async function() {
    items = items.filter(function(i) { return i.status !== 'done'; });
    await persistItems();
    renderBoard();
  });

  btnExtract.addEventListener('click', async function() {
    const raw = notesInput.value.trim();
    if (!raw) {
      showNotice('Paste meeting or project notes first.', true);
      return;
    }
    btnExtract.disabled = true;
    showNotice('', false);
    boardStatus.className = 'os-badge os-badge-local os-mono';
    boardStatus.textContent = 'Running Nano...';

    try {
      const res = await window.os.ai.nano('extract_tasks', { text: raw });
      const d = res.data || {};
      if (d.meetingSummary) {
        summaryLine.textContent = String(d.meetingSummary);
      }
      const extracted = Array.isArray(d.items) ? d.items : [];
      for (let i = extracted.length - 1; i >= 0; i--) {
        await upsertItem(extracted[i]);
      }
      boardStatus.className = res.source === 'on_device' ? 'os-badge os-badge-local os-mono' : 'os-badge os-badge-master os-mono';
      boardStatus.textContent = (res.source === 'on_device' ? 'On-Device Nano ($0.00)' : 'Hybrid Safety Net') + ' · ' + res.latencyMs + 'ms';
    } catch (err) {
      boardStatus.className = 'os-badge os-badge-danger os-mono';
      boardStatus.textContent = 'Unavailable';
      showNotice(err && err.message ? err.message : String(err), true);
    } finally {
      btnExtract.disabled = false;
    }
  });

  window.os.inbox.onReceive(async function(payload, meta) {
    const added = await upsertItem({
      id: payload && payload.id,
      task: payload && payload.task,
      owner: (payload && payload.owner) || 'Unassigned',
      priority: (payload && payload.priority) || 'MEDIUM',
      status: (payload && payload.status) || 'todo',
      sourceGadget: (meta && meta.sourceTitle) || (payload && payload.sourceGadget) || 'Inbox'
    });
    if (added) {
      showNotice('Inbox Delivery: Added "' + added.task + '" from ' + added.sourceGadget, false);
    }
  });

  window.os.bus.on('action.item_created', async function(payload) {
    const added = await upsertItem(payload);
    if (added) {
      showNotice('Live Mesh Event: Added "' + added.task + '" from ' + (added.sourceGadget || 'another Gadget'), false);
    }
  });

  window.os.tools.onAction('addActionItem', async function(args) {
    const added = await upsertItem({
      task: args.task,
      owner: args.owner || 'Unassigned',
      priority: args.priority || 'MEDIUM',
      status: 'todo',
      sourceGadget: 'OS Tool Call'
    });
    return { added: Boolean(added), item: added, totalItems: items.length };
  });

  window.os.tools.onAction('listItems', async function(args) {
    const filter = args && args.status ? String(args.status).toLowerCase() : '';
    const filtered = filter ? items.filter(function(i) { return i.status === filter; }) : items;
    return { count: filtered.length, items: filtered };
  });

  (async function init() {
    const stored = await window.os.storage.get('boardItems');
    if (Array.isArray(stored)) {
      items = stored;
    }
    renderBoard();
  })();
})();
</script>
`.trim(),
};
