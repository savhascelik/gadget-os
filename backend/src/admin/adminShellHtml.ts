import type { UserRecord } from '../types.js';
import { getAdminClientScriptA } from './adminClientScriptA.js';
import { getAdminClientScriptB } from './adminClientScriptB.js';

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderAdminShellHtml(params: {
  appName: string;
  adminUser: UserRecord;
  csrfToken: string;
}): string {
  const safeApp = escapeHtml(params.appName);
  const safeAdmin = escapeHtml(params.adminUser.email || params.adminUser.username || params.adminUser.id);
  const safeCsrf = escapeHtml(params.csrfToken);

  return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${safeApp} — Backend Admin Console</title>
  <style>
    :root {
      --bg: #0B0D11;
      --surface: #12141A;
      --surface-2: #171A22;
      --border: #222631;
      --text: #F3F4F6;
      --muted: #9CA3AF;
      --accent: #10B981;
      --accent-hover: #059669;
      --warn: #F59E0B;
      --danger: #EF4444;
      --input: #0E1015;
    }
    [data-theme="light"] {
      --bg: #F8FAFC;
      --surface: #FFFFFF;
      --surface-2: #F1F5F9;
      --border: #E2E8F0;
      --text: #0F172A;
      --muted: #64748B;
      --input: #FFFFFF;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-variant-numeric: tabular-nums;
      font-size: 13px;
    }
    header.topbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 24px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      gap: 12px;
      flex-wrap: wrap;
    }
    .brand { display: flex; align-items: center; gap: 10px; font-weight: 600; font-size: 15px; }
    .pill {
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 4px;
      border: 1px solid rgba(16, 185, 129, 0.4);
      color: var(--accent);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .top-actions { display: flex; align-items: center; gap: 8px; }
    nav.tabs {
      display: flex;
      gap: 4px;
      padding: 10px 24px 0;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      overflow-x: auto;
    }
    nav.tabs button {
      background: transparent;
      border: none;
      border-bottom: 2px solid transparent;
      color: var(--muted);
      padding: 9px 14px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
    }
    nav.tabs button.active {
      color: var(--accent);
      border-bottom-color: var(--accent);
    }
    main { max-width: 1360px; margin: 0 auto; padding: 20px 24px 48px; }
    .grid-kpi {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 12px;
      margin-bottom: 20px;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 16px;
      margin-bottom: 16px;
    }
    .kpi-label { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
    .kpi-val { font-size: 22px; font-weight: 600; margin-top: 6px; }
    h2 { margin: 0 0 12px; font-size: 15px; font-weight: 600; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td {
      text-align: left;
      padding: 9px 10px;
      border-bottom: 1px solid var(--border);
      vertical-align: middle;
    }
    th { color: var(--muted); font-weight: 500; font-size: 11px; text-transform: uppercase; }
    input, select {
      background: var(--input);
      border: 1px solid var(--border);
      color: var(--text);
      padding: 6px 9px;
      border-radius: 5px;
      font-size: 12.5px;
    }
    input:focus, select:focus { outline: none; border-color: var(--accent); }
    .btn {
      background: var(--surface-2);
      border: 1px solid var(--border);
      color: var(--text);
      padding: 6px 11px;
      border-radius: 5px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }
    .btn.primary { background: var(--accent); border-color: var(--accent); color: #04130D; font-weight: 600; }
    .btn.warn { border-color: rgba(245, 158, 11, 0.5); color: var(--warn); }
    .btn.danger { border-color: rgba(239, 68, 68, 0.5); color: var(--danger); }
    .toolbar { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 12px; }
    .tag { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 11px; border: 1px solid var(--border); }
    .tag.ok { color: var(--accent); border-color: rgba(16,185,129,0.4); }
    .tag.bad { color: var(--danger); border-color: rgba(239,68,68,0.4); }
    .tag.warn { color: var(--warn); border-color: rgba(245,158,11,0.4); }
    #toast {
      position: fixed;
      right: 20px;
      bottom: 20px;
      padding: 10px 14px;
      background: var(--surface);
      border: 1px solid var(--accent);
      border-radius: 6px;
      display: none;
      z-index: 50;
    }
    .table-wrap { overflow-x: auto; }
  </style>
</head>
<body data-csrf="${safeCsrf}">
  <header class="topbar">
    <div class="brand">
      <span>${safeApp}</span>
      <span class="pill">Admin Server</span>
    </div>
    <div class="top-actions">
      <span style="color:var(--muted)">Signed in as <strong>${safeAdmin}</strong></span>
      <button type="button" class="btn" id="refreshBtn">Refresh</button>
      <button type="button" class="btn" id="themeBtn">Theme</button>
      <button type="button" class="btn danger" id="logoutBtn">Sign Out</button>
    </div>
  </header>
  <nav class="tabs" id="tabBar">
    <button type="button" data-tab="overview" class="active">Overview &amp; Audit Trail</button>
    <button type="button" data-tab="users">Users &amp; Wallets</button>
    <button type="button" data-tab="roles">Roles, Permissions &amp; Credit Limits</button>
    <button type="button" data-tab="models">AI Models &amp; Invite Codes</button>
    <button type="button" data-tab="security">Security, Fraud &amp; Rate Limits</button>
  </nav>
  <main id="viewRoot">Loading console telemetry...</main>
  <div id="toast"></div>
  <script>
${getAdminClientScriptA()}
${getAdminClientScriptB()}
  </script>
</body>
</html>`;
}
