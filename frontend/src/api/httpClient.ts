import { env } from '../config/env';
import { getStoredSessionToken } from './offlineVault';

export interface ApiError extends Error {
  status?: number;
  code?: string;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 8000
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
  const timeoutSec = Math.max(1, Math.round(timeoutMs / 1000));
  const timeoutReason = new Error(
    `Backend request timed out after ${timeoutSec}s (${path}).`
  ) as ApiError;
  timeoutReason.status = 408;
  timeoutReason.code = 'REQUEST_TIMEOUT';

  const timer = setTimeout(() => controller.abort(timeoutReason), timeoutMs);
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
  } catch (err) {
    if (controller.signal.aborted) {
      throw timeoutReason;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
