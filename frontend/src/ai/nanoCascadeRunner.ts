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

  // When Chrome's built-in LanguageModel API is present on this desktop browser,
  // ALWAYS execute on Gemini Nano — NEVER silently switch models to Cloud Gemini behind the scenes!
  if (!isCustomModelProviderActive()) {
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
  }

  // Cross-browser / Mobile fallback path (ONLY reached when window.LanguageModel does not exist on the platform, or in custom test providers)
  const cloudSystemInstruction =
    jsonConstraint && !firebaseSchema
      ? [
          systemPrompt,
          `Return strictly valid JSON conforming to this JSON Schema:\n${JSON.stringify(jsonConstraint)}`,
        ]
          .filter(Boolean)
          .join('\n\n')
      : systemPrompt;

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
    if (isCustomModelProviderActive()) {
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

  const token = getStoredSessionToken();
  const canUseServerSafetyNet =
    !isCustomModelProviderActive() &&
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
