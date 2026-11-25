import type { BackendEnv } from '../config/env.js';

export interface UpstreamAiResult {
  text: string;
  modelUsed: string;
  promptTokens: number;
  completionTokens: number;
}

interface CachedAppCheckToken {
  token: string;
  expiresAtMs: number;
}

const appCheckCache = new Map<string, CachedAppCheckToken>();

export function clearAppCheckTokenCache(): void {
  appCheckCache.clear();
}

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

export async function callCarbonOpenAiCompatible(
  fetchImpl: typeof fetch,
  cfg: BackendEnv,
  systemInstruction: string | undefined,
  prompt: string,
  responseJsonSchema: Record<string, unknown> | undefined
): Promise<{ ok: true; data: UpstreamAiResult } | { ok: false; status: number }> {
  const url = `${cfg.carbonApiBaseUrl.replace(/\/+$/, '')}/chat/completions`;
  const messages: Array<{ role: string; content: string }> = [];
  if (systemInstruction?.trim()) {
    messages.push({ role: 'system', content: systemInstruction });
  }
  messages.push({ role: 'user', content: prompt });

  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.carbonApiKey}`,
    },
    body: JSON.stringify({
      model: cfg.carbonModelId,
      messages,
      ...(responseJsonSchema ? { response_format: { type: 'json_object' } } : {}),
    }),
  });

  if (!res.ok) return { ok: false, status: res.status };
  const json = (await res.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const text = json.choices?.[0]?.message?.content ?? '';
  const promptTokens =
    json.usage?.prompt_tokens ??
    Math.max(1, Math.ceil(((systemInstruction?.length ?? 0) + prompt.length) / 4));
  const completionTokens =
    json.usage?.completion_tokens ?? Math.max(1, Math.ceil(text.length / 4));

  return {
    ok: true,
    data: {
      text,
      modelUsed: json.model || cfg.carbonModelId,
      promptTokens,
      completionTokens,
    },
  };
}

export async function callServerGeminiGenerateContent(
  fetchImpl: typeof fetch,
  apiKey: string,
  targetModel: string,
  systemInstruction: string | undefined,
  prompt: string,
  responseJsonSchema: Record<string, unknown> | undefined
): Promise<{ ok: true; data: UpstreamAiResult } | { ok: false; status: number }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    targetModel
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(systemInstruction?.trim()
        ? { systemInstruction: { parts: [{ text: systemInstruction }] } }
        : {}),
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      ...(responseJsonSchema
        ? {
            generationConfig: {
              responseMimeType: 'application/json',
              responseSchema: responseJsonSchema,
            },
          }
        : {}),
    }),
  });

  if (!res.ok) return { ok: false, status: res.status };
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };

  const text =
    json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  const promptTokens =
    json.usageMetadata?.promptTokenCount ??
    Math.max(1, Math.ceil(((systemInstruction?.length ?? 0) + prompt.length) / 4));
  const completionTokens =
    json.usageMetadata?.candidatesTokenCount ?? Math.max(1, Math.ceil(text.length / 4));

  return {
    ok: true,
    data: { text, modelUsed: targetModel, promptTokens, completionTokens },
  };
}

export async function callFirebaseAiLogicGenerateContent(
  fetchImpl: typeof fetch,
  cfg: BackendEnv,
  targetModel: string,
  systemInstruction: string | undefined,
  prompt: string,
  responseJsonSchema: Record<string, unknown> | undefined
): Promise<{ ok: true; data: UpstreamAiResult } | { ok: false; status: number }> {
  const appCheckToken = await resolveFirebaseAppCheckToken(fetchImpl, cfg);
  const url = `https://firebasevertexai.googleapis.com/v1beta/projects/${encodeURIComponent(
    cfg.firebaseProjectId
  )}/models/${encodeURIComponent(targetModel)}:generateContent`;

  const generationConfig: Record<string, unknown> = {
    thinkingConfig: {
      thinkingLevel: targetModel.toLowerCase().includes('lite') ? 'MINIMAL' : 'LOW',
    },
  };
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
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig,
    }),
  });

  if (!res.ok) return { ok: false, status: res.status };
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };

  const text =
    json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  const promptTokens =
    json.usageMetadata?.promptTokenCount ??
    Math.max(1, Math.ceil(((systemInstruction?.length ?? 0) + prompt.length) / 4));
  const completionTokens =
    json.usageMetadata?.candidatesTokenCount ?? Math.max(1, Math.ceil(text.length / 4));

  return {
    ok: true,
    data: { text, modelUsed: targetModel, promptTokens, completionTokens },
  };
}
