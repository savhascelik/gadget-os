import React, { useState } from 'react';
import { Loader2, ShieldCheck, UserCheck } from 'lucide-react';
import { redeemJudgeInvite } from '../../api/authMeClient';
import { isAuthenticatedSession, type SessionState } from '../../api/backendClient';
import type { UiDictionary } from '../../i18n/en';

export interface SessionAccountPanelProps {
  isLight: boolean;
  inputClasses: string;
  dict: UiDictionary;
  session: SessionState | null;
  onRedeemJudgeInvite?: (code: string) => Promise<void>;
  onClaimAccount: (params: {
    email: string;
    password: string;
    displayName?: string;
  }) => Promise<void>;
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}

export const SessionAccountPanel: React.FC<SessionAccountPanelProps> = ({
  isLight,
  inputClasses,
  dict,
  session,
  onRedeemJudgeInvite,
  onClaimAccount,
  onStatus,
  onError,
}) => {
  const [inviteCode, setInviteCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);

  const handleRedeemInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inviteCode.trim();
    if (!trimmed) {
      onError('Enter a valid Judge Invite Code to activate VIP access.');
      return;
    }
    setBusy(true);
    onError(null);
    onStatus(null);
    try {
      if (onRedeemJudgeInvite) {
        await onRedeemJudgeInvite(trimmed);
      } else {
        await redeemJudgeInvite(trimmed);
      }
      setInviteCode('');
      onStatus('Judge VIP Workspace activated with 1,000 Bonus Credits and Carbon Ultra Architect.');
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onError(null);
    onStatus(null);
    try {
      await onClaimAccount({ email, password, displayName });
      setPassword('');
      onStatus('Workspace bound to email credentials.');
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const isGuest = !isAuthenticatedSession(session);

  return (
    <div
      className={`space-y-3 rounded-lg border p-3.5 ${
        isLight ? 'border-slate-900/[0.09] bg-slate-50' : 'border-white/[0.08] bg-[#171A22]'
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold">Workspace Session</span>
        <span
          className={`rounded-full border px-2 py-0.5 font-mono text-[10.5px] ${
            isLight
              ? 'border-slate-900/10 bg-white text-[#475569]'
              : 'border-white/10 bg-[#0D0F14] text-zinc-300'
          }`}
        >
          {session?.backendOnline ? 'API Connected' : 'Local Vault Mode'}
        </span>
      </div>

      {session && (
        <div
          className={`rounded-md border p-2.5 text-xs ${
            isLight ? 'border-slate-900/[0.08] bg-white' : 'border-white/[0.06] bg-[#0D0F14]'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-medium">{session.user.displayName}</span>
            <span
              className={`font-mono text-[10.5px] uppercase ${
                isLight ? 'text-[#059669]' : 'text-emerald-300'
              }`}
            >
              {session.user.role}
            </span>
          </div>
          <p className={`mt-1 font-mono text-[11px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
            {isGuest
              ? 'Guest Mode · Local Nano Always $0.00 · Sign in to compile'
              : dict.commandDock.quotaRemaining(
                  session.quota.compilesRemaining,
                  session.quota.dailyCompileLimit
                )}
          </p>
        </div>
      )}

      <form onSubmit={handleRedeemInvite} className="space-y-2">
        <span
          className={`block text-[11px] font-medium uppercase tracking-wider ${
            isLight ? 'text-[#92400E]' : 'text-amber-300'
          }`}
        >
          Redeem VIP / Judge Invite Code
        </span>
        <div className="flex items-center gap-2">
          <input
            type="password"
            aria-label="Judge Invite Code"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            placeholder="Enter secret Judge code"
            className={`${inputClasses} font-mono`}
          />
          <button
            type="submit"
            disabled={busy || !inviteCode.trim()}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
              isLight
                ? 'border-amber-600/40 bg-amber-500/12 text-[#92400E] hover:bg-amber-500/20'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25'
            }`}
          >
            {busy ? (
              <Loader2 size={13} strokeWidth={1.5} className="animate-spin" />
            ) : (
              <ShieldCheck size={13} strokeWidth={1.5} />
            )}
            <span>Redeem VIP Code</span>
          </button>
        </div>
      </form>

      <form
        onSubmit={handleClaim}
        className={`space-y-2 border-t pt-3 ${
          isLight ? 'border-slate-900/[0.08]' : 'border-white/[0.07]'
        }`}
      >
        <span
          className={`block text-[11px] font-medium uppercase tracking-wider ${
            isLight ? 'text-[#475569]' : 'text-zinc-400'
          }`}
        >
          Claim or Sign In with Email
        </span>
        <input
          type="text"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="Display Name (optional)"
          className={inputClasses}
        />
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@domain.com"
          className={inputClasses}
        />
        <input
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password (min 8 chars)"
          className={inputClasses}
        />
        <button
          type="submit"
          disabled={busy}
          className={`flex w-full items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
            isLight
              ? 'border-slate-900/15 bg-white text-[#0F172A] hover:bg-slate-100'
              : 'border-white/15 bg-white/[0.06] text-zinc-100 hover:bg-white/12'
          }`}
        >
          <UserCheck size={13} strokeWidth={1.5} />
          <span>{dict.menuBar.claimAccount}</span>
        </button>
      </form>
    </div>
  );
};
