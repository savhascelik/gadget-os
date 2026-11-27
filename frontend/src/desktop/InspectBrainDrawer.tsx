import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { GadgetSpec } from '../ai/gadgetSpec';
import {
  backendClient,
  type DesktopGadgetRecord,
  type GadgetVersionSnapshot,
} from '../api/backendClient';
import type { FrontendEnv, OsThemeMode } from '../config/env';
import type { UiDictionary } from '../i18n/en';
import { ArchitectChatPanel } from './brain/ArchitectChatPanel';
import { ArchitectureColumns } from './brain/ArchitectureColumns';
import { VersionTimelineBar } from './brain/VersionTimelineBar';
import { GadgetIcon } from './GadgetIcon';

export interface InspectBrainDrawerProps {
  gadget: GadgetSpec;
  record?: DesktopGadgetRecord;
  cfg: FrontendEnv;
  dict: UiDictionary;
  theme?: OsThemeMode;
  onClose?: () => void;
  onRefine?: (prompt: string) => Promise<void>;
  isRefining?: boolean;
  onActivateVersion?: (version: number) => Promise<void>;
  onForkGadget?: () => Promise<void>;
}

export const InspectBrainDrawer: React.FC<InspectBrainDrawerProps> = ({
  gadget,
  record,
  cfg,
  dict,
  theme = 'dark',
  onClose,
  onRefine,
  isRefining = false,
  onActivateVersion,
  onForkGadget,
}) => {
  const isLight = theme === 'light';
  const [actionError, setActionError] = useState<string | null>(null);
  const [versions, setVersions] = useState<GadgetVersionSnapshot[]>([]);
  const [isSwitchingVersion, setIsSwitchingVersion] = useState(false);
  const [isForking, setIsForking] = useState(false);

  const recordRef = useRef(record);
  recordRef.current = record;
  const recordId = record?.id ?? null;
  const recordVersion = record?.version ?? gadget.version;

  useEffect(() => {
    const currentRecord = recordRef.current;
    if (!currentRecord || !recordId) return;
    let active = true;
    backendClient
      .fetchGadgetVersions(currentRecord)
      .then((list) => {
        if (active) setVersions(list);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [recordId, gadget.id, recordVersion]);

  useEffect(() => {
    if (!onClose || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRefining) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isRefining, onClose]);

  const handleSelectVersion = async (targetVersion: number) => {
    if (!onActivateVersion || isSwitchingVersion) return;
    setIsSwitchingVersion(true);
    setActionError(null);
    try {
      await onActivateVersion(targetVersion);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSwitchingVersion(false);
    }
  };

  const handleFork = async () => {
    if (!onForkGadget || isForking) return;
    setIsForking(true);
    setActionError(null);
    try {
      await onForkGadget();
      onClose?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsForking(false);
    }
  };

  const modalNode = (
    <div
      data-theme={theme}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && onClose && !isRefining) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[220] flex items-center justify-center bg-black/60 p-3 backdrop-blur-md sm:p-5"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Hybrid Brain Architecture Drawer"
        data-testid={`brain-drawer-${gadget.slug}`}
        className={`flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border text-xs shadow-2xl ${
          isLight
            ? 'border-slate-900/[0.12] bg-[#F8FAFC] text-[#0F172A]'
            : 'border-white/[0.12] bg-[#11141C] text-zinc-100'
        }`}
      >
        <header
          className={`flex shrink-0 items-center justify-between gap-3 border-b px-4 py-3 ${
            isLight ? 'border-slate-900/[0.08] bg-white' : 'border-white/[0.08] bg-[#151923]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                isLight
                  ? 'border-slate-900/10 bg-slate-50 text-[#059669]'
                  : 'border-emerald-500/30 bg-[#0E1117] text-emerald-300'
              }`}
            >
              <GadgetIcon name={gadget.iconName} size={15} strokeWidth={1.5} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-[13px] font-semibold tracking-tight">
                  {gadget.title} — {dict.brainDrawer.heading}
                </span>
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                    isLight
                      ? 'border-emerald-600/35 bg-emerald-50 text-[#059669]'
                      : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
                  }`}
                >
                  v{gadget.version}
                </span>
              </div>
              <p className={`truncate text-[11px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                {dict.brainDrawer.subheading}
              </p>
            </div>
          </div>

          {onClose && (
            <button
              type="button"
              aria-label="Close Studio Inspector"
              data-testid={`brain-close-${gadget.slug}`}
              onClick={onClose}
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition ${
                isLight
                  ? 'border-slate-900/12 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-white/10 hover:text-zinc-100'
              }`}
            >
              <X size={14} strokeWidth={1.6} />
            </button>
          )}
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {(record || onActivateVersion || onForkGadget) && (
            <VersionTimelineBar
              currentVersion={gadget.version}
              versions={versions}
              theme={theme}
              isSwitchingVersion={isSwitchingVersion}
              isForking={isForking}
              onSelectVersion={onActivateVersion ? handleSelectVersion : undefined}
              onForkGadget={onForkGadget ? handleFork : undefined}
            />
          )}

          {actionError && (
            <p role="alert" className="mb-3 font-mono text-[11px] text-red-500">
              {actionError}
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className={onRefine ? 'lg:col-span-7' : 'lg:col-span-12'}>
              <ArchitectureColumns gadget={gadget} cfg={cfg} theme={theme} />
            </div>

            {onRefine && (
              <div className="lg:col-span-5">
                <ArchitectChatPanel
                  gadget={gadget}
                  versions={versions}
                  theme={theme}
                  dict={dict}
                  onRefine={onRefine}
                  isRefining={isRefining}
                  isSwitchingVersion={isSwitchingVersion}
                  onSelectVersion={onActivateVersion ? handleSelectVersion : undefined}
                />
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};
