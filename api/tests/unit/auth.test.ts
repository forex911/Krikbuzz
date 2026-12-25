import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createRequireAuth } from '../../src/http/middleware/auth.js';
import { errorHandler } from '../../src/http/middleware/errors.js';
import { requireRole } from '../../src/http/middleware/role.js';
import { signupSchema } from '../../src/modules/auth/auth.schema.js';
import { signAccessToken, verifyAccessToken } from '../../src/modules/auth/auth.service.js';

const TEST_SECRET = 'unit-test-jwt-secret-at-least-16-chars';

describe('auth schema, HS256 JWT, and auth/role middleware', () => {
  it('validates signup password bounds (min 6 chars, max 72 UTF-8 bytes) and strips role', () => {
    const valid = signupSchema.safeParse({
      email: '  Fan@Example.COM ',
      password: 'a'.repeat(72),
      name: '  Asha  ',
      role: 'admin',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data).toEqual({
        email: 'fan@example.com',
        password: 'a'.repeat(72),
        name: 'Asha',
      });
      expect('role' in valid.data).toBe(false);
    }

    expect(
      signupSchema.safeParse({ email: 'a@b.com', password: '12345', name: 'A' }).success,
    ).toBe(false);

    // 19 four-byte emojis = 19 chars, 76 bytes (> 72 bytes bcrypt limit)
    expect(
      signupSchema.safeParse({
        email: 'a@b.com',
        password: '🔥'.repeat(19),
        name: 'A',
      }).success,
    ).toBe(false);
  });

  it('pins JWT signing and verification to HS256 and rejects bad/expired tokens', () => {
    const token = signAccessToken({ id: 42, role: 'fan' }, TEST_SECRET);
    const decoded = jwt.decode(token, { complete: true });
    expect(decoded?.header.alg).toBe('HS256');
    expect(verifyAccessToken(token, TEST_SECRET)).toEqual({ id: 42, role: 'fan' });

    const expired = signAccessToken({ id: 42, role: 'fan' }, TEST_SECRET, -1);
    expect(() => verifyAccessToken(expired, TEST_SECRET)).toThrow();
    expect(() => verifyAccessToken(token, 'wrong-jwt-secret-12345')).toThrow();

    const unsignedHeader = Buffer.from(
      JSON.stringify({ alg: 'none', typ: 'JWT' }),
    ).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: '1', role: 'admin' }),
    ).toString('base64url');
    expect(() => verifyAccessToken(`${unsignedHeader}.${payload}.`, TEST_SECRET)).toThrow();
  });

  it('enforces Bearer token and role on test-only protected routes', async () => {
    const app = express();
    const requireAuth = createRequireAuth(TEST_SECRET);

    app.get('/test/fan', requireAuth, (req, res) => {
      res.status(200).json({ user: req.user });
    });
    app.get('/test/admin', requireAuth, requireRole('admin'), (req, res) => {
      res.status(200).json({ user: req.user });
    });
    app.use(errorHandler);

    const fanToken = signAccessToken({ id: 7, role: 'fan' }, TEST_SECRET);
    const adminToken = signAccessToken({ id: 1, role: 'admin' }, TEST_SECRET);

    const missingRes = await request(app).get('/test/fan');
    expect(missingRes.status).toBe(401);
    expect(missingRes.body).toEqual({
      error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
    });

    const wrongScheme = await request(app)
      .get('/test/fan')
      .set('Authorization', `Basic ${fanToken}`);
    expect(wrongScheme.status).toBe(401);

    const badToken = await request(app)
      .get('/test/fan')
      .set('Authorization', 'Bearer not.a.jwt');
    expect(badToken.status).toBe(401);

    const fanOnFan = await request(app)
      .get('/test/fan')
      .set('Authorization', `Bearer ${fanToken}`);
    expect(fanOnFan.status).toBe(200);
    expect(fanOnFan.body).toEqual({ user: { id: 7, role: 'fan' } });

    const fanOnAdmin = await request(app)
      .get('/test/admin')
      .set('Authorization', `Bearer ${fanToken}`);
    expect(fanOnAdmin.status).toBe(403);
    expect(fanOnAdmin.body).toEqual({
      error: { code: 'FORBIDDEN', message: 'Forbidden' },
    });

    const adminOnAdmin = await request(app)
      .get('/test/admin')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminOnAdmin.status).toBe(200);
    expect(adminOnAdmin.body).toEqual({ user: { id: 1, role: 'admin' } });
  });
});
