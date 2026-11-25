import React, { useEffect, useState } from 'react';
import { Check, Repeat, Send, Sparkles } from 'lucide-react';
import type { DesktopGadgetRecord } from '../../api/backendClient';
import type { OsThemeMode } from '../../config/env';
import type { ProducedGadgetOutput } from '../../runtime';
import type { OutboxSentReceipt } from '../hooks/useGadgetInbox';
import { formatHumanPayloadPreview } from '../inboxLifecycle';

export interface WindowOutboxBarProps {
  record: DesktopGadgetRecord;
  installedGadgets: DesktopGadgetRecord[];
  theme: OsThemeMode;
  latestProducedOutput?: ProducedGadgetOutput | null;
  autoForwardTargetId: string | null;
  lastSentReceipt: OutboxSentReceipt | null;
  onChangeAutoForwardTarget: (targetGadgetId: string | null) => void;
  onSendLatestOutput: (targetGadgetId: string | null, targetLabel?: string) => void;
  onSendOutbox: (rawInput: string, targetGadgetId: string | null, topic?: string, targetLabel?: string) => void;
}

export const WindowOutboxBar: React.FC<WindowOutboxBarProps> = ({
  record,
  installedGadgets,
  theme,
  latestProducedOutput = null,
  autoForwardTargetId,
  lastSentReceipt,
  onChangeAutoForwardTarget,
  onSendLatestOutput,
  onSendOutbox,
}) => {
  const isLight = theme === 'light';
  const [outboxTarget, setOutboxTarget] = useState<string>(autoForwardTargetId ?? '');
  const [outboxDraft, setOutboxDraft] = useState<string>('');

  useEffect(() => {
    if (autoForwardTargetId) {
      setOutboxTarget(autoForwardTargetId);
    }
  }, [autoForwardTargetId]);

  const peerGadgets = installedGadgets.filter((g) => g.id !== record.id);
  const openPeers = peerGadgets.filter((g) => g.windowState?.isOpen);
  const closedPeers = peerGadgets.filter((g) => !g.windowState?.isOpen);

  const selectedPeer = peerGadgets.find((g) => g.id === outboxTarget);
  const selectedLabel = selectedPeer?.title ?? 'All Open Apps';
  const isAutoForwardActive = Boolean(outboxTarget && autoForwardTargetId === outboxTarget);

  const handleOutboxSubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!outboxDraft.trim()) return;
    onSendOutbox(outboxDraft, outboxTarget || null, 'inbox.message', selectedLabel);
    setOutboxDraft('');
  };

  return (
    <div className="flex flex-col gap-2">
      {latestProducedOutput && (
        <div
          data-testid={`outbox-latest-card-${record.slug}`}
          className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-2.5 py-2 ${
            isLight
              ? 'border-emerald-600/30 bg-emerald-50/80 text-slate-900'
              : 'border-emerald-500/30 bg-emerald-500/[0.08] text-zinc-100'
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold">
              <Sparkles size={11} strokeWidth={1.6} className="shrink-0 text-emerald-400" />
              <span>Ready to Send</span>
              <span className="truncate font-normal opacity-75">· {latestProducedOutput.taskLabel}</span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[10.5px] opacity-85">
              {formatHumanPayloadPreview(latestProducedOutput.payload)}
            </div>
          </div>

          <button
            type="button"
            data-testid={`outbox-send-latest-${record.slug}`}
            onClick={() => onSendLatestOutput(outboxTarget || null, selectedLabel)}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-emerald-500 px-2.5 text-[11px] font-semibold text-[#06130E] transition hover:bg-emerald-400"
          >
            <Send size={11} strokeWidth={1.6} />
            <span>Send Result</span>
          </button>
        </div>
      )}

      <form
        onSubmit={handleOutboxSubmit}
        data-testid={`outbox-compose-${record.slug}`}
        className="flex flex-wrap items-center gap-1.5"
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
          {openPeers.map((peer) => (
            <option key={peer.id} value={peer.id}>
              To: {peer.title} (Open)
            </option>
          ))}
          {closedPeers.map((peer) => (
            <option key={peer.id} value={peer.id}>
              To: {peer.title}
            </option>
          ))}
          <option value="">Broadcast to All Open Apps</option>
        </select>

        {outboxTarget !== '' && (
          <button
            type="button"
            data-testid={`outbox-autoforward-toggle-${record.slug}`}
            aria-pressed={isAutoForwardActive}
            onClick={() => onChangeAutoForwardTarget(isAutoForwardActive ? null : outboxTarget)}
            className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition ${
              isAutoForwardActive
                ? isLight
                  ? 'border-emerald-600/45 bg-emerald-600/12 text-[#059669]'
                  : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                : isLight
                  ? 'border-slate-900/15 bg-white text-slate-700 hover:bg-slate-100'
                  : 'border-white/12 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.09]'
            }`}
          >
            <Repeat size={11} strokeWidth={1.5} />
            <span>{isAutoForwardActive ? 'Auto-Forward ON' : 'Auto-Forward'}</span>
          </button>
        )}

        <input
          type="text"
          aria-label="Outbox Payload"
          data-testid={`outbox-payload-${record.slug}`}
          value={outboxDraft}
          onChange={(e) => setOutboxDraft(e.target.value)}
          placeholder="Write a note or JSON to send..."
          className={`h-7 min-w-[140px] flex-1 rounded-md border px-2.5 text-[11px] outline-none ${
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

        {lastSentReceipt && (
          <span
            data-testid={`outbox-sent-receipt-${record.slug}`}
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
              isLight
                ? 'border-emerald-600/30 bg-emerald-600/10 text-[#059669]'
                : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
            }`}
          >
            <Check size={11} strokeWidth={1.8} />
            <span>Sent to {lastSentReceipt.targetLabel}</span>
          </span>
        )}
      </form>
    </div>
  );
};
