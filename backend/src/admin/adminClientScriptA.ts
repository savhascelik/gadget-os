export function getAdminClientScriptA(): string {
  return `
  var AdminApp = (function() {
    var csrf = document.body.getAttribute('data-csrf') || '';
    var activeTab = 'overview';
    var root = document.getElementById('viewRoot');
    var toastEl = document.getElementById('toast');

    function esc(v) {
      return String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function toast(msg, isErr) {
      toastEl.textContent = msg;
      toastEl.style.borderColor = isErr ? 'var(--danger)' : 'var(--accent)';
      toastEl.style.display = 'block';
      clearTimeout(toastEl._t);
      toastEl._t = setTimeout(function() { toastEl.style.display = 'none'; }, 3200);
    }

    async function api(path, opts) {
      opts = opts || {};
      var headers = Object.assign({ 'X-Admin-CSRF': csrf }, opts.headers || {});
      if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
      var res = await fetch('/api/v1/admin' + path, Object.assign({}, opts, {
        headers: headers,
        credentials: 'same-origin'
      }));
      if (res.status === 401 || res.status === 403) {
        var errJson = await res.json().catch(function(){ return {}; });
        throw new Error(errJson.error || 'Unauthorized');
      }
      var data = await res.json().catch(function(){ return {}; });
      if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
      return data;
    }

    async function renderOverview() {
      var d = await api('/overview');
      var u = d.usersByRole || {};
      var ec = d.economy || {};
      var sec = d.security || {};
      var txRows = (d.recentTransactions || []).map(function(t) {
        return '<tr><td>' + esc(t.created_at) + '</td><td>' + esc(t.email || t.username || t.user_id) +
          '</td><td><span class="tag">' + esc(t.kind) + '</span></td><td>' + Number(t.amount).toFixed(2) +
          '</td><td>' + Number(t.balance_after).toFixed(2) + '</td><td>' + esc(t.description) + '</td></tr>';
      }).join('');
      var audRows = (d.recentAuditLogs || []).map(function(a) {
        return '<tr><td>' + esc(a.created_at) + '</td><td>' + esc(a.admin_email || a.admin_username || a.admin_user_id) +
          '</td><td><span class="tag ok">' + esc(a.action) + '</span></td><td>' + esc(a.target_type) + ':' + esc(a.target_id || '-') +
          '</td><td><code>' + esc(a.payload_json) + '</code></td></tr>';
      }).join('');

      root.innerHTML =
        '<div class="grid-kpi">' +
          '<div class="card"><div class="kpi-label">Total Accounts</div><div class="kpi-val">' + (u.total || 0) + '</div><div style="color:var(--muted);margin-top:4px">Free: ' + (u.free_user || 0) + ' | Judge: ' + (u.judge || 0) + ' | Guest: ' + (u.guest || 0) + '</div></div>' +
          '<div class="card"><div class="kpi-label">Cloud Credits Spent</div><div class="kpi-val">' + Number(ec.totalCloudCreditsSpent || 0).toFixed(2) + '</div><div style="color:var(--muted);margin-top:4px">Local $0 Runs: ' + (ec.totalLocalFreeRuns || 0) + ' (Saved ' + Number(ec.totalCreditsSaved || 0).toFixed(2) + ' cr)</div></div>' +
          '<div class="card"><div class="kpi-label">Suspended / Locked</div><div class="kpi-val">' + (d.suspendedUsers || 0) + ' / ' + (d.lockedUsers || 0) + '</div></div>' +
          '<div class="card"><div class="kpi-label">429 Blocks / Open Fraud</div><div class="kpi-val">' + (sec.rateLimitBlocks429 || 0) + ' / ' + (sec.unresolvedFraudCount || 0) + '</div><div style="color:var(--muted);margin-top:4px">Blocked IPs: ' + (sec.activeBlockedIpsCount || 0) + '</div></div>' +
        '</div>' +
        '<div class="card"><h2>Recent Credit Ledger (Last 20)</h2><div class="table-wrap"><table><thead><tr><th>Time</th><th>User</th><th>Kind</th><th>Delta</th><th>Balance</th><th>Description</th></tr></thead><tbody>' + (txRows || '<tr><td colspan="6">No transactions yet.</td></tr>') + '</tbody></table></div></div>' +
        '<div class="card"><h2>Admin Audit Trail (Last 20)</h2><div class="table-wrap"><table><thead><tr><th>Time</th><th>Admin</th><th>Action</th><th>Target</th><th>Payload</th></tr></thead><tbody>' + (audRows || '<tr><td colspan="5">No audit events yet.</td></tr>') + '</tbody></table></div></div>';
    }

    var userQuery = '';
    var userRoleFilter = 'all';

    async function renderUsers() {
      var qs = '?q=' + encodeURIComponent(userQuery) + '&role=' + encodeURIComponent(userRoleFilter);
      var d = await api('/users' + qs);
      var rData = await api('/roles');
      var allRoleSlugs = (rData.roles || []).map(function(x) { return x.slug; });

      var rows = (d.users || []).map(function(u) {
        var statusTags = [];
        if (u.isSuspended) statusTags.push('<span class="tag bad">Suspended</span>');
        if (u.lockedUntil) statusTags.push('<span class="tag warn">Locked</span>');
        if (!statusTags.length) statusTags.push('<span class="tag ok">Active</span>');

        var roleOpts = allRoleSlugs.map(function(r) {
          return '<option value="' + esc(r) + '"' + (u.role === r ? ' selected' : '') + '>' + esc(r) + '</option>';
        }).join('');

        return '<tr>' +
          '<td><strong>' + esc(u.username || u.displayName) + '</strong><br/><span style="color:var(--muted)">' + esc(u.email || u.id) + '</span></td>' +
          '<td><select data-act="role" data-uid="' + esc(u.id) + '">' + roleOpts + '</select></td>' +
          '<td>' + statusTags.join(' ') + '<br/><span style="color:var(--muted)">IP: ' + esc(u.registeredIp || '-') + '</span></td>' +
          '<td>Bonus: <strong>' + u.wallet.bonusCredits.toFixed(2) + '</strong><br/>Purchased: <strong>' + u.wallet.purchasedCredits.toFixed(2) + '</strong></td>' +
          '<td>' +
            '<div style="display:flex;gap:4px;flex-wrap:wrap">' +
              '<input type="number" step="1" placeholder="+/- cr" style="width:74px" id="amt_' + esc(u.id) + '" />' +
              '<select id="bkt_' + esc(u.id) + '"><option value="bonus">bonus</option><option value="purchased">purchased</option></select>' +
              '<input type="text" placeholder="Reason" style="width:110px" id="rsn_' + esc(u.id) + '" />' +
              '<button class="btn primary" data-act="credit" data-uid="' + esc(u.id) + '">Apply</button>' +
            '</div>' +
          '</td>' +
          '<td><div style="display:flex;gap:4px;flex-wrap:wrap">' +
            '<button class="btn ' + (u.isSuspended ? 'primary' : 'danger') + '" data-act="suspend" data-uid="' + esc(u.id) + '" data-susp="' + (u.isSuspended ? '1' : '0') + '">' + (u.isSuspended ? 'Unsuspend' : 'Suspend') + '</button>' +
            '<button class="btn warn" data-act="unlock" data-uid="' + esc(u.id) + '">Unlock</button>' +
            '<button class="btn" data-act="kick" data-uid="' + esc(u.id) + '">Kick</button>' +
          '</div></td>' +
        '</tr>';
      }).join('');

      root.innerHTML =
        '<div class="card">' +
          '<h2>Users &amp; Dual-Bucket Wallets</h2>' +
          '<div class="toolbar">' +
            '<input id="uSearch" placeholder="Search email, username, ID, IP..." value="' + esc(userQuery) + '" style="min-width:240px" />' +
            '<select id="uRole"><option value="all">All Roles</option>' +
              allRoleSlugs.map(function(r){ return '<option value="'+esc(r)+'"'+(userRoleFilter===r?' selected':'')+'>'+esc(r)+'</option>'; }).join('') +
            '</select>' +
            '<button class="btn primary" id="uFilterBtn">Filter</button>' +
          '</div>' +
          '<div class="table-wrap"><table><thead><tr><th>Account</th><th>Role</th><th>Status / IP</th><th>Wallet</th><th>Credit Grant / Deduct</th><th>Security Actions</th></tr></thead><tbody>' +
            (rows || '<tr><td colspan="6">No matching accounts.</td></tr>') +
          '</tbody></table></div>' +
        '</div>';

      document.getElementById('uFilterBtn').onclick = function() {
        userQuery = document.getElementById('uSearch').value.trim();
        userRoleFilter = document.getElementById('uRole').value;
        renderUsers();
      };
    }

    async function renderRoles() {
      var d = await api('/roles');
      var mData = await api('/ai-models');
      var cloudModels = (mData.models || []).filter(function(m) { return m.tier !== 'local_free'; });

      function modelSelect(id, selectedVal) {
        return '<select id="' + id + '" style="width:155px">' + cloudModels.map(function(m) {
          return '<option value="' + esc(m.id) + '"' + (m.id === selectedVal ? ' selected' : '') + '>' + esc(m.id) + '</option>';
        }).join('') + '</select>';
      }

      var rows = (d.roles || []).map(function(r) {
        var s = esc(r.slug);
        function cb(k, label) {
          return '<label style="display:inline-flex;align-items:center;gap:4px;margin-right:10px;font-size:11.5px"><input type="checkbox" id="rp_' + s + '_' + k + '"' + (r[k] ? ' checked' : '') + ' />' + label + '</label>';
        }
        var delBtn = r.isBuiltIn ? '' : ' <button class="btn danger" data-act="deleterole" data-slug="' + s + '">Delete</button>';
        return '<tr>' +
          '<td><strong>' + esc(r.displayName) + '</strong><br/><code>' + s + '</code></td>' +
          '<td><div style="display:flex;flex-direction:column;gap:4px">' +
            '<label style="font-size:10px;color:var(--muted)">Primary: ' + modelSelect('ra_' + s, r.architect_model_id) + '</label>' +
            '<label style="font-size:10px;color:var(--muted)">Fallback: ' + modelSelect('rf_' + s, r.fallback_model_id) + '</label>' +
          '</div></td>' +
          '<td><input type="number" step="1" id="rb_' + s + '" value="' + r.initial_bonus_credits + '" style="width:76px" /></td>' +
          '<td><input type="number" step="1" id="rh_' + s + '" value="' + r.hourly_credit_limit + '" style="width:72px" /></td>' +
          '<td><input type="number" step="1" id="rd_' + s + '" value="' + r.daily_credit_limit + '" style="width:72px" /></td>' +
          '<td><input type="number" step="1" id="rg_' + s + '" value="' + r.max_gadgets + '" style="width:64px" /></td>' +
          '<td><input type="number" step="1" id="rc_' + s + '" value="' + r.max_daily_compiles + '" style="width:64px" /></td>' +
          '<td>' +
            cb('can_run_local_nano', 'Local Nano') +
            cb('can_install_store_apps', 'Store Install') +
            cb('can_compile', 'Cloud Compile') +
            cb('can_publish_store', 'Store Publish') +
            cb('can_use_carbon_models', 'Carbon VIP') +
            cb('can_access_admin', 'Admin Console') +
          '</td>' +
          '<td><button class="btn primary" data-act="saverole" data-slug="' + s + '">Save</button>' + delBtn + '</td>' +
        '</tr>';
      }).join('');

      root.innerHTML =
        '<div class="card"><h2>Create Custom RBAC Role</h2>' +
          '<div class="toolbar">' +
            '<input id="newRoleSlug" placeholder="role_slug (e.g. ops_lead)" style="width:170px" />' +
            '<input id="newRoleName" placeholder="Display Name (e.g. Ops Lead)" style="width:190px" />' +
            modelSelect('newRoleArch', 'gemini-3.8-flash') +
            '<input id="newRoleBonus" type="number" value="100" placeholder="Signup Bonus" style="width:105px" />' +
            '<button class="btn primary" data-act="createrole">Create Role</button>' +
          '</div>' +
        '</div>' +
        '<div class="card"><h2>Roles, Server-Assigned Models, Permissions &amp; Caps (-1 = Unlimited)</h2>' +
        '<div class="table-wrap"><table><thead><tr><th>Role</th><th>Assigned Cloud Models</th><th>Bonus</th><th>Hourly</th><th>Daily</th><th>Gadgets</th><th>Compiles</th><th>Permissions</th><th>Action</th></tr></thead><tbody>' +
        rows + '</tbody></table></div></div>';
    }

    return {
      esc: esc,
      toast: toast,
      api: api,
      root: root,
      getActiveTab: function() { return activeTab; },
      setActiveTab: function(t) { activeTab = t; },
      renderOverview: renderOverview,
      renderUsers: renderUsers,
      renderRoles: renderRoles
    };
  })();
`;
}
