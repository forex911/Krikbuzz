import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { AppError } from '../../http/middleware/errors.js';
import {
  createUser,
  DuplicateEmailError,
  findUserByEmail,
  toPublicUser,
  upsertSeedAdmin,
  type AuthDb,
  type PublicUser,
  type UserRole,
} from './auth.repository.js';
import type { LoginInput, SignupInput } from './auth.schema.js';

const BCRYPT_ROUNDS = 10;
const JWT_EXPIRES_IN = '7d';
// Precomputed bcrypt hash used when login email is absent to keep verification timing uniform.
const DUMMY_BCRYPT_HASH =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

const tokenPayloadSchema = z.object({
  sub: z
    .string()
    .regex(/^\d+$/, 'Invalid subject')
    .transform((value) => Number.parseInt(value, 10))
    .refine((value) => Number.isSafeInteger(value) && value > 0, 'Invalid user id'),
  role: z.enum(['fan', 'admin']),
});

export interface AuthUser {
  id: number;
  role: UserRole;
}

export interface AuthResult {
  token: string;
  user: PublicUser;
}

export function signAccessToken(
  user: AuthUser,
  jwtSecret: string,
  expiresIn: jwt.SignOptions['expiresIn'] = JWT_EXPIRES_IN,
): string {
  return jwt.sign({ role: user.role }, jwtSecret, {
    algorithm: 'HS256',
    subject: String(user.id),
    expiresIn,
  });
}

export function verifyAccessToken(token: string, jwtSecret: string): AuthUser {
  try {
    const decoded = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
    const parsed = tokenPayloadSchema.safeParse(decoded);
    if (!parsed.success) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired token');
    }
    return {
      id: parsed.data.sub,
      role: parsed.data.role,
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired token');
  }
}

export async function signup(
  db: AuthDb,
  input: SignupInput,
  jwtSecret: string,
): Promise<AuthResult> {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  try {
    const user = await createUser(db, {
      email: input.email,
      passwordHash,
      name: input.name,
      // Always assign 'fan' on signup; never trust client-provided roles.
      role: 'fan',
    });

    const token = signAccessToken({ id: user.id, role: user.role }, jwtSecret);
    return { token, user: toPublicUser(user) };
  } catch (err) {
    if (err instanceof DuplicateEmailError) {
      throw new AppError(409, 'EMAIL_EXISTS', 'Email already registered');
    }
    throw err;
  }
}

export async function login(
  db: AuthDb,
  input: LoginInput,
  jwtSecret: string,
): Promise<AuthResult> {
  const user = await findUserByEmail(db, input.email);
  if (!user) {
    await bcrypt.compare(input.password, DUMMY_BCRYPT_HASH);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const token = signAccessToken({ id: user.id, role: user.role }, jwtSecret);
  return { token, user: toPublicUser(user) };
}

export async function seedAdmin(
  db: AuthDb,
  input: { email: string; password: string },
): Promise<PublicUser> {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const user = await upsertSeedAdmin(db, {
    email: input.email.trim().toLowerCase(),
    passwordHash,
    name: 'Admin',
  });
  return toPublicUser(user);
}
