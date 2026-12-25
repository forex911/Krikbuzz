import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';

describe('parseEnv', () => {
  const validEnv = {
    PORT: '3001',
    DATABASE_URL: 'postgres://krikbuzz:krikbuzz@localhost:5432/krikbuzz',
    WEB_ORIGIN: 'http://localhost:3000',
  };

  it('parses valid Module 1 environment variables without requiring later-module keys', () => {
    const env = parseEnv(validEnv);
    expect(env).toEqual({
      PORT: 3001,
      DATABASE_URL: 'postgres://krikbuzz:krikbuzz@localhost:5432/krikbuzz',
      WEB_ORIGIN: 'http://localhost:3000',
    });
  });

  it('accepts postgresql:// URLs and normalizes WEB_ORIGIN trailing slashes', () => {
    const env = parseEnv({
      PORT: '8080',
      DATABASE_URL: 'postgresql://user:pass@db.neon.tech/neondb?sslmode=require',
      WEB_ORIGIN: 'https://krikbuzz.example.com/',
    });
    expect(env.PORT).toBe(8080);
    expect(env.WEB_ORIGIN).toBe('https://krikbuzz.example.com');
  });

  it.each(['', 'abc', '0', '-1', '65536', '3000.5', undefined])(
    'rejects invalid PORT value %s',
    (port) => {
      expect(() => parseEnv({ ...validEnv, PORT: port })).toThrow(/PORT/);
    },
  );

  it('rejects missing or non-postgres DATABASE_URL without leaking secret strings', () => {
    expect(() =>
      parseEnv({ ...validEnv, DATABASE_URL: 'mysql://user:supersecret@localhost/db' }),
    ).toThrow(/DATABASE_URL/);

    let thrownMessage = '';
    try {
      parseEnv({ ...validEnv, DATABASE_URL: 'mysql://user:supersecret@localhost/db' });
    } catch (err) {
      thrownMessage = err instanceof Error ? err.message : '';
    }
    expect(thrownMessage).not.toContain('supersecret');
  });

  it.each(['', 'not-a-url', 'ftp://localhost:3000', undefined])(
    'rejects invalid WEB_ORIGIN value %s',
    (origin) => {
      expect(() => parseEnv({ ...validEnv, WEB_ORIGIN: origin })).toThrow(/WEB_ORIGIN/);
    },
  );
});
