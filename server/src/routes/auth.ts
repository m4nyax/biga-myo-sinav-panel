import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import {
  loginSchema,
  registerSchema,
  updatePreferencesSchema,
  type UserDTO,
} from '@sinav-panel/shared';
import { getDb } from '../db/connection.js';
import {
  clearSessionCookie,
  getUserFromRequest,
  requireAuth,
  setSessionCookie,
} from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // Public: list active departments for optional registration dropdown
  app.get('/api/auth/departments', async () => {
    const db = getDb();
    const rows = db
      .prepare('SELECT id, name, code FROM departments WHERE deleted_at IS NULL ORDER BY sort_order ASC, name ASC')
      .all();
    return { departments: rows };
  });

  // Public: Register without email verification. First user is automatically admin.
  app.post('/api/auth/register', async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'Geçersiz kayıt bilgileri.',
        issues: parsed.error.issues,
      });
    }

    const { full_name, title, department_id, email_or_username, password } = parsed.data;
    const normalizedIdentifier = email_or_username.toLowerCase();
    const db = getDb();

    const existing = db
      .prepare('SELECT id FROM users WHERE LOWER(email_or_username) = ?')
      .get(normalizedIdentifier);

    if (existing) {
      return reply.code(409).send({ error: 'Bu e-posta veya kullanıcı adı zaten kayıtlı.' });
    }

    const userCount = (
      db.prepare('SELECT COUNT(*) as c FROM users WHERE deleted_at IS NULL').get() as { c: number }
    ).c;

    const assignedRole = userCount === 0 ? 'admin' : 'instructor';
    const passwordHash = await bcrypt.hash(password, 10);

    const result = db
      .prepare(
        `INSERT INTO users (full_name, title, department_id, email_or_username, password_hash, role, theme_pref)
         VALUES (?, ?, ?, ?, ?, ?, 'light')`
      )
      .run(full_name, title || null, department_id || null, normalizedIdentifier, passwordHash, assignedRole);

    const userId = Number(result.lastInsertRowid);
    const user = db
      .prepare(
        `SELECT id, full_name, title, department_id, email_or_username, role, theme_pref, created_at
         FROM users WHERE id = ?`
      )
      .get(userId) as UserDTO;

    setSessionCookie(reply, user.id);

    writeAuditLog(db, {
      userId: user.id,
      userName: user.full_name,
      action: 'REGISTER',
      entityType: 'user',
      entityId: user.id,
      summary: `${user.full_name} (${assignedRole}) hesabı oluşturuldu.`,
    });

    return reply.code(201).send({ user });
  });

  // Public: Login
  app.post('/api/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message || 'Geçersiz giriş bilgileri.',
      });
    }

    const { email_or_username, password } = parsed.data;
    const db = getDb();
    const row = db
      .prepare(
        `SELECT id, full_name, title, department_id, email_or_username, password_hash, role, theme_pref, created_at
         FROM users
         WHERE LOWER(email_or_username) = ? AND deleted_at IS NULL`
      )
      .get(email_or_username.toLowerCase()) as (UserDTO & { password_hash: string }) | undefined;

    if (!row) {
      return reply.code(401).send({ error: 'Kullanıcı adı veya şifre hatalı.' });
    }

    const ok = await bcrypt.compare(password, row.password_hash);
    if (!ok) {
      return reply.code(401).send({ error: 'Kullanıcı adı veya şifre hatalı.' });
    }

    const { password_hash: _ph, ...user } = row;
    setSessionCookie(reply, user.id);

    return { user };
  });

  // Logout
  app.post('/api/auth/logout', async (_request, reply) => {
    clearSessionCookie(reply);
    return { ok: true };
  });

  // Current authenticated user
  app.get('/api/auth/me', async (request, reply) => {
    const user = getUserFromRequest(request);
    if (!user) {
      return reply.code(401).send({ error: 'Oturum açık değil.' });
    }
    return { user };
  });

  // Update user preferences (theme_pref, full_name, title)
  app.patch('/api/auth/me/preferences', { preHandler: [requireAuth] }, async (request, reply) => {
    const parsed = updatePreferencesSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Geçersiz tercih bilgisi.' });
    }

    const user = request.currentUser!;
    const db = getDb();
    const updates: string[] = [];
    const values: unknown[] = [];

    if (parsed.data.theme_pref !== undefined) {
      updates.push('theme_pref = ?');
      values.push(parsed.data.theme_pref);
    }
    if (parsed.data.full_name !== undefined) {
      updates.push('full_name = ?');
      values.push(parsed.data.full_name);
    }
    if (parsed.data.title !== undefined) {
      updates.push('title = ?');
      values.push(parsed.data.title);
    }

    if (updates.length > 0) {
      values.push(user.id);
      db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    }

    const updated = db
      .prepare(
        `SELECT id, full_name, title, department_id, email_or_username, role, theme_pref, created_at
         FROM users WHERE id = ?`
      )
      .get(user.id) as UserDTO;

    return { user: updated };
  });
}
