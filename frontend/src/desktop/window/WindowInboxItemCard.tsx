import React from 'react';
import { ArrowRight, Check, Sparkles, X } from 'lucide-react';
import type { OsThemeMode } from '../../config/env';
import type { InboxMessageItem } from '../hooks/useGadgetInbox';
import {
  formatHumanPayloadPreview,
  formatRelativeMessageAge,
  isInboxItemStale,
} from '../inboxLifecycle';

export interface WindowInboxItemCardProps {
  item: InboxMessageItem;
  nowMs: number;
  theme: OsThemeMode;
  onAcceptItem: (id: string) => Promise<void>;
  onDismissItem: (id: string) => void;
}

export const WindowInboxItemCard: React.FC<WindowInboxItemCardProps> = ({
  item,
  nowMs,
  theme,
  onAcceptItem,
  onDismissItem,
}) => {
  const isLight = theme === 'light';
  const age = formatRelativeMessageAge(item.timestamp, nowMs);
  const stale = isInboxItemStale(item, nowMs);
  const pendingPillCls = stale
    ? isLight
      ? 'border-amber-600/35 bg-amber-50 text-[#B45309]'
      : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
    : isLight
      ? 'border-sky-600/30 bg-sky-50 text-sky-700'
      : 'border-sky-400/35 bg-sky-400/12 text-sky-200';

  return (
    <div
      data-testid={`inbox-item-${item.id}`}
      className={`flex flex-col gap-1.5 rounded-md border p-2 ${
        isLight ? 'border-slate-900/10 bg-white' : 'border-white/[0.08] bg-[#0E1117]/90'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold">{item.senderTitle}</span>
          <span className="rounded border border-current/20 px-1.5 py-0.2 font-mono text-[10px] opacity-75">
            {item.topic}
          </span>
          {(item.repeatCount ?? 1) > 1 && (
            <span
              data-testid={`inbox-repeat-${item.id}`}
              className="rounded-full border border-current/25 px-1.5 py-0.2 font-mono text-[10px] font-semibold"
            >
              ×{item.repeatCount}
            </span>
          )}
          {(item.coalescedCount ?? 1) > 1 && (
            <span
              data-testid={`inbox-coalesced-${item.id}`}
              className="rounded-full border border-sky-400/35 bg-sky-400/10 px-1.5 py-0.2 font-mono text-[10px] text-sky-300"
            >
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
                  isLight
                    ? 'border-emerald-600/30 bg-emerald-600/10 text-[#059669]'
                    : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
                }`}
              >
                {item.adaptationMode === 'direct_match'
                  ? 'Direct Match · 0ms'
                  : `Adapted by Nano · $0.00 · ${item.latencyMs ?? 0}ms`}
              </span>
            </>
          )}
          {item.status === 'error' && (
            <span className="font-mono text-[10.5px] text-red-400">
              {item.errorMessage ?? 'Adaptation failed'}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-[11px] opacity-90">
        <span className="truncate">{formatHumanPayloadPreview(item.rawPayload)}</span>
        {item.adaptedPayload && item.adaptationMode === 'nano_adapted' && (
          <>
            <ArrowRight size={11} strokeWidth={1.5} className="shrink-0 text-emerald-400" />
            <span className="truncate text-emerald-400">
              {formatHumanPayloadPreview(item.adaptedPayload)}
            </span>
          </>
        )}
      </div>
    </div>
  );
};
