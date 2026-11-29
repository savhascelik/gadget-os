export const GADGET_UI_COMPONENTS_CSS = `
@keyframes os-fade-in {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes os-slide-in-right {
  from { opacity: 0; transform: translateX(18px); }
  to { opacity: 1; transform: translateX(0); }
}
@keyframes os-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
@keyframes os-pulse-dot {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.42; transform: scale(0.86); }
}

.os-anim-in { animation: os-fade-in 180ms cubic-bezier(0.16, 1, 0.3, 1) both; }
.os-tab-panel[hidden] { display: none !important; }
.os-tab-panel:not([hidden]) { animation: os-fade-in 160ms cubic-bezier(0.16, 1, 0.3, 1) both; }

body:has(.os-app-shell) { padding: 0; height: 100vh; overflow: hidden; }
.os-app-shell {
  display: grid; grid-template-columns: 210px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) auto;
  height: 100vh; width: 100%; background: var(--os-bg); overflow: hidden;
}
.os-app-shell.no-sidebar, .os-app-shell:not(:has(> .os-sidebar)) { grid-template-columns: minmax(0, 1fr); }
@media (max-width: 680px) {
  .os-app-shell { grid-template-columns: minmax(0, 1fr); }
  .os-sidebar { display: none; }
}
.os-sidebar {
  background: var(--os-surface-subtle); border-right: 1px solid var(--os-border);
  padding: 12px 10px; display: flex; flex-direction: column; gap: 4px; overflow-y: auto;
}
.os-nav-item {
  display: flex; align-items: center; gap: 8px; width: 100%; border: 1px solid transparent;
  background: transparent; color: var(--os-text-secondary); font-family: inherit;
  font-size: 12.5px; font-weight: 500; padding: 7px 10px; border-radius: var(--os-radius-sm);
  cursor: pointer; text-align: left; transition: background-color 120ms ease, color 120ms ease;
}
.os-nav-item:hover { background: var(--os-surface-hover); color: var(--os-text); }
.os-nav-item.active, .os-nav-item[aria-selected="true"] {
  background: var(--os-surface-elevated); border-color: var(--os-border);
  color: var(--os-text); box-shadow: var(--os-shadow-xs);
}
.os-workbench {
  display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden;
}
.os-workbench-header {
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
  padding: 10px 16px; border-bottom: 1px solid var(--os-border); background: var(--os-surface);
}
.os-scroll-area { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 16px; }
.os-statusbar {
  grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 6px 14px; font-size: 11px; color: var(--os-text-secondary);
  background: var(--os-surface-subtle); border-top: 1px solid var(--os-border);
  font-variant-numeric: tabular-nums;
}

.os-pipeline {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
  padding: 8px 10px; background: var(--os-surface-subtle);
  border: 1px solid var(--os-border); border-radius: var(--os-radius-md);
}
.os-step {
  display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px;
  border-radius: 999px; font-size: 11.5px; font-weight: 500;
  border: 1px solid var(--os-border); background: var(--os-surface); color: var(--os-text-muted);
  transition: all 160ms ease;
}
.os-step-dot {
  width: 7px; height: 7px; border-radius: 999px; background: var(--os-text-muted); flex-shrink: 0;
}
.os-step[data-state="active"], .os-step.active {
  border-color: var(--os-amber-border); background: var(--os-amber-soft); color: var(--os-amber-text);
}
.os-step[data-state="active"] .os-step-dot, .os-step.active .os-step-dot {
  background: var(--os-amber); animation: os-pulse-dot 1.1s ease-in-out infinite;
}
.os-step[data-state="done"], .os-step.done {
  border-color: var(--os-emerald-border); background: var(--os-emerald-soft); color: var(--os-emerald-text);
}
.os-step[data-state="done"] .os-step-dot, .os-step.done .os-step-dot { background: var(--os-emerald); }

.os-progress {
  width: 100%; height: 6px; background: var(--os-surface-subtle);
  border: 1px solid var(--os-border); border-radius: 999px; overflow: hidden;
}
.os-progress-fill {
  height: 100%; width: 0%; background: var(--os-emerald); border-radius: 999px;
  transition: width 220ms cubic-bezier(0.16, 1, 0.3, 1);
}

.os-skeleton {
  border-radius: var(--os-radius-sm); height: 14px; width: 100%;
  background: linear-gradient(90deg, var(--os-surface-subtle) 25%, var(--os-surface-hover) 50%, var(--os-surface-subtle) 75%);
  background-size: 200% 100%; animation: os-shimmer 1.4s linear infinite;
}

.os-switch {
  position: relative; display: inline-flex; width: 34px; height: 19px; flex-shrink: 0;
  border-radius: 999px; border: 1px solid var(--os-border-strong); background: var(--os-surface-subtle);
  cursor: pointer; padding: 0; transition: background-color 140ms ease, border-color 140ms ease;
}
.os-switch::after {
  content: ''; position: absolute; top: 2px; left: 2px; width: 13px; height: 13px;
  border-radius: 999px; background: var(--os-text-secondary); transition: transform 140ms ease, background-color 140ms ease;
}
.os-switch[aria-checked="true"], .os-switch.active {
  background: var(--os-emerald-soft); border-color: var(--os-emerald-border);
}
.os-switch[aria-checked="true"]::after, .os-switch.active::after {
  transform: translateX(15px); background: var(--os-emerald);
}

.os-kanban {
  display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); align-items: start;
}
.os-lane {
  background: var(--os-surface-subtle); border: 1px solid var(--os-border);
  border-radius: var(--os-radius-md); padding: 10px; display: flex; flex-direction: column; gap: 8px; min-height: 160px;
}
.os-kanban-card {
  background: var(--os-surface-elevated); border: 1px solid var(--os-border);
  border-radius: var(--os-radius-sm); padding: 9px 10px; box-shadow: var(--os-shadow-xs);
  animation: os-fade-in 160ms ease both;
}

.os-sheet-backdrop {
  position: fixed; inset: 0; z-index: 40; background: rgba(0, 0, 0, 0.48);
  display: flex; justify-content: flex-end; backdrop-filter: blur(2px);
}
.os-sheet-backdrop[hidden] { display: none !important; }
.os-sheet {
  width: min(400px, 92vw); height: 100%; background: var(--os-surface);
  border-left: 1px solid var(--os-border-strong); padding: 16px; overflow-y: auto;
  box-shadow: var(--os-shadow-sm); animation: os-slide-in-right 180ms cubic-bezier(0.16, 1, 0.3, 1) both;
}

.os-kbd {
  display: inline-flex; align-items: center; padding: 1px 5px; font-size: 10.5px;
  font-family: 'JetBrains Mono', ui-monospace, monospace; border-radius: 4px;
  border: 1px solid var(--os-border-strong); background: var(--os-surface-subtle); color: var(--os-text-secondary);
}
.os-divider { height: 1px; width: 100%; background: var(--os-border); border: 0; margin: 8px 0; }

.os-toast-region {
  position: fixed; right: 14px; bottom: 14px; z-index: 60;
  display: flex; flex-direction: column; gap: 8px; pointer-events: none; max-width: 320px;
}
.os-toast {
  pointer-events: auto; display: flex; align-items: center; gap: 8px;
  padding: 9px 12px; border-radius: var(--os-radius-sm); font-size: 12px; font-weight: 500;
  background: var(--os-surface-elevated); border: 1px solid var(--os-border-strong);
  color: var(--os-text); box-shadow: var(--os-shadow-sm); animation: os-fade-in 150ms ease both;
}
.os-toast[data-variant="success"] { border-color: var(--os-emerald-border); color: var(--os-emerald-text); }
.os-toast[data-variant="warn"] { border-color: var(--os-amber-border); color: var(--os-amber-text); }
.os-toast[data-variant="error"] { border-color: var(--os-danger-border); color: var(--os-danger-text); }

[data-os-telemetry] {
  font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px;
  font-variant-numeric: tabular-nums; color: var(--os-text-secondary);
}
[data-os-telemetry][data-os-source="on_device"] { color: var(--os-emerald-text); }
[data-os-telemetry][data-os-source="cloud"] { color: var(--os-amber-text); }

.os-board-grid {
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px;
  width: min(100%, 340px); aspect-ratio: 1 / 1; margin: 0 auto;
}
.os-board-cell {
  display: flex; align-items: center; justify-content: center;
  font-size: clamp(24px, 6vw, 38px); font-weight: 700; border-radius: var(--os-radius-md);
  border: 1px solid var(--os-border-strong); background: var(--os-surface-elevated);
  color: var(--os-text); cursor: pointer; transition: background-color 120ms ease, border-color 120ms ease, transform 80ms ease;
}
.os-board-cell:hover:not(:disabled) { background: var(--os-surface-hover); border-color: var(--os-emerald-border); }
.os-board-cell:active:not(:disabled) { transform: scale(0.98); }

.os-duel-bar {
  display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); width: 100%;
}
.os-agent-card {
  display: flex; flex-direction: column; gap: 6px; padding: 10px 12px;
  background: var(--os-surface); border: 1px solid var(--os-border); border-radius: var(--os-radius-md);
  transition: border-color 150ms ease, background-color 150ms ease;
}
.os-agent-card[data-active="true"], .os-agent-card.active {
  border-color: var(--os-emerald-border); background: var(--os-emerald-soft);
}
.os-agent-role {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  font-size: 11.5px; font-weight: 600; color: var(--os-text);
}
.os-agent-thought {
  font-size: 12px; line-height: 1.45; color: var(--os-text-secondary);
  min-height: 20px; word-break: break-word;
}
`.trim();
