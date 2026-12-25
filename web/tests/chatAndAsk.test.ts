import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  askMatchQuestion,
  fetchChatMessages,
  sendChatMessage,
} from '@/lib/api';
import {
  isNearChatBottom,
  MAX_CHAT_MESSAGES,
  mergeChatMessages,
} from '@/lib/chatStore';
import type { PublicChatMessage } from '@/lib/types';

function makeChat(id: number, overrides?: Partial<PublicChatMessage>): PublicChatMessage {
  return {
    id,
    name: `Fan_${id}`,
    text: `Message ${id}`,
    createdAt: '2026-12-25T13:00:00.000Z',
    ...overrides,
  };
}

describe('chatStore deduplication, cap, and auto-scroll helpers', () => {
  it('deduplicates own POST + WS messages by id, keeps chronological order, and caps at 100', () => {
    const initial = [makeChat(1), makeChat(3)];
    const postResult = [makeChat(5, { text: 'What a shot!' })];
    const wsDuplicateAndEarlier = [
      makeChat(5, { text: 'What a shot!' }),
      makeChat(2, { text: 'Early reply' }),
    ];

    const step1 = mergeChatMessages(initial, postResult);
    const step2 = mergeChatMessages(step1, wsDuplicateAndEarlier);

    expect(step2.map((m) => m.id)).toEqual([1, 2, 3, 5]);
    expect(step2.filter((m) => m.id === 5)).toHaveLength(1);

    // Push past MAX_CHAT_MESSAGES (100) and verify oldest are trimmed.
    const bulk: PublicChatMessage[] = [];
    for (let id = 10; id <= 130; id++) {
      bulk.push(makeChat(id));
    }
    const capped = mergeChatMessages(step2, bulk);
    expect(capped).toHaveLength(MAX_CHAT_MESSAGES);
    expect(capped[0]?.id).toBe(31);
    expect(capped[capped.length - 1]?.id).toBe(130);
  });

  it('auto-scrolls only when already near the bottom of the chat container', () => {
    expect(isNearChatBottom(600, 380, 220)).toBe(true);
    expect(isNearChatBottom(600, 344, 220)).toBe(true);
    expect(isNearChatBottom(600, 343, 220)).toBe(false);
    expect(isNearChatBottom(600, 120, 220)).toBe(false);
  });
});

describe('chat and ask API client error & refusal mapping', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('surfaces 422, 429, and 401 ApiErrors cleanly on sendChatMessage', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'MODERATION_BLOCKED',
              message: 'Message blocked by chat moderation',
            },
          }),
          { status: 422 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'RATE_LIMITED',
              message: 'Too many messages',
            },
          }),
          { status: 429 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'UNAUTHORIZED',
              message: 'Invalid token',
            },
          }),
          { status: 401 },
        ),
      );
    vi.stubGlobal('fetch', mockFetch);

    await expect(
      sendChatMessage('demo', 'tok', 'blocked'),
    ).rejects.toMatchObject({
      status: 422,
      code: 'MODERATION_BLOCKED',
    });

    await expect(
      sendChatMessage('demo', 'tok', 'fast'),
    ).rejects.toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
    });

    await expect(
      sendChatMessage('demo', 'expired', 'draft'),
    ).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
    });
  });

  it('loads recent chat messages and returns Ask refusals as normal HTTP 200 strings', async () => {
    const refusalText =
      "I can only answer questions about this match's score, run rate, batters, overs, and wickets using recorded match data.";

    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ messages: [makeChat(1)] }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ answer: refusalText }), { status: 200 }),
      );
    vi.stubGlobal('fetch', mockFetch);

    const messages = await fetchChatMessages('demo');
    expect(messages).toHaveLength(1);
    expect(messages[0]?.text).toBe('Message 1');

    const answer = await askMatchQuestion(
      'demo',
      'tok',
      'Who wins next year?',
    );
    expect(answer).toBe(refusalText);
  });
});
