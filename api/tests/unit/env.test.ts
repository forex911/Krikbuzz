import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';

describe('parseEnv', () => {
  const validEnv = {
    PORT: '3001',
    DATABASE_URL: 'postgres://krikbuzz:krikbuzz@localhost:5433/krikbuzz',
    WEB_ORIGIN: 'http://localhost:3000',
    JWT_SECRET: 'test-jwt-secret-at-least-16-chars',
    ADMIN_EMAIL: 'Admin@Krikbuzz.Local',
    ADMIN_PASSWORD: 'admin-password-123',
    SIMULATOR_ENABLED: 'true',
  };

  it('parses valid Module 3 environment variables and normalizes WEB_ORIGIN and ADMIN_EMAIL', () => {
    const env = parseEnv({
      ...validEnv,
      PORT: '8080',
      DATABASE_URL: 'postgresql://user:pass@db.neon.tech/neondb?sslmode=require',
      WEB_ORIGIN: 'https://krikbuzz.example.com/',
      SIMULATOR_ENABLED: 'false',
    });
    expect(env).toEqual({
      PORT: 8080,
      DATABASE_URL: 'postgresql://user:pass@db.neon.tech/neondb?sslmode=require',
      WEB_ORIGIN: 'https://krikbuzz.example.com',
      JWT_SECRET: 'test-jwt-secret-at-least-16-chars',
      ADMIN_EMAIL: 'admin@krikbuzz.local',
      ADMIN_PASSWORD: 'admin-password-123',
      SIMULATOR_ENABLED: false,
    });
  });

  it.each(['', 'abc', '0', '-1', '65536', '3000.5', undefined])(
    'rejects invalid PORT value %s',
    (port) => {
      expect(() => parseEnv({ ...validEnv, PORT: port })).toThrow(/PORT/);
    },
  );

  it('rejects missing or non-postgres DATABASE_URL without leaking secret strings', () => {
    let thrownMessage = '';
    try {
      parseEnv({ ...validEnv, DATABASE_URL: 'mysql://user:supersecret@localhost/db' });
    } catch (err) {
      thrownMessage = err instanceof Error ? err.message : '';
    }
    expect(thrownMessage).toMatch(/DATABASE_URL/);
    expect(thrownMessage).not.toContain('supersecret');
  });

  it.each(['', 'not-a-url', 'ftp://localhost:3000', undefined])(
    'rejects invalid WEB_ORIGIN value %s',
    (origin) => {
      expect(() => parseEnv({ ...validEnv, WEB_ORIGIN: origin })).toThrow(/WEB_ORIGIN/);
    },
  );

  it('rejects missing or short JWT_SECRET without leaking value', () => {
    let thrownMessage = '';
    try {
      parseEnv({ ...validEnv, JWT_SECRET: 'shortsecret123' });
    } catch (err) {
      thrownMessage = err instanceof Error ? err.message : '';
    }
    expect(thrownMessage).toMatch(/JWT_SECRET/);
    expect(thrownMessage).not.toContain('shortsecret123');
  });

  it('rejects invalid ADMIN_EMAIL and out-of-range ADMIN_PASSWORD without leaking password', () => {
    expect(() => parseEnv({ ...validEnv, ADMIN_EMAIL: 'not-an-email' })).toThrow(
      /ADMIN_EMAIL/,
    );

    let shortMsg = '';
    try {
      parseEnv({ ...validEnv, ADMIN_PASSWORD: '12345' });
    } catch (err) {
      shortMsg = err instanceof Error ? err.message : '';
    }
    expect(shortMsg).toMatch(/ADMIN_PASSWORD/);
    expect(shortMsg).not.toContain('12345');

    const over72Bytes = 'é'.repeat(37);
    expect(() => parseEnv({ ...validEnv, ADMIN_PASSWORD: over72Bytes })).toThrow(
      /72 bytes/,
    );
  });
});
