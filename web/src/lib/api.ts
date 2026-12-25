import { getApiBaseUrl } from './env';
import type {
  ApiErrorBody,
  LeaderboardEntry,
  MatchDetail,
  PredictionBucket,
  PublicPrediction,
  PublicUser,
} from './types';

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

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export async function signup(input: {
  email: string;
  password: string;
  name: string;
}): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function login(input: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

export async function fetchLeaderboard(
  matchId = 'demo',
  signal?: AbortSignal,
): Promise<LeaderboardEntry[]> {
  const res = await apiRequest<{ entries: LeaderboardEntry[] }>(
    `/api/matches/${encodeURIComponent(matchId)}/leaderboard`,
    {
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    },
  );
  return res.entries;
}

export async function submitPrediction(
  matchId: string,
  token: string,
  input: { innings: number; over: number; bucket: PredictionBucket },
): Promise<PublicPrediction> {
  const res = await apiRequest<{ prediction: PublicPrediction }>(
    `/api/matches/${encodeURIComponent(matchId)}/predictions`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(input),
    },
  );
  return res.prediction;
}
