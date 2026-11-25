import React, { useState } from 'react';
import { ArrowRight, Check, Clock, Inbox, Send, Sparkles, X, Zap } from 'lucide-react';
import type { GadgetSchemaField } from '../../ai/gadgetSpec';
import type { DesktopGadgetRecord } from '../../api/backendClient';
import type { OsThemeMode } from '../../config/env';
import type { InboxMessageItem } from '../hooks/useGadgetInbox';

export interface WindowInboxDrawerProps {
  record: DesktopGadgetRecord;
  installedGadgets: DesktopGadgetRecord[];
  theme: OsThemeMode;
  items: InboxMessageItem[];
  effectiveSchema: GadgetSchemaField[];
  autoProcess: boolean;
  pendingCount: number;
  onToggleAutoProcess: (next: boolean) => void;
  onAcceptItem: (id: string) => Promise<void>;
  onAcceptAll: () => Promise<void>;
  onDismissItem: (id: string) => void;
  onClearResolved: () => void;
  onSendOutbox: (rawInput: string, targetGadgetId: string | null) => void;
}

function compactPreview(val: unknown): string {
  const raw = typeof val === 'string' ? val : JSON.stringify(val);
  if (!raw) return '{}';
  return raw.length > 140 ? `${raw.slice(0, 137)}...` : raw;
}

