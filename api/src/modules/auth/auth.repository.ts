import type pg from 'pg';

export type UserRole = 'fan' | 'admin';

export interface UserRow {
  id: number;
  email: string;
  passwordHash: string;
  name: string;
  role: UserRole;
  createdAt: Date;
}

export interface PublicUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface AuthDb {
  query<T extends pg.QueryResultRow = pg.QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: T[] }>;
}

export class DuplicateEmailError extends Error {
  constructor() {
    super('Email already registered');
    this.name = 'DuplicateEmailError';
  }
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    createdAt: row.createdAt.toISOString(),
  };
}

function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) {
    return false;
  }
  return (err as { code?: unknown }).code === '23505';
}

export async function createUser(
  db: AuthDb,
  input: { email: string; passwordHash: string; name: string; role: UserRole },
): Promise<UserRow> {
  try {
    const result = await db.query<UserRow>(
      `
      INSERT INTO users (email, password_hash, name, role)
      VALUES ($1, $2, $3, $4)
      RETURNING
        id,
        email,
        password_hash AS "passwordHash",
        name,
        role,
        created_at AS "createdAt"
      `,
      [input.email, input.passwordHash, input.name, input.role],
    );
    const row = result.rows[0];
    if (!row) {
      throw new Error('Failed to insert user');
    }
    return row;
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new DuplicateEmailError();
    }
    throw err;
  }
}

export async function findUserByEmail(
  db: AuthDb,
  email: string,
): Promise<UserRow | null> {
  const result = await db.query<UserRow>(
    `
    SELECT
      id,
      email,
      password_hash AS "passwordHash",
      name,
      role,
      created_at AS "createdAt"
    FROM users
    WHERE LOWER(email) = LOWER($1)
    LIMIT 1
    `,
    [email],
  );
  return result.rows[0] ?? null;
}

export async function upsertSeedAdmin(
  db: AuthDb,
  input: { email: string; passwordHash: string; name: string },
): Promise<UserRow> {
  const result = await db.query<UserRow>(
    `
    INSERT INTO users (email, password_hash, name, role)
    VALUES ($1, $2, $3, 'admin')
    ON CONFLICT (LOWER(email)) DO UPDATE
      SET password_hash = EXCLUDED.password_hash,
          role = 'admin'
    RETURNING
      id,
      email,
      password_hash AS "passwordHash",
      name,
      role,
      created_at AS "createdAt"
    `,
    [input.email, input.passwordHash, input.name],
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Failed to seed admin user');
  }
  return row;
}
