import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Loader2 } from 'lucide-react';
import type { GadgetSpec } from '../ai/gadgetSpec';
import {
  backendClient,
  type DesktopGadgetRecord,
  type GadgetVersionSnapshot,
} from '../api/backendClient';
import type { FrontendEnv, OsThemeMode } from '../config/env';
import type { UiDictionary } from '../i18n/en';
import { ArchitectureColumns } from './brain/ArchitectureColumns';
import { VersionTimelineBar } from './brain/VersionTimelineBar';

export interface InspectBrainDrawerProps {
  gadget: GadgetSpec;
  record?: DesktopGadgetRecord;
  cfg: FrontendEnv;
  dict: UiDictionary;
  theme?: OsThemeMode;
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
  onRefine,
  isRefining = false,
  onActivateVersion,
  onForkGadget,
}) => {
  const isLight = theme === 'light';
  const [refinePrompt, setRefinePrompt] = useState('');
  const [refineError, setRefineError] = useState<string | null>(null);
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

  const handleSelectVersion = async (targetVersion: number) => {
    if (!onActivateVersion || isSwitchingVersion) return;
    setIsSwitchingVersion(true);
    setRefineError(null);
    try {
      await onActivateVersion(targetVersion);
    } catch (err) {
      setRefineError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSwitchingVersion(false);
    }
  };

  const handleFork = async () => {
    if (!onForkGadget || isForking) return;
    setIsForking(true);
    setRefineError(null);
    try {
      await onForkGadget();
    } catch (err) {
      setRefineError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsForking(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onRefine || !refinePrompt.trim() || isRefining) return;
    setRefineError(null);
    try {
      await onRefine(refinePrompt.trim());
      setRefinePrompt('');
    } catch (err) {
      setRefineError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section
      aria-label="Hybrid Brain Architecture Drawer"
      data-testid={`brain-drawer-${gadget.slug}`}
      className={`border-b px-4 py-3.5 text-xs ${
        isLight
          ? 'border-slate-900/[0.09] bg-slate-50/95 text-[#0F172A]'
          : 'border-white/[0.08] bg-[#0D0F14]/95 text-zinc-200'
      }`}
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <span
            className={`font-semibold tracking-tight ${
              isLight ? 'text-[#0F172A]' : 'text-zinc-100'
            }`}
          >
            {dict.brainDrawer.heading}
          </span>
          <p className={`mt-0.5 text-[11.5px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
            {dict.brainDrawer.subheading}
          </p>
        </div>
      </div>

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

      <ArchitectureColumns gadget={gadget} cfg={cfg} theme={theme} />

      {onRefine && (
        <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={refinePrompt}
              onChange={(e) => setRefinePrompt(e.target.value)}
              disabled={isRefining}
              placeholder="Ask Master to refine or add a feature to this Gadget..."
              aria-label="Refine Gadget with Cloud Master"
              className={`flex-1 rounded-md border px-3 py-1.5 text-xs focus:outline-none ${
                isLight
                  ? 'border-slate-900/15 bg-white text-[#0F172A] placeholder:text-slate-400 focus:border-amber-600/50'
                  : 'border-white/10 bg-[#12141A] text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400/50'
              }`}
            />
            <button
              type="submit"
              disabled={isRefining || !refinePrompt.trim()}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                isLight
                  ? 'border-amber-600/40 bg-amber-500/12 text-[#92400E] hover:bg-amber-500/20'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25'
              }`}
            >
              {isRefining ? (
                <>
                  <Loader2 size={13} strokeWidth={1.5} className="animate-spin" />
                  <span>{dict.brainDrawer.recompiling}</span>
                </>
              ) : (
                <>
                  <span>{dict.brainDrawer.refineSubmit}</span>
                  <ArrowUpRight size={13} strokeWidth={1.5} />
                </>
              )}
            </button>
          </div>
          {refineError && (
            <p role="alert" className="font-mono text-[11px] text-red-500">
              {refineError}
            </p>
          )}
        </form>
      )}
    </section>
  );
};
