import type { BackendEnv } from '../config/env.js';

export interface UpstreamAiResult {
  text: string;
  modelUsed: string;
  promptTokens: number;
  completionTokens: number;
}

export interface UpstreamAiFailure {
  ok: false;
  status: number;
  reason?: 'MAX_TOKENS' | 'EMPTY_OUTPUT';
}

export interface UpstreamInlineImage {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  data: string;
}

const SUPPORTED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_INLINE_BASE64_CHARS = 6_000_000;

export function sanitizeUpstreamInlineImage(raw: unknown): UpstreamInlineImage | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as { mimeType?: unknown; data?: unknown };
  if (typeof obj.data !== 'string' || !obj.data.trim()) return undefined;

  let mime = typeof obj.mimeType === 'string' ? obj.mimeType.trim().toLowerCase() : 'image/png';
  let base64 = obj.data.trim();
  const dataUriMatch = /^data:([^;]+);base64,(.+)$/is.exec(base64);
  if (dataUriMatch) {
    mime = dataUriMatch[1].trim().toLowerCase();
    base64 = dataUriMatch[2].trim();
  }
  if (mime === 'image/jpg') mime = 'image/jpeg';
  if (!SUPPORTED_IMAGE_MIMES.has(mime)) return undefined;

  const cleaned = base64.replace(/\s+/g, '');
  if (!cleaned || cleaned.length > MAX_INLINE_BASE64_CHARS) return undefined;
  return { mimeType: mime as UpstreamInlineImage['mimeType'], data: cleaned };
}

interface CachedAppCheckToken { token: string; expiresAtMs: number }
const appCheckCache = new Map<string, CachedAppCheckToken>();
export function clearAppCheckTokenCache(): void { appCheckCache.clear(); }

async function resolveFirebaseAppCheckToken(
  fetchImpl: typeof fetch,
  cfg: BackendEnv
): Promise<string | null> {
  if (!cfg.firebaseProjectId || !cfg.firebaseAppId || !cfg.firebaseAppCheckDebugToken) {
    return null;
  }

  const cacheKey = `${cfg.firebaseProjectId}:${cfg.firebaseAppId}:${cfg.firebaseAppCheckDebugToken}`;
  const cached = appCheckCache.get(cacheKey);
  if (cached && cached.expiresAtMs > Date.now()) {
    return cached.token;
  }

  const exchangeUrl = `https://content-firebaseappcheck.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.firebaseProjectId
  )}/apps/${encodeURIComponent(cfg.firebaseAppId)}:exchangeDebugToken?key=${encodeURIComponent(
    cfg.firebaseApiKey
  )}`;

  try {
    const res = await fetchImpl(exchangeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ debug_token: cfg.firebaseAppCheckDebugToken }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { token?: string };
    if (typeof json.token === 'string' && json.token.trim()) {
      const token = json.token.trim();
      appCheckCache.set(cacheKey, {
        token,
        expiresAtMs: Date.now() + 50 * 60_000,
      });
      return token;
    }
  } catch {
    return null;
  }
  return null;
}

function buildGeminiUserParts(
  prompt: string,
  inlineImage?: UpstreamInlineImage
): Array<Record<string, unknown>> {
  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  if (inlineImage) {
    parts.push({ inlineData: { mimeType: inlineImage.mimeType, data: inlineImage.data } });
  }
  return parts;
}

interface RawGeminiCandidateResponse {
  candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string }> } }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
}

function parseGeminiCandidateResponse(
  json: RawGeminiCandidateResponse,
  targetModel: string,
  systemInstruction: string | undefined,
  prompt: string
): { ok: true; data: UpstreamAiResult } | UpstreamAiFailure {
  const finishReason = String(json.candidates?.[0]?.finishReason ?? '').toUpperCase();
  if (finishReason === 'MAX_TOKENS') {
    return { ok: false, status: 502, reason: 'MAX_TOKENS' };
  }

  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!text.trim()) {
    return { ok: false, status: 502, reason: 'EMPTY_OUTPUT' };
  }

  const promptTokens =
    json.usageMetadata?.promptTokenCount ??
    Math.max(1, Math.ceil(((systemInstruction?.length ?? 0) + prompt.length) / 4));
  const hasOutMeta =
    typeof json.usageMetadata?.candidatesTokenCount === 'number' ||
    typeof json.usageMetadata?.thoughtsTokenCount === 'number';
  const completionTokens = hasOutMeta
    ? (json.usageMetadata?.candidatesTokenCount ?? 0) + (json.usageMetadata?.thoughtsTokenCount ?? 0)
    : Math.max(1, Math.ceil(text.length / 4));

  return { ok: true, data: { text, modelUsed: targetModel, promptTokens, completionTokens } };
}

