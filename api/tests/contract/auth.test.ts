import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runMigrations } from '../../src/db/migrate.js';
import { checkDbHealth, closePool, createPool, type DbPool } from '../../src/db/pool.js';
import { createApp } from '../../src/http/app.js';
import { createRequireAuth } from '../../src/http/middleware/auth.js';
import { errorHandler, notFoundHandler } from '../../src/http/middleware/errors.js';
import { requireRole } from '../../src/http/middleware/role.js';
import { createAuthRouter } from '../../src/modules/auth/auth.routes.js';
import { seedAdmin } from '../../src/modules/auth/auth.service.js';
import { createLlmAdapter } from '../../src/llm/adapter.js';
import { createAiService } from '../../src/modules/ai/ai.service.js';
import { createBallsService } from '../../src/modules/balls/balls.service.js';
import { createChatService } from '../../src/modules/chat/chat.service.js';
import { createPredictionsService } from '../../src/modules/predictions/predictions.service.js';

describe('Module 2 contract: /api/auth signup, login, roles, and seedAdmin', () => {
  const databaseUrl =
    process.env['DATABASE_URL'] ?? 'postgres://krikbuzz:krikbuzz@localhost:5433/krikbuzz';
  const jwtSecret = 'contract-test-jwt-secret-at-least-16-chars';
  const createdUserIds: number[] = [];
  let pool: DbPool;
  const offlineLlm = createLlmAdapter({
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
  });

  beforeAll(async () => {
    pool = createPool(databaseUrl);
    await runMigrations(pool);
  });

  afterAll(async () => {
    // Delete only rows created by this test suite; never touch existing dev data.
    if (createdUserIds.length > 0) {
      await pool.query('DELETE FROM users WHERE id = ANY($1::int[])', [createdUserIds]);
    }
    await closePool(pool);
  });

  function uniqueEmail(prefix: string): string {
    return `${prefix}-${crypto.randomUUID()}@example.com`;
  }

  function buildTestApp(): express.Express {
    const app = express();
    app.use(express.json());
    app.use('/api/auth', createAuthRouter({ db: pool, jwtSecret }));

    const requireAuth = createRequireAuth(jwtSecret);
    app.get('/api/test-protected/me', requireAuth, (req, res) => {
      res.status(200).json({ user: req.user });
    });
    app.get(
      '/api/test-protected/admin',
      requireAuth,
      requireRole('admin'),
      (req, res) => {
        res.status(200).json({ user: req.user });
      },
    );

    app.use(notFoundHandler);
    app.use(errorHandler);
    return app;
  }

  it('signs up a fan user, hashes password in DB, and ignores client-sent role', async () => {
    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: () => checkDbHealth(pool),
      db: pool,
      jwtSecret,
      ballsService: createBallsService({ pool }),
      predictionsService: createPredictionsService({ pool }),
      chatService: createChatService({ db: pool, llmAdapter: offlineLlm }),
      aiService: createAiService({
        db: pool,
        llmAdapter: offlineLlm,
        broadcastCommentary: () => undefined,
      }),
    });
    const protectedApp = buildTestApp();
    const email = uniqueEmail('role-test');
    const password = 'secret-password-1';

    const signupRes = await request(app).post('/api/auth/signup').send({
      email: `  ${email.toUpperCase()}  `,
      password,
      name: 'Priya',
      role: 'admin',
    });

    expect(signupRes.status).toBe(201);
    const body = signupRes.body as {
      token: string;
      user: { id: number; email: string; name: string; role: string; createdAt: string };
    };
    createdUserIds.push(body.user.id);

    expect(typeof body.token).toBe('string');
    expect(body.token.split('.')).toHaveLength(3);
    expect(body.user).toMatchObject({
      email: email.toLowerCase(),
      name: 'Priya',
      role: 'fan',
    });
    expect('passwordHash' in body.user).toBe(false);
    expect('password_hash' in body.user).toBe(false);

    const dbRow = await pool.query<{ password_hash: string; role: string }>(
      'SELECT password_hash, role FROM users WHERE id = $1',
      [body.user.id],
    );
    expect(dbRow.rows[0]?.role).toBe('fan');
    expect(dbRow.rows[0]?.password_hash).not.toBe(password);

    // Token issued for a signup that attempted role:"admin" must still get 403 on admin route.
    const adminRouteRes = await request(protectedApp)
      .get('/api/test-protected/admin')
      .set('Authorization', `Bearer ${body.token}`);
    expect(adminRouteRes.status).toBe(403);
    expect(adminRouteRes.body).toEqual({
      error: { code: 'FORBIDDEN', message: 'Forbidden' },
    });
  });

  it('returns 409 on case-insensitive duplicate signup email and 400 on invalid passwords', async () => {
    const app = createApp({
      webOrigin: 'http://localhost:3000',
      checkDbHealth: () => checkDbHealth(pool),
      db: pool,
      jwtSecret,
      ballsService: createBallsService({ pool }),
      predictionsService: createPredictionsService({ pool }),
      chatService: createChatService({ db: pool, llmAdapter: offlineLlm }),
      aiService: createAiService({
        db: pool,
        llmAdapter: offlineLlm,
        broadcastCommentary: () => undefined,
      }),
    });
    const email = uniqueEmail('dup');

    const first = await request(app).post('/api/auth/signup').send({
      email,
      password: 'password123',
      name: 'First',
    });
    expect(first.status).toBe(201);
    createdUserIds.push((first.body as { user: { id: number } }).user.id);

    const dup = await request(app).post('/api/auth/signup').send({
      email: email.toUpperCase(),
      password: 'password123',
      name: 'Second',
    });
    expect(dup.status).toBe(409);
    expect(dup.body).toEqual({
      error: { code: 'EMAIL_EXISTS', message: 'Email already registered' },
    });

    const tooShort = await request(app).post('/api/auth/signup').send({
      email: uniqueEmail('short'),
      password: '12345',
      name: 'Short',
    });
    expect(tooShort.status).toBe(400);
    expect(tooShort.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });

    const tooLong = await request(app).post('/api/auth/signup').send({
      email: uniqueEmail('long'),
      password: 'a'.repeat(73),
      name: 'Long',
    });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });

  it('logs in registered user, rejects wrong credentials with 401, and rejects bad tokens', async () => {
    const app = buildTestApp();
    const email = uniqueEmail('login');
    const password = 'my-secure-password';

    const signupRes = await request(app).post('/api/auth/signup').send({
      email,
      password,
      name: 'Vikram',
    });
    expect(signupRes.status).toBe(201);
    createdUserIds.push((signupRes.body as { user: { id: number } }).user.id);

    const loginRes = await request(app).post('/api/auth/login').send({
      email: email.toUpperCase(),
      password,
    });
    expect(loginRes.status).toBe(200);
    const loginBody = loginRes.body as {
      token: string;
      user: { id: number; email: string; name: string; role: string };
    };
    expect(loginBody.user).toMatchObject({
      email,
      name: 'Vikram',
      role: 'fan',
    });

    const meRes = await request(app)
      .get('/api/test-protected/me')
      .set('Authorization', `Bearer ${loginBody.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body).toEqual({
      user: { id: loginBody.user.id, role: 'fan' },
    });

    const wrongPassword = await request(app).post('/api/auth/login').send({
      email,
      password: 'wrong-password',
    });
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body).toEqual({
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
    });

    const unknownEmail = await request(app).post('/api/auth/login').send({
      email: uniqueEmail('missing'),
      password,
    });
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual({
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
    });

    const badTokenRes = await request(app)
      .get('/api/test-protected/me')
      .set('Authorization', 'Bearer tampered.token.value');
    expect(badTokenRes.status).toBe(401);
    expect(badTokenRes.body).toEqual({
      error: { code: 'UNAUTHORIZED', message: 'Invalid or expired token' },
    });
  });

  it('seeds admin idempotently from credentials and grants admin route access', async () => {
    const app = buildTestApp();
    const adminEmail = uniqueEmail('seed-admin');
    const adminPassword = 'admin-secret-password';

    const seededFirst = await seedAdmin(pool, {
      email: adminEmail,
      password: adminPassword,
    });
    createdUserIds.push(seededFirst.id);
    expect(seededFirst.role).toBe('admin');

    const seededSecond = await seedAdmin(pool, {
      email: adminEmail.toUpperCase(),
      password: adminPassword,
    });
    expect(seededSecond.id).toBe(seededFirst.id);
    expect(seededSecond.role).toBe('admin');

    const loginRes = await request(app).post('/api/auth/login').send({
      email: adminEmail,
      password: adminPassword,
    });
    expect(loginRes.status).toBe(200);
    const token = (loginRes.body as { token: string }).token;

    const adminRouteRes = await request(app)
      .get('/api/test-protected/admin')
      .set('Authorization', `Bearer ${token}`);
    expect(adminRouteRes.status).toBe(200);
    expect(adminRouteRes.body).toEqual({
      user: { id: seededFirst.id, role: 'admin' },
    });
  });
});
