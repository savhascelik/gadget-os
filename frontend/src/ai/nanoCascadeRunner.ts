import { InferenceMode, InferenceSource, ThinkingLevel, type ObjectSchema, type Part } from 'firebase/ai';
import { callServerCloudAi } from '../api/creditsAiClient';
import { ensureOfflineSession, getStoredSessionToken } from '../api/offlineVault';
import { isAuthenticatedSession } from '../api/types';
import type { FrontendEnv } from '../config/env';
import {
  dispatchOpenNanoFlagsGuide,
  isCustomModelProviderActive,
  LocalNanoSetupRequiredError,
  resolveGenerativeModel,
} from './firebaseClient';
import { getBrowserLanguageModel, transcodeWebpToJpegIfNeeded } from './localNanoRuntime';
import { executeWithPooledNanoSession } from './nanoSessionPool';

export interface ThreeStageCascadeParams {
  cfg: FrontendEnv;
  rawText: string;
  systemPrompt: string;
  normalizedImage?: { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; data: string };
  jsonConstraint?: Record<string, unknown>;
  firebaseSchema?: ObjectSchema;
  expectJsonMime: boolean;
}

export async function executeThreeStageNanoCascade(
  params: ThreeStageCascadeParams
): Promise<{
  rawJsonText: string;
  resolvedSource: 'on_device' | 'in_cloud_fallback';
  modelUsed: string;
}> {
  const {
    cfg,
    rawText,
    systemPrompt,
    normalizedImage,
    jsonConstraint,
    firebaseSchema,
    expectJsonMime,
  } = params;

  const effectiveImage = normalizedImage
    ? await transcodeWebpToJpegIfNeeded(normalizedImage)
    : undefined;

  const expectedModalities: Array<{ type: 'text' | 'image' }> = effectiveImage
    ? [{ type: 'text' }, { type: 'image' }]
    : [{ type: 'text' }];

  const cloudSystemInstruction =
    jsonConstraint && !firebaseSchema
      ? [
          systemPrompt,
          `Return strictly valid JSON conforming to this JSON Schema:\n${JSON.stringify(jsonConstraint)}`,
        ]
          .filter(Boolean)
          .join('\n\n')
      : systemPrompt;

  // Hermetic unit test path ONLY (when setModelProviderForTesting is active in Vitest).
  // In real browsers, client-to-Firebase cloud calls are NEVER allowed so every cloud token
  // is strictly gated by Backend Auth + Wallet + Rate Limiter + Daily Hard Cap (/api/v1/ai/jobs).
  if (isCustomModelProviderActive()) {
    const parts: Part[] = [];
    if (rawText) parts.push({ type: 'text', text: rawText });
    if (effectiveImage) parts.push({ type: 'inlineData', inlineData: effectiveImage });

    try {
      const model = resolveGenerativeModel(
        {
          mode: InferenceMode.PREFER_ON_DEVICE,
          onDeviceParams: {
            createOptions: {
              expectedInputs: expectedModalities,
              expectedOutputs: [{ type: 'text' }],
              ...(systemPrompt
                ? { initialPrompts: [{ role: 'system', content: systemPrompt } as unknown as never] }
                : {}),
            },
            ...(jsonConstraint ? { promptOptions: { responseConstraint: jsonConstraint } } : {}),
          },
          inCloudParams: {
            model: cfg.fallbackModel,
            ...(cloudSystemInstruction ? { systemInstruction: cloudSystemInstruction } : {}),
            generationConfig: {
              ...(expectJsonMime ? { responseMimeType: 'application/json' } : {}),
              ...(firebaseSchema ? { responseSchema: firebaseSchema } : {}),
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
            },
          },
        },
        cfg
      );

      const result = await model.generateContent({ contents: [{ role: 'user', parts }] });
      const isCloud = result.response.inferenceSource === InferenceSource.IN_CLOUD;
      return {
        rawJsonText: result.response.text(),
        resolvedSource: isCloud ? 'in_cloud_fallback' : 'on_device',
        modelUsed: isCloud ? cfg.fallbackModel : 'gemini-nano',
      };
    } catch (firebaseErr) {
      const directLM = getBrowserLanguageModel();
      if (!directLM) {
        throw firebaseErr;
      }
      const userContent: Array<{ type: string; value: unknown }> = [];
      if (rawText) userContent.push({ type: 'text', value: rawText });
      if (effectiveImage) {
        const blobRes = await fetch(`data:${effectiveImage.mimeType};base64,${effectiveImage.data}`);
        const blob = await blobRes.blob();
        const bitmap = typeof createImageBitmap === 'function' ? await createImageBitmap(blob) : blob;
        userContent.push({ type: 'image', value: bitmap });
      }
      const rawJsonText = await executeWithPooledNanoSession({
        directLM,
        expectedModalities,
        systemPrompt,
        userContent,
        jsonConstraint,
      });
      return {
        rawJsonText,
        resolvedSource: 'on_device',
        modelUsed: 'gemini-nano',
      };
    }
  }

  // Production Path 1: On-Device Chrome Built-in Gemini Nano (window.LanguageModel — $0.00, 0 network bytes)
  const directLM = getBrowserLanguageModel();
  if (directLM) {
    const avail =
      typeof directLM.availability === 'function'
        ? await directLM.availability({
            expectedInputs: expectedModalities,
            expectedOutputs: [{ type: 'text' }],
          })
        : 'available';

    if (avail === 'unavailable' || avail === 'no') {
      dispatchOpenNanoFlagsGuide();
      throw new LocalNanoSetupRequiredError(
        effectiveImage
          ? 'Multimodal Gemini Nano Vision flag (chrome://flags/#prompt-api-for-gemini-nano-multimodal-input) is disabled in Chrome. Enable it to run image tasks on Local Gemini Nano.'
          : undefined
      );
    }

    const userContent: Array<{ type: string; value: unknown }> = [];
    if (rawText) userContent.push({ type: 'text', value: rawText });
    if (effectiveImage) {
      const blobRes = await fetch(`data:${effectiveImage.mimeType};base64,${effectiveImage.data}`);
      const blob = await blobRes.blob();
      const bitmap = typeof createImageBitmap === 'function' ? await createImageBitmap(blob) : blob;
      userContent.push({ type: 'image', value: bitmap });
    }

    const rawJsonText = await executeWithPooledNanoSession({
      directLM,
      expectedModalities,
      systemPrompt,
      userContent,
      jsonConstraint,
    });

    return {
      rawJsonText,
      resolvedSource: 'on_device',
      modelUsed: 'gemini-nano',
    };
  }

  // Production Path 2: Authenticated Backend Job Queue ONLY (/api/v1/ai/jobs -> Auth + Wallet + Daily Hard Cap)
  // Unauthenticated guests / bots NEVER trigger any cloud call.
  const token = getStoredSessionToken();
  const canUseServerSafetyNet =
    Boolean(token && !token.startsWith('offline_')) &&
    isAuthenticatedSession(ensureOfflineSession());

  if (canUseServerSafetyNet) {
    try {
      const fallbackRes = await callServerCloudAi({
        taskType: 'nano_fallback',
        systemInstruction: cloudSystemInstruction,
        prompt: rawText || 'Analyze the attached image.',
        responseJsonSchema: firebaseSchema
          ? (JSON.parse(JSON.stringify(firebaseSchema)) as Record<string, unknown>)
          : undefined,
        inlineImage: effectiveImage,
      });
      return {
        rawJsonText: fallbackRes.text,
        resolvedSource: 'in_cloud_fallback',
        modelUsed: fallbackRes.modelUsed || cfg.fallbackModel,
      };
    } catch (cloudErr) {
      const status = (cloudErr as { status?: number })?.status;
      if (status !== 401 && status !== 403) throw cloudErr;
    }
  }

  dispatchOpenNanoFlagsGuide();
  throw new LocalNanoSetupRequiredError();
}
