import React, { useState } from 'react';
import { Copy, KeyRound, Loader2, Zap } from 'lucide-react';
import {
  clearCachedFirebaseClients,
  getOrCreateLocalAppCheckDebugToken,
  setLocalAppCheckDebugToken,
  testLiveCloudConnection,
} from '../../ai/firebaseClient';
import { isFirebaseConfigured, type FrontendEnv } from '../../config/env';
import {
  clearRuntimeFirebaseOverrides,
  getEffectiveEnv,
  hasRuntimeFirebaseOverrides,
  loadRuntimeFirebaseOverrides,
  saveRuntimeFirebaseOverrides,
} from '../../config/runtimeKeys';

function parsePastedFirebaseConfigSnippet(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId']) {
    const m = new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`).exec(raw);
    if (m?.[1]) out[k] = m[1].trim();
  }
  return out;
}

export interface FirebaseCredentialsPanelProps {
  isLight: boolean;
  inputClasses: string;
  cfg: FrontendEnv;
  canUseCarbonModels?: boolean;
  onArchitectModelSaved?: (modelId: string) => void;
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}

export const FirebaseCredentialsPanel: React.FC<FirebaseCredentialsPanelProps> = ({
  isLight,
  inputClasses,
  cfg,
  canUseCarbonModels = false,
  onArchitectModelSaved,
  onStatus,
  onError,
}) => {
  const init = loadRuntimeFirebaseOverrides();
  const [apiKey, setApiKey] = useState(init.apiKey ?? cfg.firebase.apiKey);
  const [projectId, setProjectId] = useState(init.projectId ?? cfg.firebase.projectId);
  const [appId, setAppId] = useState(init.appId ?? cfg.firebase.appId);
  const [authDomain, setAuthDomain] = useState(init.authDomain ?? cfg.firebase.authDomain);
  const [recaptchaSiteKey, setRecaptchaSiteKey] = useState(
    init.recaptchaSiteKey ?? cfg.firebase.recaptchaSiteKey
  );
  const [appCheckDebug, setAppCheckDebug] = useState(
    init.appCheckDebug ?? cfg.firebase.appCheckDebug ?? true
  );
  const [architectModel, setArchitectModel] = useState(init.architectModel ?? cfg.architectModel);
  const [debugTokenInput, setDebugTokenInput] = useState(
    init.appCheckDebugToken || cfg.firebase.appCheckDebugToken || getOrCreateLocalAppCheckDebugToken()
  );
  const [snippetText, setSnippetText] = useState('');
  const [copiedToken, setCopiedToken] = useState(false);
  const [testingCloud, setTestingCloud] = useState(false);

  const labelCls = `mb-1 block font-mono text-[10.5px] ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`;
  const monoInputCls = `${inputClasses} font-mono`;

  const persistCurrentKeys = (): boolean => {
    const tokenSync = setLocalAppCheckDebugToken(debugTokenInput);
    if (!tokenSync.valid) {
      onError('App Check Debug Token must be a valid UUID (e.g. 00000000-0000-4000-8000-000000000000).');
      return false;
    }
    clearCachedFirebaseClients();
    saveRuntimeFirebaseOverrides({
      apiKey,
      projectId,
      appId,
      authDomain,
      recaptchaSiteKey,
      appCheckDebug,
      appCheckDebugToken: tokenSync.token,
      architectModel,
    });
    if (tokenSync.requiresReload && typeof window !== 'undefined') {
      window.location.reload();
      return false;
    }
    return true;
  };

  const handleSaveFirebase = (e: React.FormEvent) => {
    e.preventDefault();
    onError(null);
    if (persistCurrentKeys()) {
      onArchitectModelSaved?.(architectModel);
      onStatus('Runtime Firebase AI Logic credentials saved locally and activated without restarting Vite.');
    }
  };

  const handleSnippetChange = (raw: string) => {
    setSnippetText(raw);
    const ex = parsePastedFirebaseConfigSnippet(raw);
    if (ex.apiKey) setApiKey(ex.apiKey);
    if (ex.projectId) setProjectId(ex.projectId);
    if (ex.appId) setAppId(ex.appId);
    if (ex.authDomain) setAuthDomain(ex.authDomain);
  };

  const handleCopyDebugToken = async () => {
    try {
      await navigator.clipboard?.writeText(debugTokenInput);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const handleTestLiveCloud = async () => {
    setTestingCloud(true);
    onError(null);
    onStatus(null);
    if (!persistCurrentKeys()) {
      setTestingCloud(false);
      return;
    }
    try {
      const res = await testLiveCloudConnection(getEffectiveEnv());
      onStatus(`Cloud Master connected (${res.model}): "${res.reply}"`);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setTestingCloud(false);
    }
  };

  const handleClearFirebase = () => {
    clearCachedFirebaseClients();
    clearRuntimeFirebaseOverrides();
    setApiKey('');
    setProjectId('');
    setAppId('');
    setAuthDomain('');
    setRecaptchaSiteKey('');
    setAppCheckDebug(false);
    onStatus('Runtime Firebase overrides cleared. Falling back to .env configuration.');
  };

  const configured = isFirebaseConfigured(cfg);
  const statusBadgeCls = configured
    ? isLight
      ? 'border-emerald-600/30 bg-emerald-600/10 text-[#059669]'
      : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
    : isLight
      ? 'border-amber-600/30 bg-amber-500/12 text-[#D97706]'
      : 'border-amber-500/30 bg-amber-500/12 text-amber-200';

  return (
    <form
      onSubmit={handleSaveFirebase}
      className={`space-y-2.5 rounded-lg border p-3.5 ${
        isLight ? 'border-slate-900/[0.09] bg-slate-50' : 'border-white/[0.08] bg-[#171A22]'
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-semibold">
          <KeyRound size={13} strokeWidth={1.5} className={isLight ? 'text-[#059669]' : 'text-emerald-400'} />
          <span>Firebase AI Logic Credentials</span>
        </span>
        <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${statusBadgeCls}`}>
          {configured ? 'Configured' : 'Not Configured'}
        </span>
      </div>

      <p className={`text-[11px] leading-relaxed ${isLight ? 'text-[#475569]' : 'text-zinc-400'}`}>
        Paste your full <code className="font-mono">firebaseConfig</code> block or individual keys below.
      </p>

      <textarea
        rows={2}
        value={snippetText}
        onChange={(e) => handleSnippetChange(e.target.value)}
        placeholder="Optional: Paste const firebaseConfig = { apiKey: ... }; here to auto-fill all fields"
        className={`${monoInputCls} text-[11px]`}
      />

      <div>
        <label className={labelCls}>apiKey *</label>
        <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="AIzaSy..." aria-label="Firebase apiKey" className={monoInputCls} />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={labelCls}>projectId *</label>
          <input type="text" value={projectId} onChange={(e) => setProjectId(e.target.value)} placeholder="my-hybrid-project" aria-label="Firebase projectId" className={monoInputCls} />
        </div>
        <div>
          <label className={labelCls}>appId *</label>
          <input type="text" value={appId} onChange={(e) => setAppId(e.target.value)} placeholder="1:123456:web:abc" aria-label="Firebase appId" className={monoInputCls} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={labelCls}>authDomain</label>
          <input type="text" value={authDomain} onChange={(e) => setAuthDomain(e.target.value)} placeholder="project.firebaseapp.com" aria-label="Firebase authDomain" className={monoInputCls} />
        </div>
        <div>
          <label className={labelCls}>recaptchaSiteKey</label>
          <input type="text" value={recaptchaSiteKey} onChange={(e) => setRecaptchaSiteKey(e.target.value)} placeholder="6Lc..." aria-label="reCAPTCHA Enterprise Site Key" className={monoInputCls} />
        </div>
      </div>

      <div>
        <label className={labelCls}>Cloud Architect Model (auto-failover enabled)</label>
        <select value={architectModel} onChange={(e) => setArchitectModel(e.target.value)} aria-label="Cloud Architect Model" className={monoInputCls}>
          <option value="gemini-3.8-flash">gemini-3.8-flash (Primary + Auto-Failover)</option>
          <option value="gemini-3.5-flash">gemini-3.5-flash (Stable Low-Latency)</option>
          <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Ultra-Fast ~4s)</option>
          <option value="gemini-4-hydrogen">gemini-4-hydrogen (Experimental)</option>
          <option value="carbon-architect" disabled={!canUseCarbonModels}>
            carbon-architect {canUseCarbonModels ? '(VIP / Judge Tier)' : '(Requires Pro / Judge VIP)'}
          </option>
        </select>
      </div>

      <label className="flex items-center gap-2 pt-0.5 text-[11.5px]">
        <input type="checkbox" checked={appCheckDebug} onChange={(e) => setAppCheckDebug(e.target.checked)} className="accent-emerald-500" />
        <span>Enable local App Check debug token</span>
      </label>

      {appCheckDebug && (
        <div className={`rounded-md border p-2 text-[11px] ${isLight ? 'border-amber-600/30 bg-amber-50 text-[#92400E]' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">Localhost App Check Debug Token:</span>
            <button type="button" onClick={handleCopyDebugToken} className="inline-flex items-center gap-1 rounded border border-current/30 px-2 py-0.5 font-mono text-[10px] hover:bg-white/10">
              <Copy size={10} strokeWidth={1.5} />
              <span>{copiedToken ? 'Copied' : 'Copy UUID'}</span>
            </button>
          </div>
          <input type="text" value={debugTokenInput} onChange={(e) => setDebugTokenInput(e.target.value)} placeholder="Paste Console Debug Token UUID or copy this one" aria-label="App Check Debug Token UUID" className={`${monoInputCls} mt-1.5 text-[10.5px]`} />
          <p className="mt-1 text-[10px] opacity-85">
            Paste a token generated in Firebase Console &rarr; App Check &rarr; Manage debug tokens, or copy this UUID into Console.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="submit"
          className={`flex-1 rounded-md border px-3 py-1.5 text-xs font-medium transition ${
            isLight ? 'border-emerald-600/40 bg-emerald-600/12 text-[#065F46] hover:bg-emerald-600/20' : 'border-emerald-500/45 bg-emerald-500/16 text-emerald-100 hover:bg-emerald-500/25'
          }`}
        >
          Save &amp; Activate Keys
        </button>
        <button
          type="button"
          disabled={testingCloud || !apiKey || !projectId || !appId}
          onClick={handleTestLiveCloud}
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
            isLight ? 'border-sky-600/40 bg-sky-600/10 text-sky-800 hover:bg-sky-600/20' : 'border-sky-400/40 bg-sky-400/12 text-sky-200 hover:bg-sky-400/20'
          }`}
        >
          {testingCloud ? <Loader2 size={12} strokeWidth={1.5} className="animate-spin" /> : <Zap size={12} strokeWidth={1.5} />}
          <span>Test Cloud</span>
        </button>
        {hasRuntimeFirebaseOverrides() && (
          <button
            type="button"
            onClick={handleClearFirebase}
            className={`rounded-md border px-2.5 py-1.5 text-xs ${
              isLight ? 'border-slate-900/15 bg-white text-[#475569] hover:bg-slate-100' : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10'
            }`}
          >
            Clear
          </button>
        )}
      </div>
    </form>
  );
};
