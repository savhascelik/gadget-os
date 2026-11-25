import { env, type FrontendEnv } from '../config/env';

export interface UiDictionary {
  brand: {
    name: string;
    tagline: string;
    domain: string;
  };
  menuBar: {
    nanoReady: string;
    nanoWarming: (percent: number) => string;
    nanoFallback: string;
    nanoIdle: string;
    warmupAction: string;
    ledgerSummary: (cloudCompiles: number, localRuns: number, usdSaved: string) => string;
    guestSession: string;
    judgeSession: string;
    claimedSession: string;
    judgeQuickStart: string;
    claimAccount: string;
    configureCloud: string;
    switchToLight: string;
    switchToDark: string;
  };
  windowChrome: {
    localBadge: string;
    cloudFallbackBadge: string;
    masterBadge: string;
    inspectBrain: string;
    shareLink: string;
    popOutTab: string;
    minimize: string;
    maximize: string;
    close: string;
    forkToDesktop: string;
    runLocallyFree: string;
  };
  brainDrawer: {
    heading: string;
    subheading: string;
    masterCardTitle: string;
    masterCardBadge: string;
    nanoCardTitle: string;
    nanoCardBadge: string;
    deterministicLabel: string;
    nanoInstructionLabel: string;
    lockedSchemaLabel: string;
    escalationLabel: string;
    refinePlaceholder: string;
    refineSubmit: string;
    recompiling: string;
  };
  commandDock: {
    createPlaceholder: string;
    spotlightPlaceholder: string;
    buildButton: string;
    runCodeModeButton: string;
    compilingStepOne: string;
    compilingStepTwo: string;
    quotaRemaining: (remaining: number, limit: number) => string;
  };
  setupBanner: {
    missingFirebaseTitle: string;
    missingFirebaseBody: string;
    localChromeNanoAvailable: string;
  };
  errors: {
    cloudCredentialsRequired: string;
    quotaExceeded: string;
    taskNotFound: string;
    toolNotFound: string;
    sandboxTimeout: string;
  };
}

export function createEnDictionary(cfg: FrontendEnv = env): UiDictionary {
  return {
    brand: {
      name: cfg.appName,
      tagline: cfg.appTagline,
      domain: cfg.appDomain,
    },
    menuBar: {
      nanoReady: 'Local Nano Ready ($0.00)',
      nanoWarming: (percent: number) => `Warming Local Nano (${percent}%)`,
      nanoFallback: 'Hybrid Cloud Safety Net',
      nanoIdle: 'Initialize Local Nano',
      warmupAction: 'Warm Up On-Device Model',
      ledgerSummary: (cloudCompiles: number, localRuns: number, usdSaved: string) =>
        `${cloudCompiles} Cloud ${cloudCompiles === 1 ? 'Build' : 'Builds'} · ${localRuns} Free Local ${localRuns === 1 ? 'Run' : 'Runs'} · $${usdSaved} Saved`,
      guestSession: 'Guest Workspace',
      judgeSession: 'Judge Workspace',
      claimedSession: 'Verified Workspace',
      judgeQuickStart: 'Judge Instant Access',
      claimAccount: 'Save Workspace',
      configureCloud: 'Cloud AI Setup',
      switchToLight: 'Switch to Light Mode',
      switchToDark: 'Switch to Dark Mode',
    },
    windowChrome: {
      localBadge: 'Local Nano · $0.00',
      cloudFallbackBadge: 'Cloud Safety Net',
      masterBadge: 'Cloud Master',
      inspectBrain: 'Inspect Brain',
      shareLink: 'Share Link',
      popOutTab: 'Open in New Tab',
      minimize: 'Minimize Window',
      maximize: 'Toggle Maximize',
      close: 'Close Window',
      forkToDesktop: 'Fork to My Desktop',
      runLocallyFree: 'Run Locally ($0.00)',
    },
    brainDrawer: {
      heading: 'Hybrid Architecture Blueprint',
      subheading: 'Built once in the cloud. Executed locally on-device with locked JSON grammar.',
      masterCardTitle: `Cloud Master (${cfg.architectModel})`,
      masterCardBadge: 'Compiled Once',
      nanoCardTitle: 'Local Gemini Nano Apprentice',
      nanoCardBadge: 'Runs Forever at $0.00',
      deterministicLabel: 'Deterministic Client Logic',
      nanoInstructionLabel: '3B Micro-Task Instruction',
      lockedSchemaLabel: 'Grammar-Locked JSON Fields',
      escalationLabel: 'Cloud Master Escalation Path',
      refinePlaceholder: 'Ask Cloud Master to refine this Gadget or add a new capability...',
      refineSubmit: 'Recompile Gadget',
      recompiling: 'Cloud Master is updating UI and Nano schema...',
    },
    commandDock: {
      createPlaceholder: 'Describe a new Gadget to build once and run locally for $0...',
      spotlightPlaceholder: 'Run an action across installed Gadgets or build a new app...',
      buildButton: 'Compile Gadget',
      runCodeModeButton: 'Execute Action',
      compilingStepOne: 'Step 1: Cloud Master designing UI and calibrating 3B Nano schema...',
      compilingStepTwo: 'Step 2: Installed on Desktop and ready to run locally for $0.00.',
      quotaRemaining: (remaining: number, limit: number) => `${remaining}/${limit} daily Cloud builds remaining`,
    },
    setupBanner: {
      missingFirebaseTitle: 'Firebase AI Logic Credentials Required for Cloud Compilation',
      missingFirebaseBody:
        'Add VITE_FIREBASE_API_KEY, VITE_FIREBASE_PROJECT_ID, and VITE_FIREBASE_APP_ID in .env to enable Cloud Master compilation and Cloud fallback.',
      localChromeNanoAvailable:
        'Built-in Chrome LanguageModel detected: pre-installed Gadgets can execute locally right now.',
    },
    errors: {
      cloudCredentialsRequired:
        'Cloud Master requires Firebase AI Logic credentials in .env (VITE_FIREBASE_API_KEY, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID).',
      quotaExceeded: 'Daily Cloud compilation quota reached for this guest session.',
      taskNotFound: 'Requested AI task ID is not defined in this Gadget specification.',
      toolNotFound: 'Requested tool is not registered in the OS Tool Registry.',
      sandboxTimeout: 'Sandboxed Gadget RPC call timed out.',
    },
  };
}

export const en: UiDictionary = createEnDictionary(env);
