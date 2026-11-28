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
): Promise<{ rawJsonText: string; resolvedSource: 'on_device' | 'in_cloud_fallback' }> {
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

  let textOut = '';
  let sourceOut: 'on_device' | 'in_cloud_fallback' = 'on_device';
  let executed = false;

  // Priority 1: Direct Chrome Built-in Gemini Nano (window.LanguageModel — $0.00 local, LRU session.clone() pool)
  // Running native Chrome LanguageModel FIRST guarantees we never silently leak to Cloud Gemini when on-device Nano is available!
  if (!isCustomModelProviderActive()) {
    const directLM = getBrowserLanguageModel();
    if (directLM) {
      try {
        const avail =
          typeof directLM.availability === 'function'
            ? await directLM.availability({
                expectedInputs: expectedModalities,
                expectedOutputs: [{ type: 'text' }],
              })
            : 'available';
        if (avail !== 'unavailable' && avail !== 'no') {
          const userContent: Array<{ type: string; value: unknown }> = [];
          if (rawText) userContent.push({ type: 'text', value: rawText });
          if (effectiveImage) {
            const blobRes = await fetch(`data:${effectiveImage.mimeType};base64,${effectiveImage.data}`);
            const blob = await blobRes.blob();
            const bitmap = typeof createImageBitmap === 'function' ? await createImageBitmap(blob) : blob;
            userContent.push({ type: 'image', value: bitmap });
          }
          textOut = await executeWithPooledNanoSession({
            directLM,
            expectedModalities,
            systemPrompt,
            userContent,
            jsonConstraint,
          });
          sourceOut = 'on_device';
          executed = true;
        }
      } catch {
        // Local Prompt API unavailable or rejected modality in this browser; proceed to Firebase Hybrid / Cloud fallback
      }
    }
  }

  // Priority 2: Firebase AI Logic PREFER_ON_DEVICE (handles custom test providers & automatic Gemini Flash Lite cloud fallback)
  if (!executed) {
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
                ? { initialPrompts: [{ role: 'system', content: [{ type: 'text', value: systemPrompt }] }] }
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
      textOut = result.response.text();
      sourceOut =
        result.response.inferenceSource === InferenceSource.IN_CLOUD ? 'in_cloud_fallback' : 'on_device';
      executed = true;
    } catch (firebaseErr) {
      if (isCustomModelProviderActive()) {
        if (!getBrowserLanguageModel()) {
          throw firebaseErr;
        }
        // Custom test provider threw (e.g. simulated 403 App Check) while window.LanguageModel mock is present
        const directLM = getBrowserLanguageModel();
        if (directLM) {
          try {
            const avail =
              typeof directLM.availability === 'function'
                ? await directLM.availability({ expectedInputs: expectedModalities })
                : 'available';
            if (avail !== 'unavailable' && avail !== 'no') {
              const userContent: Array<{ type: string; value: unknown }> = [];
              if (rawText) userContent.push({ type: 'text', value: rawText });
              if (effectiveImage) {
                const blobRes = await fetch(`data:${effectiveImage.mimeType};base64,${effectiveImage.data}`);
                const blob = await blobRes.blob();
                const bitmap = typeof createImageBitmap === 'function' ? await createImageBitmap(blob) : blob;
                userContent.push({ type: 'image', value: bitmap });
              }
              textOut = await executeWithPooledNanoSession({
                directLM,
                expectedModalities,
                systemPrompt,
                userContent,
                jsonConstraint,
              });
              sourceOut = 'on_device';
              executed = true;
            }
          } catch {
            // Proceed to Priority 3
          }
        }
      }
    }
  }

  // Priority 3: Transparent Authenticated Backend Hybrid Safety Net (/api/v1/ai/jobs -> role fallbackModel)
  if (!executed) {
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
        textOut = fallbackRes.text;
        sourceOut = 'in_cloud_fallback';
        executed = true;
      } catch (cloudErr) {
        const status = (cloudErr as { status?: number })?.status;
        if (status !== 401 && status !== 403) throw cloudErr;
      }
    }
  }

  if (!executed) {
    dispatchOpenNanoFlagsGuide();
    throw new LocalNanoSetupRequiredError();
  }

  return { rawJsonText: textOut, resolvedSource: sourceOut };
}
