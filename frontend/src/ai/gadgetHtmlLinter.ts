import type { DeclaredToolSpec, MasterTaskSpec, NanoTaskSpec } from './gadgetSpec';

export type GadgetHtmlLintRuleId =
  | 'empty-html'
  | 'script-unclosed'
  | 'style-unclosed'
  | 'js-syntax-error'
  | 'unescaped-js-template-in-html'
  | 'undeclared-nano-task'
  | 'undeclared-master-task'
  | 'unknown-os-member'
  | 'fake-cost-literal'
  | 'undefined-os-var'
  | 'missing-declared-tool-handler';

export interface GadgetHtmlLintIssue {
  rule: GadgetHtmlLintRuleId;
  blocking: boolean;
  message: string;
  line?: number;
}

export interface GadgetHtmlLintResult {
  clean: boolean;
  valid: boolean;
  blockingIssues: GadgetHtmlLintIssue[];
  warnings: GadgetHtmlLintIssue[];
  issues: GadgetHtmlLintIssue[];
}

const AsyncFunctionCtor = Object.getPrototypeOf(async function () {}).constructor as new (
  body: string
) => () => Promise<unknown>;

const KNOWN_OS_ROOT_MEMBERS: Record<string, ReadonlySet<string> | 'scalar'> = {
  gadgetId: 'scalar',
  ai: new Set(['nano', 'run', 'prompt', 'master', 'createAgent', 'mapChunks', 'stats', 'onStats']),
  ui: new Set(['icon', 'bindIcons', 'toast', 'bindTabs', 'bindTelemetry']),
  worker: new Set(['create']),
  bus: new Set(['emit', 'on']),
  inbox: new Set(['onReceive']),
  outbox: new Set(['send']),
  tools: new Set(['call', 'onAction']),
  storage: new Set(['get', 'set']),
  clipboard: new Set(['copy']),
};

const KNOWN_OS_CSS_VARS = new Set<string>([
  '--os-bg',
  '--os-surface',
  '--os-surface-subtle',
  '--os-surface-elevated',
  '--os-surface-hover',
  '--os-input-bg',
  '--os-border',
  '--os-border-strong',
  '--os-specular',
  '--os-shadow-xs',
  '--os-shadow-sm',
  '--os-text',
  '--os-text-secondary',
  '--os-text-muted',
  '--os-accent',
  '--os-accent-fg',
  '--os-emerald',
  '--os-emerald-text',
  '--os-emerald-btn-text',
  '--os-emerald-soft',
  '--os-emerald-border',
  '--os-amber',
  '--os-amber-text',
  '--os-amber-btn-text',
  '--os-amber-soft',
  '--os-amber-border',
  '--os-ice',
  '--os-ice-text',
  '--os-danger',
  '--os-danger-text',
  '--os-danger-soft',
  '--os-danger-border',
  '--os-scrollbar',
  '--os-scrollbar-hover',
  '--os-table-divider',
  '--os-radius-sm',
  '--os-radius-md',
  '--os-radius-lg',
  '--os-radius-xl',
]);

export function stripHtmlCodeFences(rawText: string): string {
  const trimmed = String(rawText ?? '').trim();
  const fenced = /^```(?:html|htm|xml)?\s*\r?\n([\s\S]*?)\r?\n```\s*$/i.exec(trimmed);
  if (fenced) return fenced[1].trim();
  return trimmed
    .replace(/^```(?:html|htm|xml)?\s*\r?\n?/i, '')
    .replace(/\r?\n?```\s*$/i, '')
    .trim();
}

function lineNumberAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function isExecutableScriptTag(attrs: string): boolean {
  const typeMatch = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
  if (!typeMatch) return true;
  const rawType = (typeMatch[1] ?? typeMatch[2] ?? typeMatch[3] ?? '').trim().toLowerCase();
  return (
    rawType === '' ||
    rawType === 'text/javascript' ||
    rawType === 'application/javascript' ||
    rawType === 'module'
  );
}