export async function callCarbonOpenAiCompatible(
  fetchImpl: typeof fetch,
  cfg: BackendEnv,
  systemInstruction: string | undefined,
  prompt: string,
  responseJsonSchema: Record<string, unknown> | undefined,
  inlineImage?: UpstreamInlineImage,
  maxOutputTokens = 65536
): Promise<{ ok: true; data: UpstreamAiResult } | UpstreamAiFailure> {
  const url = `${cfg.carbonApiBaseUrl.replace(/\/+$/, '')}/chat/completions`;
  const messages: Array<{ role: string; content: unknown }> = [];
  if (systemInstruction?.trim()) {
    messages.push({ role: 'system', content: systemInstruction });
  }
  messages.push({
    role: 'user',
    content: inlineImage
      ? [
          { type: 'text', text: prompt },
          {
            type: 'image_url',
            image_url: { url: `data:${inlineImage.mimeType};base64,${inlineImage.data}` },
          },
        ]
      : prompt,
  });

  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.carbonApiKey}`,
    },
    body: JSON.stringify({
      model: cfg.carbonModelId,
      messages,
      max_tokens: maxOutputTokens,
      ...(responseJsonSchema ? { response_format: { type: 'json_object' } } : {}),
    }),
  });

  if (!res.ok) return { ok: false, status: res.status };
  const json = (await res.json()) as {
    model?: string;
    choices?: Array<{ finish_reason?: string; message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const finishReason = String(json.choices?.[0]?.finish_reason ?? '').toLowerCase();
  if (finishReason === 'length' || finishReason === 'max_tokens') {
    return { ok: false, status: 502, reason: 'MAX_TOKENS' };
  }

  const text = json.choices?.[0]?.message?.content ?? '';
  if (!text.trim()) {
    return { ok: false, status: 502, reason: 'EMPTY_OUTPUT' };
  }
  const promptTokens =
    json.usage?.prompt_tokens ??
    Math.max(1, Math.ceil(((systemInstruction?.length ?? 0) + prompt.length) / 4));
  const completionTokens =
    json.usage?.completion_tokens ?? Math.max(1, Math.ceil(text.length / 4));

  return {
    ok: true,
    data: { text, modelUsed: json.model || cfg.carbonModelId, promptTokens, completionTokens },
  };
}

export async function callServerGeminiGenerateContent(
  fetchImpl: typeof fetch,
  apiKey: string,
  targetModel: string,
  systemInstruction: string | undefined,
  prompt: string,
  responseJsonSchema: Record<string, unknown> | undefined,
  inlineImage?: UpstreamInlineImage,
  maxOutputTokens = 65536
): Promise<{ ok: true; data: UpstreamAiResult } | UpstreamAiFailure> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    targetModel
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const generationConfig: Record<string, unknown> = { maxOutputTokens };
  if (responseJsonSchema) {
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseSchema = responseJsonSchema;
  }

  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(systemInstruction?.trim()
        ? { systemInstruction: { parts: [{ text: systemInstruction }] } }
        : {}),
      contents: [{ role: 'user', parts: buildGeminiUserParts(prompt, inlineImage) }],
      generationConfig,
    }),
  });

  if (!res.ok) return { ok: false, status: res.status };
  const json = (await res.json()) as RawGeminiCandidateResponse;
  return parseGeminiCandidateResponse(json, targetModel, systemInstruction, prompt);
}

export async function callFirebaseAiLogicGenerateContent(
  fetchImpl: typeof fetch,
  cfg: BackendEnv,
  targetModel: string,
  systemInstruction: string | undefined,
  prompt: string,
  responseJsonSchema: Record<string, unknown> | undefined,
  inlineImage?: UpstreamInlineImage,
  minimalThinking = false,
  maxOutputTokens = 65536
): Promise<{ ok: true; data: UpstreamAiResult } | UpstreamAiFailure> {
  const appCheckToken = await resolveFirebaseAppCheckToken(fetchImpl, cfg);
  const url = `https://firebasevertexai.googleapis.com/v1beta/projects/${encodeURIComponent(
    cfg.firebaseProjectId
  )}/models/${encodeURIComponent(targetModel)}:generateContent`;

  const generationConfig: Record<string, unknown> = { maxOutputTokens };
  if (minimalThinking || targetModel.toLowerCase().includes('lite')) {
    generationConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' };
  }
  if (responseJsonSchema) {
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseSchema = responseJsonSchema;
  }

  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': cfg.firebaseApiKey,
      ...(appCheckToken ? { 'X-Firebase-AppCheck': appCheckToken } : {}),
    },
    body: JSON.stringify({
      ...(systemInstruction?.trim()
        ? { systemInstruction: { parts: [{ text: systemInstruction }] } }
        : {}),
      contents: [{ role: 'user', parts: buildGeminiUserParts(prompt, inlineImage) }],
      generationConfig,
    }),
  });

  if (!res.ok) return { ok: false, status: res.status };
  const json = (await res.json()) as RawGeminiCandidateResponse;
  return parseGeminiCandidateResponse(json, targetModel, systemInstruction, prompt);
}
