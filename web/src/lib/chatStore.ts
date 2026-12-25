import type { PublicChatMessage } from './types';

export const MAX_CHAT_MESSAGES = 100;
export const CHAT_BOTTOM_THRESHOLD_PX = 36;
export const CHAT_MAX_CHARS = 300;
export const ASK_MAX_CHARS = 300;

export interface AskQaEntry {
  id: string;
  question: string;
  answer: string;
  askedAt: string;
}

export function mergeChatMessages(
  existing: readonly PublicChatMessage[],
  incoming: readonly PublicChatMessage[],
): PublicChatMessage[] {
  const byId = new Map<number, PublicChatMessage>();
  for (const msg of existing) {
    byId.set(msg.id, msg);
  }
  for (const msg of incoming) {
    byId.set(msg.id, msg);
  }

  const ordered = Array.from(byId.values()).sort((a, b) => a.id - b.id);
  if (ordered.length > MAX_CHAT_MESSAGES) {
    return ordered.slice(-MAX_CHAT_MESSAGES);
  }
  return ordered;
}

export function isNearChatBottom(
  scrollHeight: number,
  scrollTop: number,
  clientHeight: number,
  thresholdPx = CHAT_BOTTOM_THRESHOLD_PX,
): boolean {
  return scrollHeight - scrollTop - clientHeight <= thresholdPx;
}

export function formatClockTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}
