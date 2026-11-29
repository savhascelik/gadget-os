import React, { useMemo, useState } from 'react';
import { Check, CheckCircle2, AlertTriangle, Code2, Copy } from 'lucide-react';
import { lintGadgetHtml } from '../../ai/gadgetHtmlLinter';
import type { GadgetSpec } from '../../ai/gadgetSpec';
import type { OsThemeMode } from '../../config/env';

export interface GadgetStudioCodeTabProps {
  gadget: GadgetSpec;
  theme: OsThemeMode;
}

export const GadgetStudioCodeTab: React.FC<GadgetStudioCodeTabProps> = ({ gadget, theme }) => {
  const isLight = theme === 'light';
  const [copied, setCopied] = useState(false);

  const lines = useMemo(() => (gadget.htmlCode || '').split('\n'), [gadget.htmlCode]);
  const lint = useMemo(
    () =>
      lintGadgetHtml(gadget.htmlCode || '', {
        nanoTasks: gadget.nanoTasks,
        masterTasks: gadget.masterTasks,
        declaredTools: gadget.declaredTools,
      }),
    [gadget.declaredTools, gadget.htmlCode, gadget.masterTasks, gadget.nanoTasks]
  );

  const handleCopy = async () => {
    try {
      await navigator?.clipboard?.writeText?.(gadget.htmlCode || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard error in headless environments
    }
  };

  return (
    <div
      data-testid="studio-code-panel"
      className="flex h-full min-h-0 flex-col gap-3 overflow-hidden p-4"
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
          isLight ? 'border-slate-900/10 bg-white' : 'border-white/[0.08] bg-[#12141A]'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Code2 size={14} strokeWidth={1.6} className="text-emerald-400" />
          <span className="font-mono font-semibold">{gadget.slug}.html</span>
          <span className="font-mono text-[11px] opacity-65">{lines.length} lines</span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-medium ${
              lint.valid
                ? isLight
                  ? 'border-emerald-600/30 bg-emerald-50 text-[#065F46]'
                  : 'border-emerald-500/30 bg-emerald-500/14 text-emerald-300'
                : isLight
                  ? 'border-amber-600/35 bg-amber-50 text-[#92400E]'
                  : 'border-amber-500/35 bg-amber-500/14 text-amber-200'
            }`}
          >
            {lint.valid ? (
              <>
                <CheckCircle2 size={11} strokeWidth={1.6} />
                <span>AST &amp; SDK Linter Verified</span>
              </>
            ) : (
              <>
                <AlertTriangle size={11} strokeWidth={1.6} />
                <span>{lint.blockingIssues.length} Lint Issue(s)</span>
              </>
            )}
          </span>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
            isLight
              ? 'border-slate-900/12 bg-slate-50 text-[#0F172A] hover:bg-slate-100'
              : 'border-white/10 bg-[#171A22] text-zinc-200 hover:bg-white/[0.08]'
          }`}
        >
          {copied ? <Check size={12} strokeWidth={1.6} className="text-emerald-400" /> : <Copy size={12} strokeWidth={1.5} />}
          <span>{copied ? 'Copied' : 'Copy HTML/JS'}</span>
        </button>
      </div>

      {lint.issues.length > 0 && (
        <div
          className={`space-y-1 rounded-xl border p-3 font-mono text-[11px] ${
            isLight ? 'border-amber-600/25 bg-amber-50 text-[#92400E]' : 'border-amber-500/25 bg-amber-500/10 text-amber-200'
          }`}
        >
          {lint.issues.map((iss, idx) => (
            <div key={`${iss.rule}_${idx}`}>
              [{iss.rule}]{iss.line ? ` L${iss.line}` : ''}: {iss.message}
            </div>
          ))}
        </div>
      )}

      <div
        className={`flex min-h-0 flex-1 overflow-auto rounded-xl border font-mono text-[11.5px] leading-6 ${
          isLight ? 'border-slate-900/10 bg-white text-[#0F172A]' : 'border-white/[0.08] bg-[#0B0D12] text-zinc-200'
        }`}
      >
        <div
          aria-hidden="true"
          className={`select-none border-r px-2.5 py-3 text-right opacity-50 ${
            isLight ? 'border-slate-900/[0.07] bg-slate-50' : 'border-white/[0.06] bg-[#11141C]'
          }`}
        >
          {lines.map((_, idx) => (
            <div key={idx + 1}>{idx + 1}</div>
          ))}
        </div>
        <pre className="flex-1 overflow-x-auto p-3">
          <code>{gadget.htmlCode}</code>
        </pre>
      </div>
    </div>
  );
};
