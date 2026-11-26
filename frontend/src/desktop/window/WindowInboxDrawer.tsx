import React from 'react';
import { ArrowRight, Check, Clock, Inbox, Sparkles, X, Zap } from 'lucide-react';
import type { GadgetSchemaField } from '../../ai/gadgetSpec';
import type { DesktopGadgetRecord } from '../../api/backendClient';
import type { OsThemeMode } from '../../config/env';
import type { ProducedGadgetOutput } from '../../runtime';
import type { InboxMessageItem, OutboxSentReceipt } from '../hooks/useGadgetInbox';
import { formatHumanPayloadPreview, formatRelativeMessageAge, isInboxItemStale } from '../inboxLifecycle';
import { WindowOutboxBar } from './WindowOutboxBar';

export interface WindowInboxDrawerProps {
  record: DesktopGadgetRecord;
  installedGadgets: DesktopGadgetRecord[];
  theme: OsThemeMode;
  items: InboxMessageItem[];
  nowMs?: number;
  effectiveSchema: GadgetSchemaField[];
  autoProcess: boolean;
  pendingCount: number;
  staleCount?: number;
  freshPendingCount?: number;
  latestProducedOutput?: ProducedGadgetOutput | null;
  autoForwardTargetId?: string | null;
  lastSentReceipt?: OutboxSentReceipt | null;
  onToggleAutoProcess: (next: boolean) => void;
  onAcceptItem: (id: string) => Promise<void>;
  onAcceptAll: () => Promise<void>;
  onDismissItem: (id: string) => void;
  onDismissStale?: () => void;
  onClearResolved: () => void;
  onChangeAutoForwardTarget?: (targetGadgetId: string | null) => void;
  onSendLatestOutput?: (targetGadgetId: string | null, targetLabel?: string) => void;
  onSendOutbox: (rawInput: string, targetGadgetId: string | null, topic?: string, targetLabel?: string) => void;
}

