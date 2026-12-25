import type { LlmProviderName } from '../config/env.js';

export interface LlmJsonRequest {
  systemPrompt: string;
  userPayload: string;
  jsonSchema?: Record<string, unknown>;
  timeoutMs: number;
}

export interface LlmProvider {
  readonly name: LlmProviderName;
  readonly model: string;
  generateJson(request: LlmJsonRequest): Promise<unknown>;
}

export class LlmRateLimitError extends Error {
  readonly status = 429;
  readonly retryAfterMs: number | undefined;

  constructor(message: string, retryAfterMs?: number) {
    super(message);
    this.name = 'LlmRateLimitError';
    this.retryAfterMs = retryAfterMs;
  }
}

function parseRetryAfterMs(headerValue: string | null): number | undefined {
  if (!headerValue) {
    return undefined;
  }
  const seconds = Number(headerValue.trim());
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.ceil(seconds * 1000);
  }
  return undefined;
}

interface GeminiResponseShape {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
}

interface GroqResponseShape {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

export function createLlmProvider(deps: {
  provider: LlmProviderName;
  model: string;
  apiKey: string;
  fetchFn?: typeof fetch;
}): LlmProvider {
  const fetchFn = deps.fetchFn ?? fetch;

  if (deps.provider === 'gemini') {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(deps.model)}:generateContent`;

    return {
      name: 'gemini',
      model: deps.model,
      async generateJson(request: LlmJsonRequest): Promise<unknown> {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), request.timeoutMs);

        try {
          const response = await fetchFn(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': deps.apiKey,
            },
            body: JSON.stringify({
              systemInstruction: {
                parts: [{ text: request.systemPrompt }],
              },
              contents: [
                {
                  role: 'user',
                  parts: [{ text: request.userPayload }],
                },
              ],
              generationConfig: {
                temperature: 0,
                responseMimeType: 'application/json',
                ...(request.jsonSchema ? { responseSchema: request.jsonSchema } : {}),
              },
            }),
            signal: controller.signal,
          });

          if (response.status === 429) {
            throw new LlmRateLimitError(
              'Gemini HTTP 429',
              parseRetryAfterMs(response.headers.get('retry-after')),
            );
          }

          if (!response.ok) {
            throw new Error(`Gemini HTTP ${response.status}`);
          }

          const body = (await response.json()) as GeminiResponseShape;
          const rawText = body.candidates?.[0]?.content?.parts?.[0]?.text;
          if (typeof rawText !== 'string' || rawText.trim().length === 0) {
            throw new Error('Gemini returned empty text');
          }
          return JSON.parse(rawText) as unknown;
        } finally {
          clearTimeout(timer);
        }
      },
    };
  }

  const endpoint = 'https://api.groq.com/openai/v1/chat/completions';

  return {
    name: 'groq',
    model: deps.model,
    async generateJson(request: LlmJsonRequest): Promise<unknown> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), request.timeoutMs);

      try {
        const response = await fetchFn(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${deps.apiKey}`,
          },
          body: JSON.stringify({
            model: deps.model,
            temperature: 0,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: request.systemPrompt },
              { role: 'user', content: request.userPayload },
            ],
          }),
          signal: controller.signal,
        });

        if (response.status === 429) {
          throw new LlmRateLimitError(
            'Groq HTTP 429',
            parseRetryAfterMs(response.headers.get('retry-after')),
          );
        }

        if (!response.ok) {
          throw new Error(`Groq HTTP ${response.status}`);
        }

        const body = (await response.json()) as GroqResponseShape;
        const rawText = body.choices?.[0]?.message?.content;
        if (typeof rawText !== 'string' || rawText.trim().length === 0) {
          throw new Error('Groq returned empty text');
        }
        return JSON.parse(rawText) as unknown;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
