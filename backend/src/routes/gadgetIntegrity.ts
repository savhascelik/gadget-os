import vm from 'node:vm';

export interface ServerHtmlIntegrityResult {
  valid: boolean;
  reason?: string;
}

function isExecutableScriptAttr(attrs: string): boolean {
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

export function validateStoredGadgetHtml(htmlCode: string): ServerHtmlIntegrityResult {
  if (typeof htmlCode !== 'string' || !htmlCode.trim()) {
    return { valid: false, reason: 'htmlCode must be a non-empty string.' };
  }

  const openScripts = (htmlCode.match(/<script\b[^>]*>/gi) ?? []).length;
  const closeScripts = (htmlCode.match(/<\/script\s*>/gi) ?? []).length;
  if (openScripts !== closeScripts) {
    return {
      valid: false,
      reason: `Unclosed <script> tag detected (${openScripts} open vs ${closeScripts} close).`,
    };
  }

  const openStyles = (htmlCode.match(/<style\b[^>]*>/gi) ?? []).length;
  const closeStyles = (htmlCode.match(/<\/style\s*>/gi) ?? []).length;
  if (openStyles !== closeStyles) {
    return {
      valid: false,
      reason: `Unclosed <style> tag detected (${openStyles} open vs ${closeStyles} close).`,
    };
  }

  const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = scriptRegex.exec(htmlCode)) !== null) {
    idx += 1;
    const attrs = match[1] ?? '';
    const body = match[2] ?? '';
    if (!isExecutableScriptAttr(attrs) || !body.trim()) continue;

    const isModule = /\btype\s*=\s*["']?module["']?/i.test(attrs);
    try {
      const wrapped = isModule ? `(async () => {\n${body}\n})` : body;
      new vm.Script(wrapped, { filename: `gadget-inline-script-${idx}.js` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        valid: false,
        reason: `JavaScript SyntaxError in inline <script #${idx}>: ${msg}`,
      };
    }
  }

  return { valid: true };
}
