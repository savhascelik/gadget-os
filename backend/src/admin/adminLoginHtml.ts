function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderAdminLoginHtml(params: {
  appName: string;
  hasAdminAccount: boolean;
}): string {
  const safeName = escapeHtml(params.appName);
  const setupNotice = params.hasAdminAccount
    ? ''
    : `<div class="setup-banner">
        <strong>Administrator Not Provisioned</strong>
        <span>Set <code>ADMIN_EMAIL</code> and <code>ADMIN_PASSWORD</code> (min 8 chars) in <code>.env</code> and restart the backend server to provision your administrator account.</span>
      </div>`;

  return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${safeName} — Admin Server Sign In</title>
  <style>
    :root {
      --bg: #0B0D11;
      --card: #12141A;
      --border: #222631;
      --text: #F3F4F6;
      --muted: #9CA3AF;
      --accent: #10B981;
      --accent-hover: #059669;
      --danger: #EF4444;
      --warn: #F59E0B;
      --input: #0E1015;
    }
    [data-theme="light"] {
      --bg: #F8FAFC;
      --card: #FFFFFF;
      --border: #E2E8F0;
      --text: #0F172A;
      --muted: #64748B;
      --input: #F8FAFC;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: var(--bg);
      color: var(--text);
      font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .panel {
      width: 100%;
      max-width: 420px;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 28px;
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 18px;
    }
    .badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--accent);
      border: 1px solid rgba(16, 185, 129, 0.35);
      padding: 3px 8px;
      border-radius: 4px;
    }
    h1 { margin: 0 0 6px; font-size: 20px; font-weight: 600; }
    p.sub { margin: 0 0 20px; font-size: 13px; color: var(--muted); }
    label { display: block; font-size: 12px; font-weight: 500; margin-bottom: 6px; color: var(--muted); }
    input {
      width: 100%;
      padding: 10px 12px;
      margin-bottom: 14px;
      background: var(--input);
      border: 1px solid var(--border);
      border-radius: 6px;
      color: var(--text);
      font-size: 14px;
    }
    input:focus { outline: none; border-color: var(--accent); }
    button.primary {
      width: 100%;
      padding: 10px 14px;
      border: none;
      border-radius: 6px;
      background: var(--accent);
      color: #04130D;
      font-weight: 600;
      font-size: 14px;
      cursor: pointer;
    }
    button.primary:hover { background: var(--accent-hover); color: #FFFFFF; }
    button.theme-btn {
      background: transparent;
      border: 1px solid var(--border);
      color: var(--muted);
      padding: 4px 9px;
      border-radius: 5px;
      font-size: 12px;
      cursor: pointer;
    }
    .err {
      display: none;
      margin-bottom: 14px;
      padding: 10px 12px;
      border-radius: 6px;
      border: 1px solid rgba(239, 68, 68, 0.45);
      background: rgba(239, 68, 68, 0.1);
      color: var(--danger);
      font-size: 13px;
    }
    .setup-banner {
      margin-bottom: 16px;
      padding: 11px 12px;
      border-radius: 6px;
      border: 1px solid rgba(245, 158, 11, 0.45);
      background: rgba(245, 158, 11, 0.08);
      font-size: 12px;
      line-height: 1.5;
    }
    .setup-banner strong { display: block; color: var(--warn); margin-bottom: 4px; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
  </style>
</head>
<body>
  <main class="panel">
    <div class="head">
      <span class="badge">Admin Server</span>
      <button type="button" class="theme-btn" id="themeBtn">Light / Dark</button>
    </div>
    <h1>${safeName} Control Plane</h1>
    <p class="sub">Sign in with your administrator credentials to manage economy, security, and RBAC.</p>
    ${setupNotice}
    <div id="errBox" class="err"></div>
    <form id="loginForm">
      <label for="identifier">Email or Username</label>
      <input id="identifier" name="identifier" autocomplete="username" required />
      <label for="password">Password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required />
      <button type="submit" class="primary" id="submitBtn">Sign In to Console</button>
    </form>
  </main>
  <script>
    (function(){
      var root = document.documentElement;
      document.getElementById('themeBtn').onclick = function() {
        root.setAttribute('data-theme', root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
      };
      var form = document.getElementById('loginForm');
      var errBox = document.getElementById('errBox');
      var btn = document.getElementById('submitBtn');
      form.onsubmit = async function(ev) {
        ev.preventDefault();
        errBox.style.display = 'none';
        btn.disabled = true;
        try {
          var res = await fetch('/admin/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
              identifier: document.getElementById('identifier').value.trim(),
              password: document.getElementById('password').value
            })
          });
          var data = await res.json().catch(function(){ return {}; });
          if (!res.ok) {
            errBox.textContent = data.error || ('Authentication failed (' + res.status + ')');
            errBox.style.display = 'block';
            btn.disabled = false;
            return;
          }
          window.location.href = '/admin';
        } catch (e) {
          errBox.textContent = 'Network error connecting to Admin Server.';
          errBox.style.display = 'block';
          btn.disabled = false;
        }
      };
    })();
  </script>
</body>
</html>`;
}
