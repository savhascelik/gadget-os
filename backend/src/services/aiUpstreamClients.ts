import type { BackendEnv } from '../config/env.js';

export interface UpstreamAiResult {
  text: string;
  modelUsed: string;
  promptTokens: number;
  completionTokens: number;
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
