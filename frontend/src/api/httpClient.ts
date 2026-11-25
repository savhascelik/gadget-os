import { env } from '../config/env';
import { getStoredSessionToken } from './offlineVault';

export interface ApiError extends Error {
  status?: number;
  code?: string;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 3500
): Promise<T> {
  const token = getStoredSessionToken();
  const headers = new Headers(init.headers ?? {});
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${env.apiBaseUrl}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
    const payload = (await response.json()) as T & { error?: string; code?: string };
    if (!response.ok) {
      const err = new Error(payload?.error || `API request failed (${response.status})`) as ApiError;
      err.status = response.status;
      if (payload?.code) err.code = payload.code;
      throw err;
    }
    return payload;
  } finally {
    clearTimeout(timer);
  }
}
