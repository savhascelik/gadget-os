import React, { useState } from 'react';
import { Check, Loader2, LogIn, UserPlus } from 'lucide-react';
import { loginAccount, registerAccount } from '../api/authMeClient';
import type { SessionState } from '../api/types';

export interface AuthFormsProps {
  tab: 'signin' | 'signup';
  isLight: boolean;
  inputCls: string;
  onSuccess: (next: SessionState) => void;
  onError: (msg: string | null) => void;
}

export const AuthForms: React.FC<AuthFormsProps> = ({
  tab,
  isLight,
  inputCls,
  onSuccess,
  onError,
}) => {
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const primaryBtnCls = `mt-1 flex w-full items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition disabled:opacity-50 ${
    isLight
      ? 'border-emerald-600/40 bg-emerald-600/12 text-[#065F46] hover:bg-emerald-600/20'
      : 'border-emerald-500/45 bg-emerald-500/18 text-emerald-100 hover:bg-emerald-500/28'
  }`;

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onError(null);
    try {
      const next = await loginAccount({ identifier, password });
      setPassword('');
      onSuccess(next);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onError(null);
    try {
      const next = await registerAccount({ username, email, displayName, password });
      setPassword('');
      onSuccess(next);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (tab === 'signin') {
    return (
      <form onSubmit={handleSignIn} className="mt-3.5 space-y-2.5">
        <div>
          <label className="mb-1 block font-mono text-[10.5px] text-zinc-400">
            Username or Email
          </label>
          <input
            type="text"
            required
            aria-label="Username or Email"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="alex or alex@domain.com"
            className={inputCls}
          />
        </div>
        <div>
          <label className="mb-1 block font-mono text-[10.5px] text-zinc-400">Password</label>
          <input
            type="password"
            required
            aria-label="Sign In Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            className={inputCls}
          />
        </div>
        <button type="submit" disabled={busy} className={primaryBtnCls}>
          {busy ? (
            <Loader2 size={13} className="animate-spin" />
          ) : (
            <LogIn size={13} strokeWidth={1.5} />
          )}
          <span>Sign In to Workspace</span>
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={handleSignUp} className="mt-3.5 space-y-2.5">
      <div
        className={`flex items-start gap-2 rounded-lg border p-2.5 text-[11px] ${
          isLight
            ? 'border-emerald-600/25 bg-emerald-50 text-[#065F46]'
            : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'
        }`}
      >
        <Check size={13} strokeWidth={1.5} className="mt-0.5 shrink-0 text-emerald-400" />
        <span>
          Includes 50 Starter Bonus Credits on signup — Local Gemini Nano runs always cost 0.00
          credits.
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="mb-1 block font-mono text-[10.5px] text-zinc-400">Username</label>
          <input
            type="text"
            required
            aria-label="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="alex_dev"
            className={inputCls}
          />
        </div>
        <div>
          <label className="mb-1 block font-mono text-[10.5px] text-zinc-400">Display Name</label>
          <input
            type="text"
            aria-label="Display Name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Alex Rivera"
            className={inputCls}
          />
        </div>
      </div>
      <div>
        <label className="mb-1 block font-mono text-[10.5px] text-zinc-400">Email</label>
        <input
          type="email"
          required
          aria-label="Email Address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="alex@domain.com"
          className={inputCls}
        />
      </div>
      <div>
        <label className="mb-1 block font-mono text-[10.5px] text-zinc-400">
          Password (min 8 chars)
        </label>
        <input
          type="password"
          required
          minLength={8}
          aria-label="Create Account Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Minimum 8 characters"
          className={inputCls}
        />
      </div>
      <button type="submit" disabled={busy} className={primaryBtnCls}>
        {busy ? (
          <Loader2 size={13} className="animate-spin" />
        ) : (
          <UserPlus size={13} strokeWidth={1.5} />
        )}
        <span>Create Account &amp; Claim 50 Credits</span>
      </button>
    </form>
  );
};
