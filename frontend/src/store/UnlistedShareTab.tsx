import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  ShieldOff,
} from 'lucide-react';
import { backendClient, type DesktopGadgetRecord, type GadgetVisibility } from '../api/backendClient';

export interface UnlistedShareTabProps {
  record: DesktopGadgetRecord;
  isLight: boolean;
  onRecordUpdated: (updated: DesktopGadgetRecord) => void;
  onNavigatePreview?: (shareSlug: string) => void;
}

function formatVisibilityBadge(visibility: GadgetVisibility): {
  label: string;
  tone: 'zinc' | 'amber' | 'emerald';
} {
  if (visibility === 'public_store') {
    return { label: 'Public in Gadget Store', tone: 'emerald' };
  }
  if (visibility === 'unlisted') {
    return { label: 'Unlisted — Secret Link', tone: 'amber' };
  }
  return { label: 'Private — Owner Only', tone: 'zinc' };
}

export const UnlistedShareTab: React.FC<UnlistedShareTabProps> = ({
  record,
  isLight,
  onRecordUpdated,
  onNavigatePreview,
}) => {
  const [busyAction, setBusyAction] = useState<'create' | 'rotate' | 'revoke' | null>(null);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const visibility: GadgetVisibility =
    record.visibility ?? (record.isShared ? 'unlisted' : 'private');
  const activeToken = record.unlistedToken ?? record.shareSlug ?? null;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const shareUrl = activeToken ? `${origin}/g/${activeToken}` : '';

  const badge = formatVisibilityBadge(visibility);

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard?.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard restriction in headless test browsers
    }
  };

  const handleCreateLink = async () => {
    setBusyAction('create');
    setErrorMsg(null);
    try {
      const res = await backendClient.shareGadget(record);
      onRecordUpdated(res.gadget);
      await copyUrl(`${origin}/g/${res.shareSlug}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleRotate = async () => {
    setBusyAction('rotate');
    setErrorMsg(null);
    try {
      const res = await backendClient.rotateUnlistedShare(record);
      onRecordUpdated(res.gadget);
      await copyUrl(`${origin}/g/${res.unlistedToken}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleRevoke = async () => {
    setBusyAction('revoke');
    setErrorMsg(null);
    try {
      const res = await backendClient.revokeUnlistedShare(record);
      onRecordUpdated(res.gadget);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-4">
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3.5 ${
          isLight ? 'border-slate-900/[0.08] bg-slate-50' : 'border-white/[0.08] bg-[#0B0D11]'
        }`}
      >
        <div className="flex items-center gap-2.5">
          {visibility === 'private' ? (
            <Lock size={14} strokeWidth={1.5} className="text-zinc-400" />
          ) : visibility === 'public_store' ? (
            <Globe size={14} strokeWidth={1.5} className="text-emerald-400" />
          ) : (
            <Link2 size={14} strokeWidth={1.5} className="text-amber-400" />
          )}
          <div>
            <span className="block text-xs font-semibold">Current Access State</span>
            <span className={`text-[11px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
              128-bit cryptographic token prevents public URL enumeration
            </span>
          </div>
        </div>
        <span
          data-testid="share-visibility-badge"
          className={`shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] ${
            badge.tone === 'emerald'
              ? isLight
                ? 'border-emerald-600/35 bg-emerald-50 text-[#065F46]'
                : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
              : badge.tone === 'amber'
                ? isLight
                  ? 'border-amber-600/35 bg-amber-50 text-[#92400E]'
                  : 'border-amber-500/35 bg-amber-500/15 text-amber-200'
                : isLight
                  ? 'border-slate-900/12 bg-white text-[#475569]'
                  : 'border-white/10 bg-[#12141A] text-zinc-300'
          }`}
        >
          {badge.label}
        </span>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className={`rounded-lg border px-3 py-2 text-xs ${
            isLight
              ? 'border-red-500/35 bg-red-50 text-red-800'
              : 'border-red-500/35 bg-red-500/12 text-red-200'
          }`}
        >
          {errorMsg}
        </div>
      )}

      {!activeToken ? (
        <div
          className={`rounded-xl border p-4 ${
            isLight ? 'border-slate-900/[0.08] bg-slate-50/60' : 'border-white/[0.07] bg-[#0B0D11]'
          }`}
        >
          <p className={`text-xs leading-relaxed ${isLight ? 'text-[#475569]' : 'text-zinc-300'}`}>
            Only you can open this Gadget right now. Generate an unguessable unlisted link so
            teammates or reviewers can run it locally on their device for $0.00.
          </p>
          <button
            type="button"
            disabled={busyAction !== null}
            data-testid="share-create-unlisted-btn"
            onClick={handleCreateLink}
            className={`mt-3 inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition disabled:opacity-50 ${
              isLight
                ? 'border-emerald-600/40 bg-emerald-50 text-[#065F46] hover:bg-emerald-100'
                : 'border-emerald-500/45 bg-emerald-500/18 text-emerald-100 hover:bg-emerald-500/28'
            }`}
          >
            {busyAction === 'create' ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Link2 size={13} strokeWidth={1.5} />
            )}
            <span>Create Unlisted Link</span>
          </button>
        </div>
      ) : (
        <div
          className={`space-y-3.5 rounded-xl border p-4 ${
            isLight ? 'border-slate-900/[0.08] bg-slate-50/60' : 'border-white/[0.07] bg-[#0B0D11]'
          }`}
        >
          <div>
            <label
              className={`mb-1.5 block font-mono text-[10.5px] ${
                isLight ? 'text-[#475569]' : 'text-zinc-400'
              }`}
            >
              Secret Unlisted Share Link
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                readOnly
                data-testid="share-unlisted-url-input"
                value={shareUrl}
                className={`min-w-0 flex-1 rounded-lg border px-3 py-1.5 font-mono text-xs ${
                  isLight
                    ? 'border-slate-900/15 bg-white text-[#0F172A]'
                    : 'border-white/10 bg-[#12141A] text-emerald-200'
                }`}
              />
              <button
                type="button"
                onClick={() => void copyUrl(shareUrl)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                  isLight
                    ? 'border-slate-900/15 bg-white text-[#0F172A] hover:bg-slate-100'
                    : 'border-white/10 bg-white/[0.05] text-zinc-100 hover:bg-white/10'
                }`}
              >
                {copied ? (
                  <Check size={12} className="text-emerald-400" />
                ) : (
                  <Copy size={12} strokeWidth={1.5} />
                )}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              {onNavigatePreview && (
                <button
                  type="button"
                  onClick={() => onNavigatePreview(activeToken)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                    isLight
                      ? 'border-sky-600/35 bg-sky-50 text-sky-800 hover:bg-sky-100'
                      : 'border-sky-400/35 bg-sky-400/12 text-sky-200 hover:bg-sky-400/20'
                  }`}
                >
                  <ExternalLink size={12} strokeWidth={1.5} />
                  <span>Preview</span>
                </button>
              )}
            </div>
          </div>

          <div
            className={`flex flex-wrap items-center justify-between gap-2 border-t pt-3 ${
              isLight ? 'border-slate-900/[0.08]' : 'border-white/[0.06]'
            }`}
          >
            <button
              type="button"
              disabled={busyAction !== null}
              data-testid="share-rotate-link-btn"
              onClick={handleRotate}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${
                isLight
                  ? 'border-amber-600/35 bg-amber-50 text-[#92400E] hover:bg-amber-100'
                  : 'border-amber-500/35 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20'
              }`}
            >
              {busyAction === 'rotate' ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <RefreshCw size={12} strokeWidth={1.5} />
              )}
              <span>Rotate Secret Link</span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              data-testid="share-revoke-link-btn"
              onClick={handleRevoke}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${
                isLight
                  ? 'border-red-500/35 bg-red-50 text-red-700 hover:bg-red-100'
                  : 'border-red-500/35 bg-red-500/12 text-red-200 hover:bg-red-500/20'
              }`}
            >
              {busyAction === 'revoke' ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <ShieldOff size={12} strokeWidth={1.5} />
              )}
              <span>Revoke Link (Make Private)</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