export const WindowInboxDrawer: React.FC<WindowInboxDrawerProps> = ({
  record,
  installedGadgets,
  theme,
  items,
  effectiveSchema,
  autoProcess,
  pendingCount,
  onToggleAutoProcess,
  onAcceptItem,
  onAcceptAll,
  onDismissItem,
  onClearResolved,
  onSendOutbox,
}) => {
  const isLight = theme === 'light';
  const [outboxTarget, setOutboxTarget] = useState<string>('');
  const [outboxDraft, setOutboxDraft] = useState<string>('');

  const peerGadgets = installedGadgets.filter((g) => g.id !== record.id);
  const visibleItems = items.filter((it) => it.status !== 'dismissed');
  const hasResolved = visibleItems.some((it) => it.status === 'delivered' || it.status === 'error');
  const schemaSummary = effectiveSchema.map((f) => f.name).join(', ');

  const handleOutboxSubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!outboxDraft.trim()) return;
    onSendOutbox(outboxDraft, outboxTarget || null);
    setOutboxDraft('');
  };

  return (
    <section
      data-testid={`inbox-drawer-${record.slug}`}
      aria-label={`${record.title} Inbox Drawer`}
      className={`flex max-h-64 shrink-0 flex-col gap-2.5 overflow-y-auto border-b px-3.5 py-2.5 text-xs ${
        isLight
          ? 'border-slate-900/10 bg-slate-50/95 text-[#0F172A]'
          : 'border-white/[0.08] bg-[#141821]/98 text-zinc-100'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Inbox size={13} strokeWidth={1.5} className={isLight ? 'text-[#059669]' : 'text-emerald-400'} />
          <span className="font-semibold">Inter-App Inbox</span>
          <span
            className={`truncate rounded border px-1.5 py-0.5 font-mono text-[10.5px] ${
              isLight
                ? 'border-slate-900/10 bg-white text-slate-600'
                : 'border-white/10 bg-white/[0.03] text-zinc-400'
            }`}
          >
            Target Schema: {schemaSummary}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid={`inbox-mode-toggle-${record.slug}`}
            aria-pressed={autoProcess}
            onClick={() => onToggleAutoProcess(!autoProcess)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
              autoProcess
                ? isLight
                  ? 'border-emerald-600/40 bg-emerald-600/12 text-[#059669]'
                  : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                : isLight
                  ? 'border-amber-600/35 bg-amber-500/12 text-[#B45309]'
                  : 'border-amber-500/35 bg-amber-500/15 text-amber-200'
            }`}
          >
            {autoProcess ? <Zap size={11} strokeWidth={1.5} /> : <Clock size={11} strokeWidth={1.5} />}
            <span>{autoProcess ? 'Auto-Process ON' : 'Hold for Approval'}</span>
          </button>

          {pendingCount > 0 && (
            <button
              type="button"
              data-testid={`inbox-accept-all-${record.slug}`}
              onClick={() => void onAcceptAll()}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2 py-1 text-[11px] font-semibold text-[#06130E] transition hover:bg-emerald-400"
            >
              <Check size={11} strokeWidth={1.5} />
              <span>Accept All ({pendingCount})</span>
            </button>
          )}

          {hasResolved && (
            <button
              type="button"
              onClick={onClearResolved}
              className={`rounded-md border px-2 py-1 text-[11px] transition ${
                isLight
                  ? 'border-slate-900/12 bg-white text-slate-600 hover:bg-slate-100'
                  : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Clear History
            </button>
          )}
        </div>
      </div>

      <form
        onSubmit={handleOutboxSubmit}
        data-testid={`outbox-compose-${record.slug}`}
        className="flex items-center gap-1.5"
      >
        <select
          aria-label="Outbox Target Gadget"
          data-testid={`outbox-target-${record.slug}`}
          value={outboxTarget}
          onChange={(e) => setOutboxTarget(e.target.value)}
          className={`h-7 rounded-md border px-2 text-[11px] outline-none ${
            isLight
              ? 'border-slate-900/15 bg-white text-slate-800'
              : 'border-white/10 bg-[#0E1117] text-zinc-200'
          }`}
        >
          <option value="">Broadcast to All Open Apps</option>
          {peerGadgets.map((peer) => (
            <option key={peer.id} value={peer.id}>
              To: {peer.title}
            </option>
          ))}
        </select>
        <input
          type="text"
          aria-label="Outbox Payload"
          data-testid={`outbox-payload-${record.slug}`}
          value={outboxDraft}
          onChange={(e) => setOutboxDraft(e.target.value)}
          placeholder='Send JSON or message via Outbox (e.g. {"task":"Review Q4 budget"})...'
          className={`h-7 min-w-0 flex-1 rounded-md border px-2.5 font-mono text-[11px] outline-none ${
            isLight
              ? 'border-slate-900/15 bg-white text-slate-900 placeholder:text-slate-400'
              : 'border-white/10 bg-[#0E1117] text-zinc-100 placeholder:text-zinc-500'
          }`}
        />
        <button
          type="submit"
          data-testid={`outbox-send-btn-${record.slug}`}
          className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium transition ${
            isLight
              ? 'border-slate-900/15 bg-white text-slate-800 hover:bg-slate-100'
              : 'border-white/12 bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1]'
          }`}
        >
          <Send size={11} strokeWidth={1.5} />
          <span>Send</span>
        </button>
      </form>

      {visibleItems.length === 0 ? (
        <div
          className={`rounded-md border px-3 py-2 text-[11.5px] ${
            isLight
              ? 'border-slate-900/8 bg-white text-slate-500'
              : 'border-white/[0.06] bg-[#0E1117]/80 text-zinc-400'
          }`}
        >
          No incoming messages yet. Cross-app messages are held here for inspection or adapted automatically at $0.00 via Local Gemini Nano.
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {visibleItems.map((item) => (
            <div
              key={item.id}
              data-testid={`inbox-item-${item.id}`}
              className={`flex flex-col gap-1.5 rounded-md border p-2 ${
                isLight
                  ? 'border-slate-900/10 bg-white'
                  : 'border-white/[0.08] bg-[#0E1117]/90'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold">{item.senderTitle}</span>
                  <span className="rounded border border-current/20 px-1.5 py-0.2 font-mono text-[10px] opacity-75">
                    {item.topic}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {item.status === 'pending' && (
                    <>
                      <button
                        type="button"
                        data-testid={`inbox-accept-btn-${item.id}`}
                        onClick={() => void onAcceptItem(item.id)}
                        className="inline-flex items-center gap-1 rounded bg-emerald-500 px-2 py-0.5 text-[11px] font-semibold text-[#06130E] transition hover:bg-emerald-400"
                      >
                        <Sparkles size={11} strokeWidth={1.5} />
                        <span>Accept &amp; Adapt</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`inbox-dismiss-btn-${item.id}`}
                        aria-label="Dismiss message"
                        onClick={() => onDismissItem(item.id)}
                        className="rounded border border-current/15 p-0.5 opacity-70 hover:opacity-100"
                      >
                        <X size={12} strokeWidth={1.5} />
                      </button>
                    </>
                  )}
                  {item.status === 'adapting' && (
                    <span className="font-mono text-[10.5px] text-emerald-400">
                      Adapting Schema ($0.00)...
                    </span>
                  )}
                  {item.status === 'delivered' && (
                    <span
                      data-testid={`inbox-badge-${item.id}`}
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                        isLight
                          ? 'border-emerald-600/30 bg-emerald-600/10 text-[#059669]'
                          : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
                      }`}
                    >
                      {item.adaptationMode === 'direct_match'
                        ? 'Direct Match · 0ms'
                        : `Adapted by Nano · $0.00 · ${item.latencyMs ?? 0}ms`}
                    </span>
                  )}
                  {item.status === 'error' && (
                    <span className="font-mono text-[10.5px] text-red-400">
                      {item.errorMessage ?? 'Adaptation failed'}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] opacity-85">
                <span className="truncate">{compactPreview(item.rawPayload)}</span>
                {item.adaptedPayload && item.adaptationMode === 'nano_adapted' && (
                  <>
                    <ArrowRight size={11} strokeWidth={1.5} className="shrink-0 text-emerald-400" />
                    <span className="truncate text-emerald-400">
                      {compactPreview(item.adaptedPayload)}
                    </span>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
