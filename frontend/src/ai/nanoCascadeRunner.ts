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
import { getBrowserLanguageModel } from './localNanoRuntime';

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

  const expectedModalities: Array<{ type: 'text' | 'image' }> = normalizedImage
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

  const parts: Part[] = [];
  if (rawText) parts.push({ type: 'text', text: rawText });
  if (normalizedImage) parts.push({ type: 'inlineData', inlineData: normalizedImage });

  let textOut = '';
  let sourceOut: 'on_device' | 'in_cloud_fallback' = 'on_device';
  let executed = false;

  if (normalizedImage) {
    const directLM = getBrowserLanguageModel();
    if (directLM && typeof directLM.availability === 'function') {
      try {
        const visionAvail = await directLM.availability({
          expectedInputs: expectedModalities,
          expectedOutputs: [{ type: 'text' }],
        });
        if (visionAvail === 'downloadable' || visionAvail === 'after-download') {
          const warm = await directLM.create({
            expectedInputs: expectedModalities,
            expectedOutputs: [{ type: 'text' }],
          });
          warm.destroy?.();
        }
      } catch {
        // Proceed to hybrid cascade
      }
    }
  }

  // Priority 1: Firebase AI Logic PREFER_ON_DEVICE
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
    if (isCustomModelProviderActive() && !getBrowserLanguageModel()) {
      throw firebaseErr;
    }
  }

  // Priority 2: Direct Chrome Built-in Gemini Nano (window.LanguageModel — $0.00 local, full multimodal + multilingual)
  if (!executed) {
    const directLM = getBrowserLanguageModel();
    if (directLM) {
      try {
        const avail =
          typeof directLM.availability === 'function'
            ? await directLM.availability({ expectedInputs: expectedModalities })
            : 'available';
        if (avail !== 'unavailable' && avail !== 'no') {
          const session = await directLM.create({
            expectedInputs: expectedModalities,
            expectedOutputs: [{ type: 'text' }],
            ...(systemPrompt
              ? { initialPrompts: [{ role: 'system', content: [{ type: 'text', value: systemPrompt }] }] }
              : {}),
          });
          try {
            const userContent: Array<{ type: string; value: unknown }> = [];
            if (rawText) userContent.push({ type: 'text', value: rawText });
            if (normalizedImage) {
              const blobRes = await fetch(`data:${normalizedImage.mimeType};base64,${normalizedImage.data}`);
              const blob = await blobRes.blob();
              const bitmap = typeof createImageBitmap === 'function' ? await createImageBitmap(blob) : blob;
              userContent.push({ type: 'image', value: bitmap });
            }
            textOut = await session.prompt(
              [{ role: 'user', content: userContent }],
              jsonConstraint ? { responseConstraint: jsonConstraint } : undefined
            );
            sourceOut = 'on_device';
            executed = true;
          } finally {
            session.destroy?.();
          }
        }
      } catch {
        // Local Prompt API unavailable in this browser; proceed to Priority 3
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
          inlineImage: normalizedImage,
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
