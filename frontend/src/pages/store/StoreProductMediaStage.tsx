import React, { useState } from 'react';
import { Cpu, Images, Play, Shield } from 'lucide-react';
import { resolveMediaPreviewUrl } from '../../api/storeMediaClient';
import type { StoreListingDetail } from '../../api/types';
import type { OsThemeMode } from '../../config/env';
import {
  GadgetSandboxHost,
  type GadgetSandboxHostProps,
  type OsMeshBus,
  type SandboxActivityState,
  type ToolRegistry,
} from '../../runtime';

export type ProductMediaStageTab = 'live' | 'screenshots';

export interface StoreProductMediaStageProps {
  detail: StoreListingDetail;
  theme: OsThemeMode;
  activeTab: ProductMediaStageTab;
  onTabChange: (tab: ProductMediaStageTab) => void;
  stageRef?: React.RefObject<HTMLDivElement | null>;
  meshBus: OsMeshBus;
  toolRegistry: ToolRegistry;
  nanoExecutor?: GadgetSandboxHostProps['nanoExecutor'];
  masterExecutor?: GadgetSandboxHostProps['masterExecutor'];
}

export const StoreProductMediaStage: React.FC<StoreProductMediaStageProps> = ({
  detail,
  theme,
  activeTab,
  onTabChange,
  stageRef,
  meshBus,
  toolRegistry,
  nanoExecutor,
  masterExecutor,
}) => {
  const isLight = theme === 'light';
  const [activity, setActivity] = useState<SandboxActivityState>({ state: 'idle' });
  const shotCount = detail.screenshotUrls.length;

  return (
    <section
      ref={stageRef}
      aria-label="Interactive App Stage and Screenshots"
      className={`overflow-hidden rounded-2xl border ${
        isLight
          ? 'border-slate-900/[0.09] bg-white shadow-[0_14px_36px_rgba(15,23,42,0.05)]'
          : 'border-white/[0.08] bg-[#12141A]'
      }`}
    >
      {/* Segmented Stage Header */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5 ${
          isLight
            ? 'border-slate-900/[0.08] bg-slate-50/80'
            : 'border-white/[0.08] bg-[#151821]'
        }`}
      >
        <div
          role="tablist"
          aria-label="Product Stage Mode"
          className={`inline-flex items-center rounded-xl border p-0.5 text-xs ${
            isLight
              ? 'border-slate-900/10 bg-slate-200/60'
              : 'border-white/[0.08] bg-[#0B0D11]'
          }`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'live'}
            data-testid="product-stage-tab-live"
            onClick={() => onTabChange('live')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-medium transition ${
              activeTab === 'live'
                ? isLight
                  ? 'bg-white text-[#065F46] shadow-xs'
                  : 'bg-emerald-500/18 text-emerald-200'
                : isLight
                  ? 'text-[#475569] hover:text-[#0F172A]'
                  : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Play size={12} strokeWidth={1.5} />
            <span>Try App Live ($0.00)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'screenshots'}
            data-testid="product-stage-tab-screenshots"
            onClick={() => onTabChange('screenshots')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-medium tabular-nums transition ${
              activeTab === 'screenshots'
                ? isLight
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'bg-white/[0.09] text-zinc-100'
                : isLight
                  ? 'text-[#475569] hover:text-[#0F172A]'
                  : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <Images size={12} strokeWidth={1.5} />
            <span>Screenshots ({shotCount})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          {activity.state === 'completed' ? (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 tabular-nums ${
                isLight
                  ? 'border-emerald-600/30 bg-emerald-50 text-[#065F46]'
                  : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
              }`}
            >
              <Cpu size={11} strokeWidth={1.5} />
              <span>
                {activity.source === 'on_device' ? 'On-Device Nano' : 'Hybrid Safety Net'} ·{' '}
                {activity.latencyMs}ms
              </span>
            </span>
          ) : (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 ${
                isLight
                  ? 'border-emerald-600/30 bg-emerald-50 text-[#065F46]'
                  : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
              }`}
            >
              <Cpu size={11} strokeWidth={1.5} />
              <span>0.00 cr · Zero Login Required</span>
            </span>
          )}

          <span
            className={`hidden items-center gap-1 rounded-full border px-2.5 py-0.5 sm:inline-flex ${
              isLight
                ? 'border-slate-900/10 bg-white text-[#475569]'
                : 'border-white/10 bg-[#0B0D11] text-zinc-400'
            }`}
          >
            <Shield size={11} strokeWidth={1.5} />
            <span>CSP connect-src &apos;none&apos;</span>
          </span>
        </div>
      </div>

      {/* Stage Body */}
      {activeTab === 'live' ? (
        <div data-testid="store-live-app-stage" className="flex h-[540px] w-full flex-col">
          <GadgetSandboxHost
            gadget={detail.spec}
            theme={theme}
            meshBus={meshBus}
            toolRegistry={toolRegistry}
            onActivityChange={setActivity}
            nanoExecutor={nanoExecutor}
            masterExecutor={masterExecutor}
          />
        </div>
      ) : (
        <div data-testid="store-screenshots-gallery" className="p-6">
          {shotCount > 0 ? (
            <div className="space-y-4">
              <div className="flex gap-4 overflow-x-auto pb-2">
                {detail.screenshotUrls.map((url, idx) => (
                  <img
                    key={`${url}_${idx}`}
                    src={resolveMediaPreviewUrl(url)}
                    alt={`${detail.title} screenshot ${idx + 1}`}
                    className={`aspect-video h-64 shrink-0 rounded-xl border object-cover sm:h-72 ${
                      isLight
                        ? 'border-slate-900/10 bg-slate-50'
                        : 'border-white/10 bg-[#0B0D11]'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between gap-3 pt-1">
                <p className={`text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                  Want to test {detail.title} with your own input right now?
                </p>
                <button
                  type="button"
                  onClick={() => onTabChange('live')}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                    isLight
                      ? 'border-emerald-600/35 bg-emerald-50 text-[#065F46] hover:bg-emerald-100'
                      : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                  }`}
                >
                  <Play size={12} strokeWidth={1.5} />
                  <span>Try App Live ($0.00)</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <p className={`text-sm font-medium ${isLight ? 'text-[#0F172A]' : 'text-zinc-200'}`}>
                No static screenshots uploaded — try the live interactive app directly
              </p>
              <p className={`mt-1 text-xs ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
                Runs inside an isolated zero-exfiltration sandbox on your device for $0.00.
              </p>
              <button
                type="button"
                onClick={() => onTabChange('live')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/18 px-4 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/28"
              >
                <Play size={13} strokeWidth={1.5} />
                <span>Launch Interactive Live Stage</span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
