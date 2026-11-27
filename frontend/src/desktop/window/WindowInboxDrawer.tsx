import React, { useEffect } from 'react';
import { Check, Clock, Inbox, X, Zap } from 'lucide-react';
import type { GadgetSchemaField } from '../../ai/gadgetSpec';
import type { DesktopGadgetRecord } from '../../api/backendClient';
import type { OsThemeMode } from '../../config/env';
import type { ProducedGadgetOutput } from '../../runtime';
import type { InboxMessageItem, OutboxSentReceipt } from '../hooks/useGadgetInbox';
import { WindowInboxItemCard } from './WindowInboxItemCard';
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
  overlayMode?: 'window' | 'viewport';
  onClose?: () => void;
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
    overlayMode = 'window', onClose, onToggleAutoProcess, onAcceptItem, onAcceptAll,
    onDismissItem, onDismissStale, onClearResolved, onChangeAutoForwardTarget,
    onSendLatestOutput, onSendOutbox,
  } = props;

  useEffect(() => {
    if (!onClose || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const isLight = theme === 'light';
  const visibleItems = items.filter((it) => it.status !== 'dismissed');
  const hasResolved = visibleItems.some((it) => it.status === 'delivered' || it.status === 'error');
  const schemaSummary =
    effectiveSchema.length > 0 ? effectiveSchema.map((f) => f.name).join(', ') : 'unconstrained JSON';

  const modeBtnCls = autoProcess
    ? isLight ? 'border-emerald-600/40 bg-emerald-600/12 text-[#059669]' : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
    : isLight ? 'border-amber-600/35 bg-amber-500/12 text-[#B45309]' : 'border-amber-500/35 bg-amber-500/15 text-amber-200';

  const backdropCls =
    overlayMode === 'viewport'
      ? 'fixed inset-x-0 bottom-0 top-10 z-50 flex items-start justify-end bg-black/45 p-3 backdrop-blur-[2px]'
      : 'absolute inset-x-0 bottom-0 top-9 z-40 flex items-start justify-end bg-black/40 p-3 backdrop-blur-[2px]';

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
      className={backdropCls}
    >
      <section
        role="dialog"
        aria-modal="true"
        data-testid={`inbox-drawer-${record.slug}`}
        aria-label={`${record.title} Inbox Drawer`}
        className={`flex max-h-full w-full max-w-xl flex-col gap-2.5 overflow-y-auto rounded-xl border px-3.5 py-3 text-xs shadow-2xl ${
          isLight ? 'border-slate-900/15 bg-white text-[#0F172A]' : 'border-white/[0.12] bg-[#141821] text-zinc-100'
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
                  isLight ? 'border-amber-600/35 bg-amber-50 text-[#B45309] hover:bg-amber-100' : 'border-amber-500/35 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20'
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

            {onClose && (
              <button
                type="button"
                aria-label="Close Messenger"
                data-testid={`inbox-close-${record.slug}`}
                onClick={onClose}
                className={`inline-flex h-6 w-6 items-center justify-center rounded-md border transition ${
                  isLight ? 'border-slate-900/12 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900' : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-white/10 hover:text-zinc-100'
                }`}
              >
                <X size={13} strokeWidth={1.6} />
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
            {visibleItems.map((item) => (
              <WindowInboxItemCard
                key={item.id}
                item={item}
                nowMs={nowMs}
                theme={theme}
                onAcceptItem={onAcceptItem}
                onDismissItem={onDismissItem}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
