import { getApiBaseUrl } from './env';
import type { ApiErrorBody, MatchDetail } from './types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== 'object' || value === null) return false;
  const errObj = (value as { error?: unknown }).error;
  if (typeof errObj !== 'object' || errObj === null) return false;
  const record = errObj as { code?: unknown; message?: unknown };
  return typeof record.code === 'string' && typeof record.message === 'string';
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, init);
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    if (isApiErrorBody(body)) {
      throw new ApiError(response.status, body.error.code, body.error.message);
    }
    throw new ApiError(
      response.status,
      'HTTP_ERROR',
      `Request failed with status ${response.status}`,
    );
  }

  return body as T;
}

export async function fetchDemoMatch(signal?: AbortSignal): Promise<MatchDetail> {
  const res = await apiRequest<{ match: MatchDetail }>('/api/matches/demo', {
    cache: 'no-store',
    ...(signal ? { signal } : {}),
  });
  return res.match;
}
