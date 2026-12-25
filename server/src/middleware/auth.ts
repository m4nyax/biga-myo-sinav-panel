import type { FastifyReply, FastifyRequest } from 'fastify';
import crypto from 'node:crypto';
import type { UserDTO, UserRole } from '@sinav-panel/shared';
import { env } from '../env.js';
import { getDb } from '../db/connection.js';

export const SESSION_COOKIE_NAME = 'biga_sinav_session';
const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 14; // 14 days

interface SessionPayload {
  uid: number;
  tv: number;
  exp: number;
}

function signToken(payload: SessionPayload): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', env.sessionSecret)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto
    .createHmac('sha256', env.sessionSecret)
    .update(data)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setSessionCookie(reply: FastifyReply, userId: number, tokenVersion = 1): void {
  const token = signToken({
    uid: userId,
    tv: tokenVersion,
    exp: Date.now() + SESSION_MAX_AGE_SEC * 1000,
  });
  reply.setCookie(SESSION_COOKIE_NAME, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure,
    maxAge: SESSION_MAX_AGE_SEC,
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
}

export function getUserFromRequest(request: FastifyRequest): UserDTO | null {
  const token = request.cookies?.[SESSION_COOKIE_NAME];
  if (!token) return null;

  const payload = verifyToken(token);
  if (!payload) return null;

  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, full_name, title, department_id, email_or_username, role, theme_pref, created_at, token_version
       FROM users
       WHERE id = ? AND deleted_at IS NULL`
    )
    .get(payload.uid) as (UserDTO & { token_version?: number }) | undefined;

  if (!row) return null;
  if (payload.tv !== undefined && row.token_version !== undefined && payload.tv !== row.token_version) {
    return null;
  }

  const { token_version: _tv, ...user } = row;
  return user;
}

declare module 'fastify' {
  interface FastifyRequest {
    currentUser: UserDTO | null;
  }
}

export async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const user = getUserFromRequest(request);
  if (!user) {
    reply.code(401).send({ error: 'Oturum açmanız gerekiyor.' });
    return;
  }
  request.currentUser = user;
}

export function requireRole(allowedRoles: UserRole[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!request.currentUser) {
      await requireAuth(request, reply);
      if (reply.sent) return;
    }
    if (!request.currentUser || !allowedRoles.includes(request.currentUser.role)) {
      reply.code(403).send({ error: 'Bu işlem için yetkiniz bulunmuyor.' });
      return;
    }
  };
}