export function lintGadgetHtml(
  htmlCode: string,
  options: {
    nanoTasks?: NanoTaskSpec[];
    masterTasks?: MasterTaskSpec[];
    declaredTools?: Array<Pick<DeclaredToolSpec, 'name' | 'actionName'>>;
  } = {}
): GadgetHtmlLintResult {
  const issues: GadgetHtmlLintIssue[] = [];
  const push = (issue: GadgetHtmlLintIssue) => issues.push(issue);

  if (typeof htmlCode !== 'string' || !htmlCode.trim()) {
    push({ rule: 'empty-html', blocking: true, message: 'htmlCode is empty.' });
    return { clean: false, valid: false, blockingIssues: issues, warnings: [], issues };
  }

  const trimmed = htmlCode.trim();
  const openScripts = (trimmed.match(/<script\b[^>]*>/gi) ?? []).length;
  const closeScripts = (trimmed.match(/<\/script\s*>/gi) ?? []).length;
  if (openScripts !== closeScripts) {
    push({
      rule: 'script-unclosed',
      blocking: true,
      message: `Unclosed <script> block detected (${openScripts} opening vs ${closeScripts} closing tags — output was truncated).`,
    });
  }

  const openStyles = (trimmed.match(/<style\b[^>]*>/gi) ?? []).length;
  const closeStyles = (trimmed.match(/<\/style\s*>/gi) ?? []).length;
  if (openStyles !== closeStyles) {
    push({
      rule: 'style-unclosed',
      blocking: true,
      message: `Unclosed <style> block detected (${openStyles} opening vs ${closeStyles} closing tags — output was truncated).`,
    });
  }

  const staticHtmlOnly = trimmed
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '');
  if (/\$\{\s*(?:window\.)?os\./.test(staticHtmlOnly)) {
    push({
      rule: 'unescaped-js-template-in-html',
      blocking: true,
      message:
        'Static HTML markup contains unexecuted JS template syntax "${window.os...}". In static HTML use <span data-os-icon="name" data-os-size="14"></span>; call window.os.ui.icon(...) ONLY inside <script>!',
    });
  }

  const localOsVars = new Set<string>();
  const localVarDeclRe = /(--os-[a-zA-Z0-9_-]+)\s*:/g;
  let declMatch: RegExpExecArray | null;
  while ((declMatch = localVarDeclRe.exec(trimmed)) !== null) {
    localOsVars.add(declMatch[1]);
  }
  const varUsageRe = /\bvar\(\s*(--os-[a-zA-Z0-9_-]+)\b/g;
  let varMatch: RegExpExecArray | null;
  while ((varMatch = varUsageRe.exec(trimmed)) !== null) {
    const varName = varMatch[1];
    if (varName && !KNOWN_OS_CSS_VARS.has(varName) && !localOsVars.has(varName)) {
      push({
        rule: 'undefined-os-var',
        blocking: false,
        line: lineNumberAt(trimmed, varMatch.index),
        message: `Undefined CSS variable "${varName}"; use canonical --os-* tokens from gadget-ui.css.`,
      });
    }
  }

  const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let match: RegExpExecArray | null;
  let scriptIndex = 0;
  let combinedScripts = '';

  while ((match = scriptRegex.exec(trimmed)) !== null) {
    scriptIndex += 1;
    const attrs = match[1] ?? '';
    const scriptBody = match[2] ?? '';
    if (!isExecutableScriptTag(attrs) || !scriptBody.trim()) continue;
    combinedScripts += `\n${scriptBody}`;

    const isModule = /\btype\s*=\s*["']?module["']?/i.test(attrs);
    try {
      if (isModule) {
        new AsyncFunctionCtor(scriptBody);
      } else {
        new Function(scriptBody);
      }
    } catch (err) {
      const syntaxMsg = err instanceof Error ? err.message : String(err);
      push({
        rule: 'js-syntax-error',
        blocking: true,
        line: lineNumberAt(trimmed, match.index),
        message: `JavaScript SyntaxError in inline <script #${scriptIndex}>: ${syntaxMsg}`,
      });
    }

    if (Array.isArray(options.nanoTasks) && options.nanoTasks.length > 0) {
      const validNanoIds = new Set(options.nanoTasks.map((t) => t.id));
      const nanoCallRe = /\bos\.ai\.(?:nano|run|createAgent|mapChunks)\s*\(\s*['"]([^'"]+)['"]/g;
      let callMatch: RegExpExecArray | null;
      while ((callMatch = nanoCallRe.exec(scriptBody)) !== null) {
        const calledId = callMatch[1];
        if (calledId && !validNanoIds.has(calledId)) {
          push({
            rule: 'undeclared-nano-task',
            blocking: true,
            message: `Inline <script> calls undeclared Nano task "${calledId}". Declared nanoTasks: [${Array.from(validNanoIds).join(', ')}].`,
          });
        }
      }
    }

    if (Array.isArray(options.masterTasks)) {
      const validMasterIds = new Set(options.masterTasks.map((t) => t.id));
      const masterCallRe = /\bos\.ai\.master\s*\(\s*['"]([^'"]+)['"]/g;
      let masterMatch: RegExpExecArray | null;
      while ((masterMatch = masterCallRe.exec(scriptBody)) !== null) {
        const calledMasterId = masterMatch[1];
        if (calledMasterId && !validMasterIds.has(calledMasterId)) {
          push({
            rule: 'undeclared-master-task',
            blocking: true,
            message: `Inline <script> calls undeclared Master task "${calledMasterId}".`,
          });
        }
      }
    }

    const osMemberRe = /\bwindow\.os\.([a-zA-Z_$][a-zA-Z0-9_$]*)(?:\.([a-zA-Z_$][a-zA-Z0-9_$]*))?/g;
    let memberMatch: RegExpExecArray | null;
    while ((memberMatch = osMemberRe.exec(scriptBody)) !== null) {
      const ns = memberMatch[1];
      const sub = memberMatch[2];
      const spec = KNOWN_OS_ROOT_MEMBERS[ns];
      if (!spec) {
        push({
          rule: 'unknown-os-member',
          blocking: true,
          message: `Unknown SDK namespace "window.os.${ns}".`,
        });
      } else if (spec !== 'scalar' && sub && !spec.has(sub)) {
        push({
          rule: 'unknown-os-member',
          blocking: true,
          message: `Unknown SDK method "window.os.${ns}.${sub}".`,
        });
      }
    }

    const fakeCloudCostRe = /\?\s*['"]\$0\.00['"]\s*:\s*['"]\$0\.0[1-9]['"]/g;
    if (fakeCloudCostRe.test(scriptBody)) {
      push({
        rule: 'fake-cost-literal',
        blocking: true,
        message:
          'Hardcoded fake cloud cost literal (e.g. "$0.01") detected in <script>. Use <span data-os-telemetry>AI Ready</span> or display res.modelUsed only when res.source !== "on_device".',
      });
    }
  }

  if (combinedScripts && Array.isArray(options.declaredTools) && options.declaredTools.length > 0) {
    for (const tool of options.declaredTools) {
      if (tool.actionName && !combinedScripts.includes(tool.actionName)) {
        push({
          rule: 'missing-declared-tool-handler',
          blocking: false,
          message: `Declared tool "${tool.name}" (actionName: "${tool.actionName}") is not wired via window.os.tools.onAction("${tool.actionName}", ...).`,
        });
      }
    }
  }

  const blockingIssues = issues.filter((i) => i.blocking);
  const warnings = issues.filter((i) => !i.blocking);
  return {
    clean: issues.length === 0,
    valid: blockingIssues.length === 0,
    blockingIssues,
    warnings,
    issues,
  };
}
