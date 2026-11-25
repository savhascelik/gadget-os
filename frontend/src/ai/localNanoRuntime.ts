import {
  assertActiveGeminiModel,
  isFirebaseConfigured,
  type FrontendEnv,
} from '../config/env';
import { getEffectiveEnv } from '../config/runtimeKeys';

const SUPPORTED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export interface BrowserLanguageModelSession {
  prompt(
    input: string | Array<{ role: string; content: Array<{ type: string; value: unknown }> }>,
    options?: { responseConstraint?: object }
  ): Promise<string>;
  destroy?: () => void;
}

export interface BrowserLanguageModelStatic {
  availability?: (options?: Record<string, unknown>) => Promise<string>;
  create(options?: {
    expectedInputs?: Array<Record<string, unknown>>;
    expectedOutputs?: Array<Record<string, unknown>>;
    initialPrompts?: Array<{ role: string; content: Array<{ type: string; value: string }> }>;
    monitor?: (m: {
      addEventListener: (ev: 'downloadprogress', cb: (e: { loaded: number }) => void) => void;
    }) => void;
  }): Promise<BrowserLanguageModelSession>;
}

export type LocalNanoAvailability = 'available' | 'downloadable' | 'downloading' | 'unavailable';

export function getBrowserLanguageModel(): BrowserLanguageModelStatic | null {
  const g = globalThis as unknown as {
    LanguageModel?: BrowserLanguageModelStatic;
    ai?: { languageModel?: BrowserLanguageModelStatic };
  };
  return g.LanguageModel ?? g.ai?.languageModel ?? null;
}

export function isDirectChromeNanoAvailable(): boolean {
  return getBrowserLanguageModel() !== null;
}

export async function probeLocalNanoAvailability(): Promise<LocalNanoAvailability> {
  const directLM = getBrowserLanguageModel();
  if (!directLM) return 'unavailable';
  if (typeof directLM.availability !== 'function') {
    return 'available';
  }
  try {
    const status = await directLM.availability({
      expectedInputs: [{ type: 'text', languages: ['en'] }],
      expectedOutputs: [{ type: 'text', languages: ['en'] }],
    });
    if (status === 'available' || status === 'readily') return 'available';
    if (status === 'downloadable' || status === 'after-download') return 'downloadable';
    if (status === 'downloading') return 'downloading';
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export function normalizeInlineImageData(
  imageBase64: string,
  explicitMimeType?: string
): { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; data: string } {
  let cleanBase64 = imageBase64.trim();
  let detectedMime = explicitMimeType?.trim().toLowerCase() ?? '';

  const dataUrlMatch = /^data:([^;]+);base64,(.+)$/s.exec(cleanBase64);
  if (dataUrlMatch) {
    detectedMime = detectedMime || dataUrlMatch[1].trim().toLowerCase();
    cleanBase64 = dataUrlMatch[2].trim();
  }

  if (!detectedMime || detectedMime === 'image/jpg') {
    detectedMime = 'image/jpeg';
  }

  if (!SUPPORTED_IMAGE_MIME_TYPES.has(detectedMime)) {
    throw new Error(
      `Unsupported image MIME type "${detectedMime}". Supported formats are image/jpeg, image/png, and image/webp.`
    );
  }

  return {
    mimeType: detectedMime as 'image/jpeg' | 'image/png' | 'image/webp',
    data: cleanBase64.replace(/\s+/g, ''),
  };
}

export function stripJsonCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

export async function warmupOnDeviceModel(
  onProgress?: (percent: number) => void,
  cfg: FrontendEnv = getEffectiveEnv()
): Promise<{
  ready: boolean;
  provider: 'firebase_hybrid' | 'chrome_language_model' | 'unavailable';
  availability?: LocalNanoAvailability;
}> {
  assertActiveGeminiModel(cfg.fallbackModel, 'VITE_FALLBACK_MODEL');

  const directLM = getBrowserLanguageModel();
  if (directLM) {
    const avail = await probeLocalNanoAvailability();
    if (avail === 'unavailable') {
      return { ready: false, provider: 'unavailable', availability: 'unavailable' };
    }
    const session = await directLM.create({
      expectedInputs: [{ type: 'text', languages: ['en'] }],
      expectedOutputs: [{ type: 'text', languages: ['en'] }],
      monitor: (m) => {
        m.addEventListener('downloadprogress', (e) => {
          const pct = Math.max(0, Math.min(100, Math.round((e.loaded ?? 0) * 100)));
          onProgress?.(pct);
        });
      },
    });
    session.destroy?.();
    onProgress?.(100);
    return {
      ready: true,
      provider: isFirebaseConfigured(cfg) ? 'firebase_hybrid' : 'chrome_language_model',
      availability: 'available',
    };
  }

  return { ready: false, provider: 'unavailable', availability: 'unavailable' };
}
