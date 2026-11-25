export function getAdminClientScriptB(): string {
  return `
  (function(App) {
    var esc = App.esc;
    var api = App.api;
    var toast = App.toast;
    var root = App.root;
    var latestGeneratedCode = '';

    async function renderModels() {
      var mData = await api('/ai-models');
      var sData = await api('/settings');
      var rData = await api('/roles');
      var roleOpts = (rData.roles || []).map(function(r) {
        return '<option value="' + esc(r.slug) + '"' + (r.slug === 'judge' ? ' selected' : '') + '>' + esc(r.slug) + '</option>';
      }).join('');

      var modelRows = (mData.models || []).map(function(m) {
        var id = esc(m.id);
        return '<tr><td><strong>' + esc(m.displayName) + '</strong><br/><code>' + id + '</code> (' + esc(m.tier) + ')</td>' +
          '<td><input type="number" step="0.05" id="mi_' + id + '" value="' + m.creditsPer1kInput + '" style="width:76px" /></td>' +
          '<td><input type="number" step="0.05" id="mo_' + id + '" value="' + m.creditsPer1kOutput + '" style="width:76px" /></td>' +
          '<td><input type="number" step="0.1" id="mm_' + id + '" value="' + m.minCharge + '" style="width:76px" /></td>' +
          '<td><input type="checkbox" id="mc_' + id + '"' + (m.requiresCarbonPermission ? ' checked' : '') + ' /></td>' +
          '<td><input type="checkbox" id="me_' + id + '"' + (m.enabled ? ' checked' : '') + ' /></td>' +
          '<td><button class="btn primary" data-act="savemodel" data-mid="' + id + '">Save</button></td></tr>';
      }).join('');

      var codeRows = (sData.inviteCodes || []).map(function(c) {
        return '<tr><td><code>' + esc(String(c.code_hash).slice(0, 16)) + '...</code></td><td><code>' +
          esc(c.role_slug || 'judge') + '</code></td><td>' + Number(c.bonus_credits).toFixed(0) + '</td><td>' +
          esc(c.uses_count) + ' / ' + esc(c.max_uses || 'inf') + '</td><td>' +
          (c.active ? '<span class="tag ok">Active</span>' : '<span class="tag bad">Revoked</span>') + '</td><td>' +
          (c.active ? '<button class="btn danger" data-act="revokecode" data-hash="' + esc(c.code_hash) + '">Deactivate</button>' : '-') + '</td></tr>';
      }).join('');

      var banner = latestGeneratedCode
        ? '<div class="card" style="border-color:var(--accent)"><strong>New Invite Code (Copy Now):</strong> <code>' + esc(latestGeneratedCode) + '</code></div>'
        : '';

      root.innerHTML = banner +
        '<div class="card"><h2>Register New Cloud AI Model</h2><div class="toolbar">' +
          '<input id="nmId" placeholder="model-id (e.g. gemini-3.9-pro)" style="width:185px" />' +
          '<input id="nmName" placeholder="Display Name" style="width:170px" />' +
          '<input id="nmIn" type="number" step="0.1" value="1.0" placeholder="In/1K" style="width:80px" />' +
          '<input id="nmOut" type="number" step="0.1" value="3.0" placeholder="Out/1K" style="width:80px" />' +
          '<input id="nmMin" type="number" step="0.5" value="2.5" placeholder="Min" style="width:80px" />' +
          '<label style="font-size:12px"><input type="checkbox" id="nmCarbon" /> Carbon VIP</label>' +
          '<button class="btn primary" id="addModelBtn">Add Model</button></div></div>' +
        '<div class="card"><h2>AI Model Pricing &amp; Availability</h2><div class="table-wrap"><table><thead><tr><th>Model</th><th>In / 1K</th><th>Out / 1K</th><th>Min Charge</th><th>Carbon Only</th><th>Enabled</th><th>Action</th></tr></thead><tbody>' + modelRows + '</tbody></table></div></div>' +
        '<div class="card"><h2>Role-Based Magic Invite Codes</h2><div class="toolbar">' +
          '<input id="invRaw" placeholder="Optional custom code (min 6 chars)" style="width:200px" />' +
          '<select id="invRole">' + roleOpts + '</select>' +
          '<input id="invBonus" type="number" value="1000" placeholder="Bonus Credits" style="width:110px" />' +
          '<input id="invMax" type="number" value="5" placeholder="Max Uses" style="width:95px" />' +
          '<button class="btn primary" id="genInviteBtn">Generate Invite Code</button></div>' +
          '<div class="table-wrap"><table><thead><tr><th>SHA-256 Prefix</th><th>Role</th><th>Bonus Credits</th><th>Uses</th><th>Status</th><th>Action</th></tr></thead><tbody>' + (codeRows || '<tr><td colspan="6">No custom invite codes generated yet.</td></tr>') + '</tbody></table></div></div>';

      document.getElementById('addModelBtn').onclick = async function() {
        try {
          await api('/ai-models', { method: 'POST', body: JSON.stringify({
            id: document.getElementById('nmId').value.trim(),
            displayName: document.getElementById('nmName').value.trim(),
            creditsPer1kInput: Number(document.getElementById('nmIn').value || 1),
            creditsPer1kOutput: Number(document.getElementById('nmOut').value || 3),
            minCharge: Number(document.getElementById('nmMin').value || 2),
            requiresCarbonPermission: document.getElementById('nmCarbon').checked
          })});
          toast('Cloud AI model added');
          renderModels();
        } catch (e) { toast(e.message, true); }
      };

      document.getElementById('genInviteBtn').onclick = async function() {
        try {
          var rawCode = document.getElementById('invRaw').value.trim();
          var roleSlug = document.getElementById('invRole').value;
          var bonusCredits = Number(document.getElementById('invBonus').value || 1000);
          var maxUses = Number(document.getElementById('invMax').value || 0);
          var created = await api('/invite-codes', { method: 'POST', body: JSON.stringify({ rawCode: rawCode || undefined, roleSlug: roleSlug, bonusCredits: bonusCredits, maxUses: maxUses > 0 ? maxUses : null }) });
          latestGeneratedCode = created.rawCode;
          toast('Invite code created for role ' + created.roleSlug);
          renderModels();
        } catch (e) { toast(e.message, true); }
      };
    }

    async function renderSecurity() {
      var sec = await api('/security');
      var cfg = await api('/settings');
      var rl = sec.rateLimitStats || {};

      var settingInputs = (cfg.settings || []).map(function(s) {
        var k = esc(s.key);
        var ctrl = s.valueType === 'boolean'
          ? '<select data-skey="' + k + '"><option value="true"' + (s.value === 'true' ? ' selected' : '') + '>true</option><option value="false"' + (s.value === 'false' ? ' selected' : '') + '>false</option></select>'
          : '<input type="number" data-skey="' + k + '" value="' + esc(s.value) + '" style="width:100px" />';
        return '<tr><td><code>' + k + '</code></td><td>' + esc(s.groupName) + '</td><td>' + ctrl + '</td></tr>';
      }).join('');

      var topLimited = (rl.topLimitedEntities || []).map(function(e) {
        return '<tr><td>' + esc(e.entityType) + '</td><td><code>' + esc(e.identifier) + '</code></td><td>' + esc(e.bucket) + '</td><td>' + e.blockedCount + '</td><td><button class="btn primary" data-act="quickclear" data-etype="' + esc(e.entityType) + '" data-eid="' + esc(e.identifier) + '">Clear Limit</button></td></tr>';
      }).join('');

      var ipRows = (sec.blockedIps || []).map(function(b) {
        return '<tr><td><code>' + esc(b.ip_address) + '</code></td><td>' + esc(b.reason) + '</td><td>' + esc(b.expires_at || 'Permanent') + '</td><td><button class="btn warn" data-act="unblockip" data-ip="' + esc(b.ip_address) + '">Unblock</button></td></tr>';
      }).join('');

      var fraudRows = (sec.fraudLogs || []).map(function(f) {
        return '<tr><td>' + esc(f.created_at) + '</td><td><span class="tag bad">' + esc(f.rule_key) + '</span></td><td>' + esc(f.severity) + ' (' + f.risk_score + ')</td><td>' + esc(f.user_id || '-') + ' / ' + esc(f.ip_address || '-') + '</td><td><code>' + esc(f.details_json) + '</code></td><td>' +
          (f.resolved_at ? '<span class="tag ok">Resolved</span>' : '<button class="btn primary" data-act="resolvefraud" data-fid="' + esc(f.id) + '">Resolve</button>') + '</td></tr>';
      }).join('');

      root.innerHTML =
        '<div class="card"><h2>Clear Rate Limit (User ID or IP Address)</h2><div class="toolbar">' +
          '<select id="clrType"><option value="ip">IP Address</option><option value="user">User ID</option></select>' +
          '<input id="clrId" placeholder="e.g. 203.0.113.9 or usr_..." style="min-width:220px" />' +
          '<button class="btn primary" id="clrBtn">Clear Rate Limit Buckets</button>' +
          '<span style="color:var(--muted)">Total 429s: <strong>' + (rl.totalBlocked429 || 0) + '</strong></span></div>' +
          (topLimited ? '<div class="table-wrap"><table><thead><tr><th>Type</th><th>Identifier</th><th>Bucket</th><th>429 Hits</th><th>Action</th></tr></thead><tbody>' + topLimited + '</tbody></table></div>' : '') + '</div>' +
        '<div class="card"><h2>Blocked IP Addresses</h2><div class="toolbar">' +
          '<input id="blkIp" placeholder="IP Address" />' +
          '<input id="blkReason" placeholder="Block reason" style="min-width:200px" />' +
          '<input id="blkMins" type="number" value="60" placeholder="Minutes (0=perm)" style="width:120px" />' +
          '<button class="btn danger" id="blkBtn">Block IP</button></div>' +
          '<div class="table-wrap"><table><thead><tr><th>IP</th><th>Reason</th><th>Expires</th><th>Action</th></tr></thead><tbody>' + (ipRows || '<tr><td colspan="4">No blocked IPs.</td></tr>') + '</tbody></table></div></div>' +
        '<div class="card"><h2>Fraud Detection Logs</h2><div class="table-wrap"><table><thead><tr><th>Time</th><th>Rule</th><th>Severity</th><th>User / IP</th><th>Details</th><th>State</th></tr></thead><tbody>' + (fraudRows || '<tr><td colspan="6">Zero fraud detections.</td></tr>') + '</tbody></table></div></div>' +
        '<div class="card"><h2>Live Fraud &amp; Rate-Limit Thresholds</h2><div class="table-wrap"><table><thead><tr><th>Key</th><th>Group</th><th>Value</th></tr></thead><tbody>' + settingInputs + '</tbody></table></div><div style="margin-top:12px"><button class="btn primary" id="saveCfgBtn">Save System Settings</button></div></div>';

      document.getElementById('clrBtn').onclick = async function() {
        try {
          var t = document.getElementById('clrType').value;
          var id = document.getElementById('clrId').value.trim();
          if (!id) return toast('Enter identifier', true);
          await api('/security/clear-rate-limit', { method: 'POST', body: JSON.stringify({ targetType: t, identifier: id }) });
          toast('Rate limit cleared for ' + t + ':' + id);
          renderSecurity();
        } catch (e) { toast(e.message, true); }
      };
      document.getElementById('blkBtn').onclick = async function() {
        try {
          var ip = document.getElementById('blkIp').value.trim();
          var reason = document.getElementById('blkReason').value.trim();
          var mins = Number(document.getElementById('blkMins').value || 0);
          await api('/security/block-ip', { method: 'POST', body: JSON.stringify({ ipAddress: ip, reason: reason, durationMinutes: mins > 0 ? mins : null }) });
          toast('Blocked IP ' + ip);
          renderSecurity();
        } catch (e) { toast(e.message, true); }
      };
      document.getElementById('saveCfgBtn').onclick = async function() {
        try {
          var patch = {};
          root.querySelectorAll('[data-skey]').forEach(function(el) {
            var k = el.getAttribute('data-skey');
            patch[k] = el.tagName === 'SELECT' ? el.value === 'true' : Number(el.value);
          });
          await api('/settings', { method: 'PUT', body: JSON.stringify({ settings: patch }) });
          toast('System settings updated');
        } catch (e) { toast(e.message, true); }
      };
    }

    async function refresh() {
      try {
        var t = App.getActiveTab();
        if (t === 'overview') await App.renderOverview();
        else if (t === 'users') await App.renderUsers();
        else if (t === 'roles') await App.renderRoles();
        else if (t === 'models') await renderModels();
        else if (t === 'security') await renderSecurity();
      } catch (e) { toast(e.message, true); }
    }

    document.getElementById('tabBar').onclick = function(ev) {
      var btn = ev.target.closest('button[data-tab]');
      if (!btn) return;
      document.querySelectorAll('#tabBar button').forEach(function(b){ b.classList.remove('active'); });
      btn.classList.add('active');
      App.setActiveTab(btn.getAttribute('data-tab'));
      refresh();
    };

    root.addEventListener('change', async function(ev) {
      var el = ev.target;
      if (el.getAttribute('data-act') === 'role') {
        try {
          await api('/users/' + encodeURIComponent(el.getAttribute('data-uid')), { method: 'PATCH', body: JSON.stringify({ role: el.value }) });
          toast('Role updated');
        } catch (e) { toast(e.message, true); }
      }
    });

    root.addEventListener('click', async function(ev) {
      var btn = ev.target.closest('button[data-act]');
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      try {
        if (act === 'credit') {
          var uid = btn.getAttribute('data-uid');
          await api('/users/' + encodeURIComponent(uid) + '/credits', { method: 'POST', body: JSON.stringify({ delta: Number(document.getElementById('amt_' + uid).value), bucket: document.getElementById('bkt_' + uid).value, reason: document.getElementById('rsn_' + uid).value.trim() }) });
          toast('Wallet adjusted');
          refresh();
        } else if (act === 'suspend') {
          var uid2 = btn.getAttribute('data-uid');
          var susp = btn.getAttribute('data-susp') !== '1';
          await api('/users/' + encodeURIComponent(uid2), { method: 'PATCH', body: JSON.stringify({ isSuspended: susp, suspensionReason: 'Admin console action' }) });
          toast(susp ? 'Account suspended' : 'Account unsuspended');
          refresh();
        } else if (act === 'unlock') {
          await api('/users/' + encodeURIComponent(btn.getAttribute('data-uid')), { method: 'PATCH', body: JSON.stringify({ unlockAccount: true }) });
          toast('Account lockout cleared');
          refresh();
        } else if (act === 'kick') {
          await api('/users/' + encodeURIComponent(btn.getAttribute('data-uid')), { method: 'PATCH', body: JSON.stringify({ revokeSessions: true }) });
          toast('User sessions revoked');
        } else if (act === 'createrole') {
          var newSlug = document.getElementById('newRoleSlug').value.trim().toLowerCase();
          await api('/roles', { method: 'POST', body: JSON.stringify({ slug: newSlug, displayName: document.getElementById('newRoleName').value.trim(), architect_model_id: document.getElementById('newRoleArch').value, initial_bonus_credits: Number(document.getElementById('newRoleBonus').value || 0) }) });
          toast('Created role ' + newSlug);
          App.renderRoles();
        } else if (act === 'deleterole') {
          var dSlug = btn.getAttribute('data-slug');
          await api('/roles/' + encodeURIComponent(dSlug), { method: 'DELETE' });
          toast('Deleted role ' + dSlug);
          App.renderRoles();
        } else if (act === 'saverole') {
          var s = btn.getAttribute('data-slug');
          await api('/roles/' + encodeURIComponent(s), { method: 'PUT', body: JSON.stringify({
            architect_model_id: document.getElementById('ra_' + s).value,
            fallback_model_id: document.getElementById('rf_' + s).value,
            initial_bonus_credits: Number(document.getElementById('rb_' + s).value),
            hourly_credit_limit: Number(document.getElementById('rh_' + s).value),
            daily_credit_limit: Number(document.getElementById('rd_' + s).value),
            max_gadgets: Number(document.getElementById('rg_' + s).value),
            max_daily_compiles: Number(document.getElementById('rc_' + s).value),
            can_run_local_nano: document.getElementById('rp_' + s + '_can_run_local_nano').checked,
            can_install_store_apps: document.getElementById('rp_' + s + '_can_install_store_apps').checked,
            can_compile: document.getElementById('rp_' + s + '_can_compile').checked,
            can_publish_store: document.getElementById('rp_' + s + '_can_publish_store').checked,
            can_use_carbon_models: document.getElementById('rp_' + s + '_can_use_carbon_models').checked,
            can_access_admin: document.getElementById('rp_' + s + '_can_access_admin').checked
          })});
          toast('Saved role ' + s);
        } else if (act === 'savemodel') {
          var m = btn.getAttribute('data-mid');
          await api('/ai-models/' + encodeURIComponent(m), { method: 'PUT', body: JSON.stringify({
            creditsPer1kInput: Number(document.getElementById('mi_' + m).value),
            creditsPer1kOutput: Number(document.getElementById('mo_' + m).value),
            minCharge: Number(document.getElementById('mm_' + m).value),
            requiresCarbonPermission: document.getElementById('mc_' + m).checked,
            enabled: document.getElementById('me_' + m).checked
          })});
          toast('Saved model ' + m);
        } else if (act === 'revokecode') {
          await api('/invite-codes/' + encodeURIComponent(btn.getAttribute('data-hash')), { method: 'DELETE' });
          toast('Invite code deactivated');
          renderModels();
        } else if (act === 'quickclear') {
          await api('/security/clear-rate-limit', { method: 'POST', body: JSON.stringify({ targetType: btn.getAttribute('data-etype'), identifier: btn.getAttribute('data-eid') }) });
          toast('Rate limit cleared');
          renderSecurity();
        } else if (act === 'unblockip') {
          await api('/security/block-ip/' + encodeURIComponent(btn.getAttribute('data-ip')), { method: 'DELETE' });
          toast('IP unblocked');
          renderSecurity();
        } else if (act === 'resolvefraud') {
          await api('/security/fraud-logs/' + encodeURIComponent(btn.getAttribute('data-fid')) + '/resolve', { method: 'POST' });
          toast('Fraud alert marked resolved');
          renderSecurity();
        }
      } catch (e) { toast(e.message, true); }
    });

    document.getElementById('refreshBtn').onclick = refresh;
    document.getElementById('themeBtn').onclick = function() {
      var r = document.documentElement;
      r.setAttribute('data-theme', r.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
    };
    document.getElementById('logoutBtn').onclick = async function() {
      await fetch('/admin/auth/logout', { method: 'POST', credentials: 'same-origin' });
      window.location.href = '/admin/login';
    };

    refresh();
  })(AdminApp);
`;
}
