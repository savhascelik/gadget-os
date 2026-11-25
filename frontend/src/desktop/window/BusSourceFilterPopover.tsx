import React, { useState } from 'react';
import { Check, Radio } from 'lucide-react';
import type { DesktopGadgetRecord } from '../../api/backendClient';
import type { OsThemeMode } from '../../config/env';

export interface BusSourceFilterPopoverProps {
  currentGadget: DesktopGadgetRecord;
  installedGadgets: DesktopGadgetRecord[];
  pinnedSourceId: string | null;
  theme: OsThemeMode;
  actionBtnClasses: string;
  onSelectSource: (sourceGadgetId: string | null) => void;
}

export const BusSourceFilterPopover: React.FC<BusSourceFilterPopoverProps> = ({
  currentGadget,
  installedGadgets,
  pinnedSourceId,
  theme,
  actionBtnClasses,
  onSelectSource,
}) => {
  const isLight = theme === 'light';
  const [open, setOpen] = useState(false);

  const peerGadgets = installedGadgets.filter((g) => g.id !== currentGadget.id);
  const pinnedRecord = pinnedSourceId
    ? installedGadgets.find((g) => g.id === pinnedSourceId) ?? null
    : null;

  return (
    <div className="relative" data-no-drag="true">
      <button
        type="button"
        data-testid={`bus-source-filter-${currentGadget.slug}`}
        aria-expanded={open}
        title="Filter incoming os.bus events by sender Gadget"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[11px] transition ${
          pinnedRecord
            ? isLight
              ? 'border-emerald-600/40 bg-emerald-600/12 text-[#059669]'
              : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
            : actionBtnClasses
        }`}
      >
        <Radio size={11} strokeWidth={1.5} />
        <span className="hidden max-w-[100px] truncate xl:inline">
          {pinnedRecord ? `Pin: ${pinnedRecord.title}` : 'All Sources'}
        </span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Bus Source Filter Options"
          className={`absolute right-0 top-7 z-40 w-56 rounded-lg border p-1.5 text-xs shadow-xl ${
            isLight
              ? 'border-slate-900/12 bg-white text-[#0F172A]'
              : 'border-white/12 bg-[#151821] text-zinc-100'
          }`}
        >
          <div
            className={`px-2 py-1 font-mono text-[10px] uppercase tracking-wider ${
              isLight ? 'text-[#475569]' : 'text-zinc-400'
            }`}
          >
            os.bus Sender Filter
          </div>

          <button
            type="button"
            role="menuitem"
            data-testid={`bus-source-option-all-${currentGadget.slug}`}
            onClick={() => {
              onSelectSource(null);
              setOpen(false);
            }}
            className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[11.5px] ${
              !pinnedSourceId
                ? isLight
                  ? 'bg-emerald-600/10 font-medium text-[#059669]'
                  : 'bg-emerald-500/15 font-medium text-emerald-200'
                : isLight
                  ? 'hover:bg-slate-100'
                  : 'hover:bg-white/[0.06]'
            }`}
          >
            <span>All Sources (Default)</span>
            {!pinnedSourceId && <Check size={12} strokeWidth={1.5} />}
          </button>

          {peerGadgets.map((peer) => {
            const selected = pinnedSourceId === peer.id;
            return (
              <button
                key={peer.id}
                type="button"
                role="menuitem"
                data-testid={`bus-source-option-${currentGadget.slug}-${peer.slug}`}
                onClick={() => {
                  onSelectSource(peer.id);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-[11.5px] ${
                  selected
                    ? isLight
                      ? 'bg-emerald-600/10 font-medium text-[#059669]'
                      : 'bg-emerald-500/15 font-medium text-emerald-200'
                    : isLight
                      ? 'hover:bg-slate-100'
                      : 'hover:bg-white/[0.06]'
                }`}
              >
                <span className="truncate">{peer.title}</span>
                {selected && <Check size={12} strokeWidth={1.5} className="shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
