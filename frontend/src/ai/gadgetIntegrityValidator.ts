import type { DeclaredToolSpec, MasterTaskSpec, NanoTaskSpec } from './gadgetSpec';
import { lintGadgetHtml } from './gadgetHtmlLinter';

export { lintGadgetHtml, stripHtmlCodeFences } from './gadgetHtmlLinter';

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
  warnings?: string[];
}

export function validateGadgetHtmlIntegrity(
  htmlCode: string,
  declaredNanoTasks?: NanoTaskSpec[],
  declaredMasterTasks?: MasterTaskSpec[],
  declaredTools?: Array<Pick<DeclaredToolSpec, 'name' | 'actionName'>>
): GadgetIntegrityCheckResult {
  const lint = lintGadgetHtml(htmlCode, {
    nanoTasks: declaredNanoTasks,
    masterTasks: declaredMasterTasks,
    declaredTools,
  });

  if (!lint.valid) {
    return {
      valid: false,
      reason: lint.blockingIssues.map((i) => i.message).join(' | '),
      warnings: lint.warnings.map((w) => w.message),
    };
  }

  return {
    valid: true,
    warnings: lint.warnings.map((w) => w.message),
  };
}
