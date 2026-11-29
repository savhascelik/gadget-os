import { GADGET_UI_COMPONENTS_CSS } from './gadgetUiComponentsCss';

export const GADGET_UI_CSS = `
:root, html[data-theme="dark"], html.dark {
  --os-bg: #12141A;
  --os-surface: #171A22;
  --os-surface-subtle: #14171F;
  --os-surface-elevated: #1D212B;
  --os-surface-hover: #232834;
  --os-input-bg: #0D0F14;
  --os-border: rgba(255, 255, 255, 0.08);
  --os-border-strong: rgba(255, 255, 255, 0.15);
  --os-specular: inset 0 1px 0 rgba(255, 255, 255, 0.09);
  --os-shadow-xs: 0 1px 2px rgba(0, 0, 0, 0.28);
  --os-shadow-sm: 0 4px 12px rgba(0, 0, 0, 0.32);
  --os-text: #F4F4F6;
  --os-text-secondary: #A1A8B8;
  --os-text-muted: #6B7280;
  --os-accent: #10B981;
  --os-accent-fg: #04130D;
  --os-emerald: #10B981;
  --os-emerald-text: #6EE7B7;
  --os-emerald-btn-text: #D1FAE5;
  --os-emerald-soft: rgba(16, 185, 129, 0.14);
  --os-emerald-border: rgba(16, 185, 129, 0.38);
  --os-amber: #F59E0B;
  --os-amber-text: #FCD34D;
  --os-amber-btn-text: #FEF3C7;
  --os-amber-soft: rgba(245, 158, 11, 0.14);
  --os-amber-border: rgba(245, 158, 11, 0.38);
  --os-ice: #38BDF8;
  --os-ice-text: #38BDF8;
  --os-danger: #EF4444;
  --os-danger-text: #FCA5A5;
  --os-danger-soft: rgba(239, 68, 68, 0.14);
  --os-danger-border: rgba(239, 68, 68, 0.35);
  --os-scrollbar: rgba(255, 255, 255, 0.14);
  --os-scrollbar-hover: rgba(255, 255, 255, 0.24);
  --os-table-divider: rgba(255, 255, 255, 0.045);
  --os-radius-sm: 6px;
  --os-radius-md: 10px;
  --os-radius-lg: 12px;
  --os-radius-xl: 16px;
  color-scheme: dark;
}

html[data-theme="light"], html.light {
  --os-bg: #FFFFFF;
  --os-surface: #F8FAFC;
  --os-surface-subtle: #F1F5F9;
  --os-surface-elevated: #FFFFFF;
  --os-surface-hover: #F1F5F9;
  --os-input-bg: #FFFFFF;
  --os-border: rgba(15, 23, 42, 0.09);
  --os-border-strong: rgba(15, 23, 42, 0.16);
  --os-specular: 0 1px 2px rgba(15, 23, 42, 0.04);
  --os-shadow-xs: 0 1px 2px rgba(15, 23, 42, 0.05);
  --os-shadow-sm: 0 4px 12px rgba(15, 23, 42, 0.07);
  --os-text: #0F172A;
  --os-text-secondary: #475569;
  --os-text-muted: #64748B;
  --os-accent: #059669;
  --os-accent-fg: #FFFFFF;
  --os-emerald: #059669;
  --os-emerald-text: #047857;
  --os-emerald-btn-text: #065F46;
  --os-emerald-soft: rgba(5, 150, 105, 0.10);
  --os-emerald-border: rgba(5, 150, 105, 0.32);
  --os-amber: #D97706;
  --os-amber-text: #B45309;
  --os-amber-btn-text: #92400E;
  --os-amber-soft: rgba(217, 119, 6, 0.10);
  --os-amber-border: rgba(217, 119, 6, 0.32);
  --os-ice: #0284C7;
  --os-ice-text: #0369A1;
  --os-danger: #DC2626;
  --os-danger-text: #B91C1C;
  --os-danger-soft: rgba(220, 38, 38, 0.09);
  --os-danger-border: rgba(220, 38, 38, 0.28);
  --os-scrollbar: rgba(15, 23, 42, 0.16);
  --os-scrollbar-hover: rgba(15, 23, 42, 0.28);
  --os-table-divider: rgba(15, 23, 42, 0.06);
  color-scheme: light;
}

*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0; padding: 0;
  background-color: var(--os-bg); color: var(--os-text);
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  font-size: 13.5px; line-height: 1.5; -webkit-font-smoothing: antialiased;
}
body { padding: 16px; }
::-webkit-scrollbar { width: 6px; height: 6px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: var(--os-scrollbar); border-radius: 999px; }
::-webkit-scrollbar-thumb:hover { background: var(--os-scrollbar-hover); }

.tabular-nums, .os-tabular { font-variant-numeric: tabular-nums; }
.os-surface { background: var(--os-bg); color: var(--os-text); }
.os-card {
  background: var(--os-surface); border: 1px solid var(--os-border);
  box-shadow: var(--os-specular); border-radius: var(--os-radius-md); padding: 14px;
}
.os-stack { display: flex; flex-direction: column; gap: 12px; }
.os-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.os-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); }
.os-split { display: grid; gap: 14px; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; }
@media (max-width: 640px) { .os-split { grid-template-columns: 1fr; } }

.os-toolbar {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  flex-wrap: wrap; padding-bottom: 10px; border-bottom: 1px solid var(--os-border);
}
.os-tabs {
  display: inline-flex; align-items: center; gap: 2px; padding: 3px;
  background: var(--os-surface-subtle); border: 1px solid var(--os-border); border-radius: var(--os-radius-md);
}
.os-tab {
  border: none; background: transparent; color: var(--os-text-secondary); font-family: inherit;
  font-size: 12px; font-weight: 500; padding: 5px 11px; border-radius: calc(var(--os-radius-md) - 3px);
  cursor: pointer; transition: background-color 120ms ease, color 120ms ease;
}
.os-tab:hover { color: var(--os-text); }
.os-tab[aria-selected="true"], .os-tab.active {
  background: var(--os-surface-elevated); color: var(--os-text); box-shadow: var(--os-shadow-xs);
}
.os-dropzone {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
  padding: 18px 14px; text-align: center; background: var(--os-surface-subtle);
  border: 1.5px dashed var(--os-border-strong); border-radius: var(--os-radius-md);
  color: var(--os-text-secondary); cursor: pointer; transition: border-color 120ms ease, background-color 120ms ease;
}
.os-dropzone:hover { border-color: var(--os-emerald-border); background: var(--os-surface-hover); }

.os-stat {
  background: var(--os-surface); border: 1px solid var(--os-border);
  border-radius: var(--os-radius-md); padding: 10px 12px;
}
.os-stat-value {
  font-size: 18px; font-weight: 600; letter-spacing: -0.02em;
  color: var(--os-text); font-variant-numeric: tabular-nums;
}
.os-chip {
  display: inline-flex; align-items: center; gap: 5px; padding: 4px 11px; border-radius: 999px;
  border: 1px solid var(--os-border); background: var(--os-surface-elevated);
  color: var(--os-text-secondary); font-family: inherit; font-size: 11.5px; font-weight: 500; cursor: pointer;
}
.os-chip[aria-pressed="true"], .os-chip.active {
  background: var(--os-emerald-soft); border-color: var(--os-emerald-border); color: var(--os-emerald-text);
}
.os-empty {
  padding: 24px 16px; text-align: center; font-size: 12.5px; color: var(--os-text-muted);
  border: 1px dashed var(--os-border); border-radius: var(--os-radius-md);
}

.os-title { margin: 0; font-size: 15px; font-weight: 600; letter-spacing: -0.015em; color: var(--os-text); }
.os-subtitle { margin: 2px 0 0; font-size: 12.5px; color: var(--os-text-secondary); }
.os-label {
  display: block; margin-bottom: 5px; font-size: 11.5px; font-weight: 500;
  letter-spacing: 0.02em; text-transform: uppercase; color: var(--os-text-secondary);
}
.os-mono {
  font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}

.os-input, .os-textarea, .os-select {
  width: 100%; background: var(--os-input-bg); color: var(--os-text);
  border: 1px solid var(--os-border); border-radius: var(--os-radius-sm);
  padding: 8px 10px; font-family: inherit; font-size: 13px;
  transition: border-color 120ms ease, box-shadow 120ms ease;
}
.os-textarea { min-height: 92px; resize: vertical; }
.os-input:focus, .os-textarea:focus, .os-select:focus {
  outline: none; border-color: var(--os-emerald-border); box-shadow: 0 0 0 2px var(--os-emerald-soft);
}

.os-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 7px 12px;
  font-family: inherit; font-size: 12.5px; font-weight: 500; border-radius: var(--os-radius-sm);
  border: 1px solid var(--os-border-strong); background: var(--os-surface-elevated);
  color: var(--os-text); box-shadow: var(--os-specular); cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease, transform 80ms ease;
}
.os-btn:hover:not(:disabled) { background: var(--os-surface-hover); border-color: var(--os-border-strong); }
.os-btn:active:not(:disabled) { transform: translateY(0.5px); }
.os-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.os-btn-primary { background: var(--os-emerald-soft); border-color: var(--os-emerald-border); color: var(--os-emerald-btn-text); }
.os-btn-primary:hover:not(:disabled) { filter: brightness(1.04); }
.os-btn-secondary { background: transparent; border-color: var(--os-border); color: var(--os-text-secondary); }
.os-btn-master { background: var(--os-amber-soft); border-color: var(--os-amber-border); color: var(--os-amber-btn-text); }
.os-btn-master:hover:not(:disabled) { filter: brightness(1.04); }

.os-badge {
  display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 999px;
  font-size: 11px; font-weight: 500; border: 1px solid var(--os-border);
  background: var(--os-surface-elevated); color: var(--os-text-secondary); font-variant-numeric: tabular-nums;
}
.os-badge-local { background: var(--os-emerald-soft); border-color: var(--os-emerald-border); color: var(--os-emerald-text); }
.os-badge-master { background: var(--os-amber-soft); border-color: var(--os-amber-border); color: var(--os-amber-text); }
.os-badge-danger { background: var(--os-danger-soft); border-color: var(--os-danger-border); color: var(--os-danger-text); }

.os-table { width: 100%; border-collapse: collapse; font-size: 12.5px; font-variant-numeric: tabular-nums; }
.os-table th {
  text-align: left; font-size: 11px; font-weight: 500; text-transform: uppercase;
  letter-spacing: 0.03em; color: var(--os-text-secondary); padding: 8px 10px; border-bottom: 1px solid var(--os-border);
}
.os-table td { padding: 8px 10px; border-bottom: 1px solid var(--os-table-divider); color: var(--os-text); }
.os-table tr:last-child td { border-bottom: none; }
@media (max-width: 600px) {
  body { padding: 10px; }
  .os-grid { grid-template-columns: 1fr; }
  .os-table { display: block; overflow-x: auto; }
}
${GADGET_UI_COMPONENTS_CSS}
`.trim();
