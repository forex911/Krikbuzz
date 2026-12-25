import type { PredictionBucket, PublicUser } from './types';

export interface AuthSession {
  token: string;
  user: PublicUser;
}

export interface StoredPrediction {
  innings: number;
  over: number;
  bucket: PredictionBucket | null;
  submittedAt: string;
}

const AUTH_STORAGE_KEY = 'krikbuzz_auth_v1';
const PREDICTIONS_PREFIX = 'krikbuzz_predictions_v1';
const MAX_STORED_PREDICTIONS = 40;

function getSafeStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadAuthSession(storage?: Storage): AuthSession | null {
  const store = getSafeStorage(storage);
  if (!store) return null;

  try {
    const raw = store.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (
      typeof parsed.token !== 'string' ||
      !parsed.token ||
      typeof parsed.user !== 'object' ||
      parsed.user === null ||
      typeof parsed.user.id !== 'number' ||
      typeof parsed.user.name !== 'string'
    ) {
      return null;
    }
    return { token: parsed.token, user: parsed.user };
  } catch {
    return null;
  }
}

export function saveAuthSession(session: AuthSession, storage?: Storage): void {
  const store = getSafeStorage(storage);
  if (!store) return;
  try {
    store.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota / privacy-mode write failures cleanly.
  }
}

export function clearAuthSession(storage?: Storage): void {
  const store = getSafeStorage(storage);
  if (!store) return;
  try {
    store.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Ignore storage failures cleanly.
  }
}

function predictionsKey(userId: number, matchId: string): string {
  return `${PREDICTIONS_PREFIX}:${userId}:${matchId}`;
}

export function loadUserPredictions(
  userId: number,
  matchId = 'demo',
  storage?: Storage,
): StoredPrediction[] {
  const store = getSafeStorage(storage);
  if (!store) return [];

  try {
    const raw = store.getItem(predictionsKey(userId, matchId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredPrediction =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.innings === 'number' &&
        typeof item.over === 'number' &&
        (item.bucket === null ||
          item.bucket === '0-5' ||
          item.bucket === '6-10' ||
          item.bucket === '11+') &&
        typeof item.submittedAt === 'string',
    );
  } catch {
    return [];
  }
}

export function saveUserPrediction(
  userId: number,
  matchId: string,
  entry: StoredPrediction,
  storage?: Storage,
): StoredPrediction[] {
  const existing = loadUserPredictions(userId, matchId, storage);
  const filtered = existing.filter(
    (item) => !(item.innings === entry.innings && item.over === entry.over),
  );
  const updated = [entry, ...filtered].slice(0, MAX_STORED_PREDICTIONS);

  const store = getSafeStorage(storage);
  if (store) {
    try {
      store.setItem(predictionsKey(userId, matchId), JSON.stringify(updated));
    } catch {
      // Ignore storage quota failures cleanly.
    }
  }
  return updated;
}
