import type { MasterTaskSpec, NanoTaskSpec } from './gadgetSpec';

export class GadgetCompilationIntegrityError extends Error {
  readonly code = 'GADGET_COMPILATION_INTEGRITY_ERROR';
  constructor(message: string) {
    super(message);
    this.name = 'GadgetCompilationIntegrityError';
  }
}

export interface GadgetIntegrityCheckResult {
  valid: boolean;
  reason?: string;
}

const AsyncFunctionCtor = Object.getPrototypeOf(async function () {}).constructor as new (
  body: string
) => () => Promise<unknown>;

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

export function validateGadgetHtmlIntegrity(
  htmlCode: string,
  declaredNanoTasks?: NanoTaskSpec[],
  declaredMasterTasks?: MasterTaskSpec[]
): GadgetIntegrityCheckResult {
  if (typeof htmlCode !== 'string' || !htmlCode.trim()) {
    return { valid: false, reason: 'htmlCode is empty.' };
  }

  const trimmed = htmlCode.trim();
  const openScripts = (trimmed.match(/<script\b[^>]*>/gi) ?? []).length;
  const closeScripts = (trimmed.match(/<\/script\s*>/gi) ?? []).length;
  if (openScripts !== closeScripts) {
    return {
      valid: false,
      reason: `Unclosed <script> block detected (${openScripts} opening vs ${closeScripts} closing tags — output was truncated).`,
    };
  }

  const openStyles = (trimmed.match(/<style\b[^>]*>/gi) ?? []).length;
  const closeStyles = (trimmed.match(/<\/style\s*>/gi) ?? []).length;
  if (openStyles !== closeStyles) {
    return {
      valid: false,
      reason: `Unclosed <style> block detected (${openStyles} opening vs ${closeStyles} closing tags — output was truncated).`,
    };
  }

  const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let match: RegExpExecArray | null;
  let scriptIndex = 0;

  while ((match = scriptRegex.exec(trimmed)) !== null) {
    scriptIndex += 1;
    const attrs = match[1] ?? '';
    const scriptBody = match[2] ?? '';
    if (!isExecutableScriptTag(attrs) || !scriptBody.trim()) continue;

    const isModule = /\btype\s*=\s*["']?module["']?/i.test(attrs);
    try {
      if (isModule) {
        new AsyncFunctionCtor(scriptBody);
      } else {
        new Function(scriptBody);
      }
    } catch (err) {
      const syntaxMsg = err instanceof Error ? err.message : String(err);
      return {
        valid: false,
        reason: `JavaScript SyntaxError in inline <script #${scriptIndex}>: ${syntaxMsg}`,
      };
    }

    if (Array.isArray(declaredNanoTasks) && declaredNanoTasks.length > 0) {
      const validNanoIds = new Set(declaredNanoTasks.map((t) => t.id));
      const nanoCallRe = /\bos\.ai\.(?:nano|run)\s*\(\s*['"]([^'"]+)['"]/g;
      let callMatch: RegExpExecArray | null;
      while ((callMatch = nanoCallRe.exec(scriptBody)) !== null) {
        const calledId = callMatch[1];
        if (calledId && !validNanoIds.has(calledId)) {
          return {
            valid: false,
            reason: `Inline <script> calls undeclared Nano task "${calledId}". Declared nanoTasks: [${Array.from(validNanoIds).join(', ')}].`,
          };
        }
      }
    }

    if (Array.isArray(declaredMasterTasks)) {
      const validMasterIds = new Set(declaredMasterTasks.map((t) => t.id));
      const masterCallRe = /\bos\.ai\.master\s*\(\s*['"]([^'"]+)['"]/g;
      let masterMatch: RegExpExecArray | null;
      while ((masterMatch = masterCallRe.exec(scriptBody)) !== null) {
        const calledMasterId = masterMatch[1];
        if (calledMasterId && !validMasterIds.has(calledMasterId)) {
          return {
            valid: false,
            reason: `Inline <script> calls undeclared Master task "${calledMasterId}".`,
          };
        }
      }
    }
  }

  return { valid: true };
}
