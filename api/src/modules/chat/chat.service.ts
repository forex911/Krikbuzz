import { AppError } from '../../http/middleware/errors.js';
import type { LlmAdapter } from '../../llm/adapter.js';
import { checkWordListModeration } from '../../llm/fallbacks.js';
import { matchExists, type MatchesDb } from '../matches/matches.repository.js';
import {
  insertChatMessage,
  listRecentChatMessages,
  toPublicChatMessage,
  type ChatQueryable,
  type PublicChatMessage,
} from './chat.repository.js';

export type ChatBroadcastHook = (matchId: string, message: PublicChatMessage) => void;

export interface ChatService {
  postMessage(
    userId: number,
    matchId: string,
    text: string,
  ): Promise<PublicChatMessage>;
  listRecentMessages(matchId: string): Promise<PublicChatMessage[]>;
  onChatMessage(hook: ChatBroadcastHook): () => void;
}

export function createChatService(deps: {
  db: ChatQueryable & MatchesDb;
  llmAdapter: LlmAdapter;
}): ChatService {
  const hooks = new Set<ChatBroadcastHook>();

  return {
    onChatMessage(hook: ChatBroadcastHook): () => void {
      hooks.add(hook);
      return () => {
        hooks.delete(hook);
      };
    },

    async postMessage(
      userId: number,
      matchId: string,
      text: string,
    ): Promise<PublicChatMessage> {
      const exists = await matchExists(deps.db, matchId);
      if (!exists) {
        throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
      }

      if (!checkWordListModeration(text)) {
        throw new AppError(
          422,
          'MODERATION_BLOCKED',
          'Message blocked by chat moderation',
        );
      }

      const llmResult = await deps.llmAdapter.moderateText(text);
      if (!llmResult.allowed) {
        throw new AppError(
          422,
          'MODERATION_BLOCKED',
          'Message blocked by chat moderation',
        );
      }

      const row = await insertChatMessage(deps.db, { matchId, userId, text });
      const message = toPublicChatMessage(row);

      for (const hook of hooks) {
        try {
          hook(matchId, message);
        } catch (err) {
          console.error('Chat broadcast hook failed:', err);
        }
      }

      return message;
    },

    async listRecentMessages(matchId: string): Promise<PublicChatMessage[]> {
      const exists = await matchExists(deps.db, matchId);
      if (!exists) {
        throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
      }

      const rows = await listRecentChatMessages(deps.db, matchId);
      return rows.map(toPublicChatMessage);
    },
  };
}