export const WindowInboxDrawer: React.FC<WindowInboxDrawerProps> = (props) => {
  const {
    record, installedGadgets, theme, items, effectiveSchema, autoProcess, pendingCount,
    nowMs = Date.now(), staleCount = 0, freshPendingCount = Math.max(0, pendingCount - staleCount),
    latestProducedOutput = null, autoForwardTargetId = null, lastSentReceipt = null,
    onToggleAutoProcess, onAcceptItem, onAcceptAll, onDismissItem, onDismissStale,
    onClearResolved, onChangeAutoForwardTarget, onSendLatestOutput, onSendOutbox,
  } = props;

  const isLight = theme === 'light';
  const visibleItems = items.filter((it) => it.status !== 'dismissed');
  const hasResolved = visibleItems.some((it) => it.status === 'delivered' || it.status === 'error');
  const schemaSummary =
    effectiveSchema.length > 0 ? effectiveSchema.map((f) => f.name).join(', ') : 'unconstrained JSON';

  const modeBtnCls = autoProcess
    ? isLight ? 'border-emerald-600/40 bg-emerald-600/12 text-[#059669]' : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
    : isLight ? 'border-amber-600/35 bg-amber-500/12 text-[#B45309]' : 'border-amber-500/35 bg-amber-500/15 text-amber-200';

  return (
    <section
      data-testid={`inbox-drawer-${record.slug}`}
      aria-label={`${record.title} Inbox Drawer`}
      className={`flex max-h-64 shrink-0 flex-col gap-2.5 overflow-y-auto border-b px-3.5 py-2.5 text-xs ${
        isLight ? 'border-slate-900/10 bg-slate-50/95 text-[#0F172A]' : 'border-white/[0.08] bg-[#141821]/98 text-zinc-100'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Inbox size={13} strokeWidth={1.5} className={isLight ? 'text-[#059669]' : 'text-emerald-400'} />
          <span className="font-semibold">Inter-App Messenger</span>
          <span
            className={`truncate rounded border px-1.5 py-0.5 font-mono text-[10.5px] ${
              isLight ? 'border-slate-900/10 bg-white text-slate-600' : 'border-white/10 bg-white/[0.03] text-zinc-400'
            }`}
          >
            Accepts: {schemaSummary}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid={`inbox-mode-toggle-${record.slug}`}
            aria-pressed={autoProcess}
            onClick={() => onToggleAutoProcess(!autoProcess)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${modeBtnCls}`}
          >
            {autoProcess ? <Zap size={11} strokeWidth={1.5} /> : <Clock size={11} strokeWidth={1.5} />}
            <span>{autoProcess ? 'Auto-Process ON' : 'Hold for Approval'}</span>
          </button>

          {freshPendingCount > 0 && (
            <button
              type="button"
              data-testid={`inbox-accept-all-${record.slug}`}
              onClick={() => void onAcceptAll()}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2 py-1 text-[11px] font-semibold text-[#06130E] transition hover:bg-emerald-400"
            >
              <Check size={11} strokeWidth={1.5} />
              <span>Accept All ({freshPendingCount})</span>
            </button>
          )}

          {staleCount > 0 && onDismissStale && (
            <button
              type="button"
              data-testid={`inbox-clear-stale-${record.slug}`}
              onClick={onDismissStale}
              className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                isLight
                  ? 'border-amber-600/35 bg-amber-50 text-[#B45309] hover:bg-amber-100'
                  : 'border-amber-500/35 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20'
              }`}
            >
              Clear Stale ({staleCount})
            </button>
          )}

          {hasResolved && (
            <button
              type="button"
              onClick={onClearResolved}
              className={`rounded-md border px-2 py-1 text-[11px] transition ${
                isLight ? 'border-slate-900/12 bg-white text-slate-600 hover:bg-slate-100' : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Clear History
            </button>
          )}
        </div>
      </div>

      <WindowOutboxBar
        record={record} installedGadgets={installedGadgets} theme={theme}
        latestProducedOutput={latestProducedOutput} autoForwardTargetId={autoForwardTargetId} lastSentReceipt={lastSentReceipt}
        onChangeAutoForwardTarget={onChangeAutoForwardTarget ?? (() => undefined)}
        onSendLatestOutput={onSendLatestOutput ?? (() => undefined)} onSendOutbox={onSendOutbox}
      />

      {visibleItems.length === 0 ? (
        <div className={`rounded-md border px-3 py-2 text-[11.5px] ${isLight ? 'border-slate-900/8 bg-white text-slate-500' : 'border-white/[0.06] bg-[#0E1117]/80 text-zinc-400'}`}>
          No incoming messages yet. Messages sent from other apps appear here and translate automatically at $0.00.
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {visibleItems.map((item) => {
            const age = formatRelativeMessageAge(item.timestamp, nowMs);
            const stale = isInboxItemStale(item, nowMs);
            const pendingPillCls = stale
              ? isLight ? 'border-amber-600/35 bg-amber-50 text-[#B45309]' : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
              : isLight ? 'border-sky-600/30 bg-sky-50 text-sky-700' : 'border-sky-400/35 bg-sky-400/12 text-sky-200';

            return (
              <div
                key={item.id}
                data-testid={`inbox-item-${item.id}`}
                className={`flex flex-col gap-1.5 rounded-md border p-2 ${
                  isLight ? 'border-slate-900/10 bg-white' : 'border-white/[0.08] bg-[#0E1117]/90'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold">{item.senderTitle}</span>
                    <span className="rounded border border-current/20 px-1.5 py-0.2 font-mono text-[10px] opacity-75">{item.topic}</span>
                    {(item.repeatCount ?? 1) > 1 && (
                      <span data-testid={`inbox-repeat-${item.id}`} className="rounded-full border border-current/25 px-1.5 py-0.2 font-mono text-[10px] font-semibold">
                        ×{item.repeatCount}
                      </span>
                    )}
                    {(item.coalescedCount ?? 1) > 1 && (
                      <span data-testid={`inbox-coalesced-${item.id}`} className="rounded-full border border-sky-400/35 bg-sky-400/10 px-1.5 py-0.2 font-mono text-[10px] text-sky-300">
                        {item.coalescedCount} updates merged
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.status === 'pending' && (
                      <>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${pendingPillCls}`}>
                          {stale ? `Stale · ${age}` : `Unread · ${age}`}
                        </span>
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
                      <span className="font-mono text-[10.5px] text-emerald-400">Translating ($0.00)...</span>
                    )}
                    {item.status === 'delivered' && (
                      <>
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <Check size={10} strokeWidth={1.8} />
                          <span>Delivered</span>
                        </span>
                        <span
                          data-testid={`inbox-badge-${item.id}`}
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                            isLight ? 'border-emerald-600/30 bg-emerald-600/10 text-[#059669]' : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
                          }`}
                        >
                          {item.adaptationMode === 'direct_match' ? 'Direct Match · 0ms' : `Adapted by Nano · $0.00 · ${item.latencyMs ?? 0}ms`}
                        </span>
                      </>
                    )}
                    {item.status === 'error' && (
                      <span className="font-mono text-[10.5px] text-red-400">{item.errorMessage ?? 'Adaptation failed'}</span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] opacity-90">
                  <span className="truncate">{formatHumanPayloadPreview(item.rawPayload)}</span>
                  {item.adaptedPayload && item.adaptationMode === 'nano_adapted' && (
                    <>
                      <ArrowRight size={11} strokeWidth={1.5} className="shrink-0 text-emerald-400" />
                      <span className="truncate text-emerald-400">{formatHumanPayloadPreview(item.adaptedPayload)}</span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
