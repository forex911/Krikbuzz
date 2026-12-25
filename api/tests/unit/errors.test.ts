import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createApp } from '../../src/http/app.js';
import { AppError, errorHandler, notFoundHandler } from '../../src/http/middleware/errors.js';
import { validate, type ValidatedData } from '../../src/http/middleware/validate.js';
import type { AiService } from '../../src/modules/ai/ai.service.js';
import type { BallsService } from '../../src/modules/balls/balls.service.js';
import type { ChatService } from '../../src/modules/chat/chat.service.js';
import type { PredictionsService } from '../../src/modules/predictions/predictions.service.js';

const stubDb = {
  async query<T>(): Promise<{ rows: T[] }> {
    return { rows: [] };
  },
};
const stubBallsService: BallsService = {
  async listBallsSince() {
    return [];
  },
  async bowlNextBall() {
    throw new Error('not implemented in unit stub');
  },
  onBallCommitted() {
    return () => undefined;
  },
};
const stubPredictionsService: PredictionsService = {
  async placePrediction() {
    throw new Error('not implemented in unit stub');
  },
  async getLeaderboard() {
    return [];
  },
};
const stubChatService: ChatService = {
  async postMessage() {
    throw new Error('not implemented in unit stub');
  },
  async listRecentMessages() {
    return [];
  },
  onChatMessage() {
    return () => undefined;
  },
};
const stubAiService: AiService = {
  enqueueCommentary() {},
  async askMatch() {
    return 'stub';
  },
  async drain() {},
};
const testJwtSecret = 'test-jwt-secret-at-least-16-chars';

describe('HTTP error & validation middleware', () => {
  it('returns standard 404 error shape for unknown routes', async () => {
    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: async () => undefined,
      db: stubDb,
      jwtSecret: testJwtSecret,
      ballsService: stubBallsService,
      predictionsService: stubPredictionsService,
      chatService: stubChatService,
      aiService: stubAiService,
    });

    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
      },
    });
  });

  it('enforces strict CORS for WEB_ORIGIN', async () => {
    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: async () => undefined,
      db: stubDb,
      jwtSecret: testJwtSecret,
      ballsService: stubBallsService,
      predictionsService: stubPredictionsService,
      chatService: stubChatService,
      aiService: stubAiService,
    });

    const allowed = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:3000');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');

    const disallowed = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');
    expect(disallowed.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns 400 INVALID_JSON on malformed JSON and 500 without leaking internals', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const app = express();
    app.use(express.json());
    app.post('/echo', (req, res) => {
      res.json(req.body);
    });
    app.get('/boom', () => {
      throw new Error('secret-db-password-leak');
    });
    app.get('/custom', () => {
      throw new AppError(409, 'CONFLICT', 'Already exists');
    });
    app.use(notFoundHandler);
    app.use(errorHandler);

    const badJson = await request(app)
      .post('/echo')
      .set('Content-Type', 'application/json')
      .send('{bad-json');
    expect(badJson.status).toBe(400);
    expect(badJson.body).toEqual({
      error: { code: 'INVALID_JSON', message: 'Invalid JSON body' },
    });

    const custom = await request(app).get('/custom');
    expect(custom.status).toBe(409);
    expect(custom.body).toEqual({
      error: { code: 'CONFLICT', message: 'Already exists' },
    });

    const boom = await request(app).get('/boom');
    expect(boom.status).toBe(500);
    expect(boom.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    expect(JSON.stringify(boom.body)).not.toContain('secret-db-password-leak');

    spy.mockRestore();
  });

  it('validates params, query, and body with zod without mutating Express 5 req.query', async () => {
    const app = express();
    app.use(express.json());

    const bodySchema = z.object({ count: z.number().int().positive() });
    const querySchema = z.object({ since: z.coerce.number().int().min(0) });
    const paramsSchema = z.object({ id: z.string().min(1) });

    app.post(
      '/items/:id',
      validate({ params: paramsSchema, query: querySchema, body: bodySchema }),
      (_req, res) => {
        const validated = res.locals['validated'] as ValidatedData<
          z.infer<typeof bodySchema>,
          z.infer<typeof querySchema>,
          z.infer<typeof paramsSchema>
        >;
        res.status(200).json(validated);
      },
    );
    app.use(errorHandler);

    const ok = await request(app)
      .post('/items/m1?since=5')
      .send({ count: 2 });
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({
      params: { id: 'm1' },
      query: { since: 5 },
      body: { count: 2 },
    });

    const bad = await request(app)
      .post('/items/m1?since=-1')
      .send({ count: 2 });
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({
      error: { code: 'VALIDATION_ERROR' },
    });
  });
});
